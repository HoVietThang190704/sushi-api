import { Test, TestingModule } from '@nestjs/testing';
import { RabbitMQService } from '@common/rabbitmq';
import { RedisService } from '@common/redis';
import { PrismaService } from '../prisma.service';
import { TrafficService } from './traffic.service';

describe('TrafficService', () => {
  let prismaMock: {
    trafficDailyStat: {
      upsert: jest.Mock;
      findMany: jest.Mock;
    };
  };
  let rabbitmqMock: { publishEvent: jest.Mock };
  let redisMock: {
    incrementByWithTtl: jest.Mock;
    getAndResetCounter: jest.Mock;
  };

  beforeEach(() => {
    prismaMock = {
      trafficDailyStat: {
        upsert: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    rabbitmqMock = {
      publishEvent: jest.fn().mockResolvedValue(true),
    };
    redisMock = {
      incrementByWithTtl: jest.fn().mockResolvedValue(1),
      getAndResetCounter: jest.fn().mockResolvedValue(0),
    };
  });

  it('buffers incoming traffic in Redis with 48h TTL without hitting Postgres directly', async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrafficService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: RabbitMQService, useValue: rabbitmqMock },
        { provide: RedisService, useValue: redisMock },
      ],
    }).compile();

    const service = module.get(TrafficService);

    await service.trackEvent({ deviceType: 'mobile', eventType: 'click' });

    expect(redisMock.incrementByWithTtl).toHaveBeenCalledWith(
      expect.stringMatching(/^traffic:\d{4}-\d{2}-\d{2}:mobile:click$/),
      1,
      48 * 3600,
    );
    expect(prismaMock.trafficDailyStat.upsert).not.toHaveBeenCalled();
    expect(rabbitmqMock.publishEvent).toHaveBeenCalledTimes(1);

    await service.onModuleDestroy();
  });

  it('flushes buffered Redis counts to Postgres and restores counts to Redis if DB upsert fails', async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrafficService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: RabbitMQService, useValue: rabbitmqMock },
        { provide: RedisService, useValue: redisMock },
      ],
    }).compile();

    const service = module.get(TrafficService);

    await service.trackEvent({ deviceType: 'desktop', eventType: 'pageview' });

    // Simulate 5 buffered hits when flushing, and simulate transient DB error
    redisMock.getAndResetCounter.mockResolvedValueOnce(5);
    prismaMock.trafficDailyStat.upsert.mockRejectedValueOnce(
      new Error('DB connection timeout'),
    );

    await service.flushBuffer();

    // Must compensate by restoring 5 back into Redis
    expect(redisMock.incrementByWithTtl).toHaveBeenLastCalledWith(
      expect.stringMatching(/^traffic:\d{4}-\d{2}-\d{2}:desktop:pageview$/),
      5,
      48 * 3600,
    );

    // Next flush succeeds
    redisMock.getAndResetCounter.mockResolvedValueOnce(5);
    prismaMock.trafficDailyStat.upsert.mockResolvedValueOnce({});

    await service.flushBuffer();

    expect(prismaMock.trafficDailyStat.upsert).toHaveBeenCalledTimes(2);
    await service.onModuleDestroy();
  });

  it('falls back to direct Postgres upsert when Redis returns null (degraded)', async () => {
    redisMock.incrementByWithTtl.mockResolvedValue(null);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrafficService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: RabbitMQService, useValue: rabbitmqMock },
        { provide: RedisService, useValue: redisMock },
      ],
    }).compile();

    const service = module.get(TrafficService);

    await service.trackEvent({ deviceType: 'tablet', eventType: 'click' });

    expect(prismaMock.trafficDailyStat.upsert).toHaveBeenCalledTimes(1);
    await service.onModuleDestroy();
  });

  it('recovers left-over Redis keys from today & yesterday during onModuleInit and aggregates getStats', async () => {
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const todayBucket = new Date(`${todayStr}T00:00:00.000Z`);

    redisMock.getAndResetCounter.mockImplementation((key: string) =>
      Promise.resolve(key === `traffic:${todayStr}:mobile:click` ? 9 : 0),
    );

    prismaMock.trafficDailyStat.findMany.mockResolvedValue([
      {
        statDate: todayBucket,
        deviceType: 'mobile',
        eventType: 'click',
        count: 9,
      },
      {
        statDate: todayBucket,
        deviceType: 'desktop',
        eventType: 'pageview',
        count: 4,
      },
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TrafficService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: RabbitMQService, useValue: rabbitmqMock },
        { provide: RedisService, useValue: redisMock },
      ],
    }).compile();

    const service = module.get(TrafficService);
    await service.onModuleInit();

    expect(prismaMock.trafficDailyStat.upsert).toHaveBeenCalledTimes(1);

    redisMock.getAndResetCounter.mockResolvedValue(0);
    const stats = await service.getStats(7);

    expect(stats.days).toBe(7);
    expect(stats.totals).toEqual({
      mobile: { pageviews: 0, clicks: 9 },
      desktop: { pageviews: 4, clicks: 0 },
      tablet: { pageviews: 0, clicks: 0 },
      allPageviews: 4,
      allClicks: 9,
    });

    await service.onModuleDestroy();
  });
});
