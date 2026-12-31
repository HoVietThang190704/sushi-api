import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { RabbitMQService } from '@common/rabbitmq';
import { RedisService } from '@common/redis';
import { createRealtimeEvent } from '@contracts';
import { PrismaService } from '../prisma.service';
import {
  TRAFFIC_DEVICE_TYPES,
  TRAFFIC_EVENT_TYPES,
  TrackTrafficDto,
} from './dto/track-traffic.dto';

const TRAFFIC_BUFFER_TTL_SECONDS = 48 * 3600; // 48 hours
const FLUSH_INTERVAL_MS = 5000;
const REALTIME_THROTTLE_MS = 1500;

@Injectable()
export class TrafficService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrafficService.name);
  private readonly pendingKeys = new Set<string>();
  private readonly flushTimer: ReturnType<typeof setInterval>;
  private lastBroadcastAt = 0;
  private isFlushing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmqService: RabbitMQService,
    @Optional() private readonly redis?: RedisService,
  ) {
    this.flushTimer = setInterval(() => {
      void this.flushBuffer();
    }, FLUSH_INTERVAL_MS);
    if (typeof this.flushTimer.unref === 'function') {
      this.flushTimer.unref();
    }
  }

  async onModuleInit(): Promise<void> {
    // Recover any deterministic keys from today & yesterday left behind by a prior restart
    if (!this.redis) return;
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);
    const dates = [this.getVnDateString(yesterday), this.getVnDateString(now)];

    for (const dateStr of dates) {
      for (const device of TRAFFIC_DEVICE_TYPES) {
        for (const event of TRAFFIC_EVENT_TYPES) {
          this.pendingKeys.add(`traffic:${dateStr}:${device}:${event}`);
        }
      }
    }
    await this.flushBuffer();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.flushTimer);
    await this.flushBuffer();
  }

  private getVnDateString(date: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }

  private toVnDateBucket(date: Date): Date {
    return new Date(`${this.getVnDateString(date)}T00:00:00.000Z`);
  }

  private async upsertDelta(
    statDate: Date,
    deviceType: string,
    eventType: string,
    delta: number,
  ): Promise<void> {
    if (delta <= 0) return;
    await this.prisma.trafficDailyStat.upsert({
      where: {
        statDate_deviceType_eventType: {
          statDate,
          deviceType,
          eventType,
        },
      },
      create: {
        statDate,
        deviceType,
        eventType,
        count: delta,
      },
      update: {
        count: { increment: delta },
      },
    });
  }

  async flushBuffer(): Promise<void> {
    if (!this.redis || this.pendingKeys.size === 0 || this.isFlushing) return;
    this.isFlushing = true;

    try {
      const keys = Array.from(this.pendingKeys);
      this.pendingKeys.clear();

      for (const key of keys) {
        const parts = key.split(':');
        if (parts.length !== 4) continue;
        const [, dateStr, deviceType, eventType] = parts;

        const delta = await this.redis.getAndResetCounter(key);
        if (delta === null) {
          // Redis temporarily unreachable — keep key queued for next tick
          this.pendingKeys.add(key);
          continue;
        }
        if (delta <= 0) continue;

        try {
          await this.upsertDelta(
            new Date(`${dateStr}T00:00:00.000Z`),
            deviceType,
            eventType,
            delta,
          );
        } catch (err) {
          // Restore counter back into Redis so transient DB outage never loses counts
          this.logger.warn(
            `DB upsert failed for ${key} (delta=${delta}), restoring to Redis: ${String(err)}`,
          );
          await this.redis.incrementByWithTtl(
            key,
            delta,
            TRAFFIC_BUFFER_TTL_SECONDS,
          );
          this.pendingKeys.add(key);
        }
      }
    } finally {
      this.isFlushing = false;
    }
  }

  async trackEvent(dto: TrackTrafficDto): Promise<{ ok: true }> {
    const dateStr = this.getVnDateString(new Date());
    const bufferKey = `traffic:${dateStr}:${dto.deviceType}:${dto.eventType}`;
    const buffered = this.redis
      ? await this.redis.incrementByWithTtl(
          bufferKey,
          1,
          TRAFFIC_BUFFER_TTL_SECONDS,
        )
      : null;

    if (buffered !== null) {
      this.pendingKeys.add(bufferKey);
    } else {
      await this.upsertDelta(
        new Date(`${dateStr}T00:00:00.000Z`),
        dto.deviceType,
        dto.eventType,
        1,
      );
    }

    const now = Date.now();
    if (now - this.lastBroadcastAt >= REALTIME_THROTTLE_MS) {
      this.lastBroadcastAt = now;
      try {
        await this.rabbitmqService.publishEvent(
          createRealtimeEvent({
            type: 'traffic.updated',
            resource: 'order',
            action: 'UPDATED',
            branchId: null,
            payload: {
              deviceType: dto.deviceType,
              eventType: dto.eventType,
            },
          }),
        );
      } catch (err) {
        this.logger.warn(
          `Non-critical: failed to publish traffic.updated event: ${String(err)}`,
        );
      }
    }

    return { ok: true };
  }

  async getStats(rawDays = 7) {
    await this.flushBuffer();

    const parsedDays = Number(rawDays);
    const days = Number.isFinite(parsedDays)
      ? Math.min(90, Math.max(1, Math.trunc(parsedDays)))
      : 7;

    const endBucket = this.toVnDateBucket(new Date());
    const startBucket = new Date(endBucket);
    startBucket.setUTCDate(startBucket.getUTCDate() - (days - 1));

    const rows = await this.prisma.trafficDailyStat.findMany({
      where: {
        statDate: {
          gte: startBucket,
          lte: endBucket,
        },
      },
      orderBy: { statDate: 'asc' },
    });

    const dailyMap = new Map<
      string,
      {
        date: string;
        mobilePageviews: number;
        mobileClicks: number;
        desktopPageviews: number;
        desktopClicks: number;
        tabletPageviews: number;
        tabletClicks: number;
      }
    >();

    for (let i = 0; i < days; i++) {
      const d = new Date(startBucket);
      d.setUTCDate(startBucket.getUTCDate() + i);
      const dateStr = d.toISOString().slice(0, 10);
      dailyMap.set(dateStr, {
        date: dateStr,
        mobilePageviews: 0,
        mobileClicks: 0,
        desktopPageviews: 0,
        desktopClicks: 0,
        tabletPageviews: 0,
        tabletClicks: 0,
      });
    }

    const totals = {
      mobile: { pageviews: 0, clicks: 0 },
      desktop: { pageviews: 0, clicks: 0 },
      tablet: { pageviews: 0, clicks: 0 },
      allPageviews: 0,
      allClicks: 0,
    };

    for (const row of rows) {
      const dateStr = row.statDate.toISOString().slice(0, 10);
      const dayEntry = dailyMap.get(dateStr);
      const device = row.deviceType as 'mobile' | 'desktop' | 'tablet';
      const isClick = row.eventType === 'click';

      if (device === 'mobile' || device === 'desktop' || device === 'tablet') {
        if (isClick) {
          totals[device].clicks += row.count;
          totals.allClicks += row.count;
        } else {
          totals[device].pageviews += row.count;
          totals.allPageviews += row.count;
        }
      }

      if (dayEntry) {
        if (device === 'mobile') {
          if (isClick) dayEntry.mobileClicks += row.count;
          else dayEntry.mobilePageviews += row.count;
        } else if (device === 'desktop') {
          if (isClick) dayEntry.desktopClicks += row.count;
          else dayEntry.desktopPageviews += row.count;
        } else if (device === 'tablet') {
          if (isClick) dayEntry.tabletClicks += row.count;
          else dayEntry.tabletPageviews += row.count;
        }
      }
    }

    return {
      days,
      totals,
      daily: Array.from(dailyMap.values()),
    };
  }
}
