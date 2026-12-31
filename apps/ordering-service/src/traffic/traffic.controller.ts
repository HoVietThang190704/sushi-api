import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Roles, RolesGuard } from '@common';
import { TrafficService } from './traffic.service';
import { TrackTrafficDto } from './dto/track-traffic.dto';

/**
 * Mounted under `/orders/traffic` so the API Gateway `/api/orders` proxy
 * forwards directly without extra proxy routes. Registered before
 * OrderingController so `traffic/*` never collides with `:id` / `:code`.
 */
@Controller('orders/traffic')
export class TrafficController {
  constructor(private readonly trafficService: TrafficService) {}

  @Post('track')
  trackTraffic(@Body() dto: TrackTrafficDto) {
    return this.trafficService.trackEvent(dto);
  }

  @Get('stats')
  @Roles('SUPER_ADMIN', 'BRANCH_MANAGER')
  @UseGuards(RolesGuard)
  getTrafficStats(@Query('days') days?: string) {
    return this.trafficService.getStats(days ? Number(days) : 7);
  }
}
