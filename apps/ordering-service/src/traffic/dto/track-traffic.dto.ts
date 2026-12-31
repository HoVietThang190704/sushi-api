import { IsIn } from 'class-validator';

export const TRAFFIC_DEVICE_TYPES = ['mobile', 'desktop', 'tablet'] as const;
export type TrafficDeviceType = (typeof TRAFFIC_DEVICE_TYPES)[number];

export const TRAFFIC_EVENT_TYPES = ['pageview', 'click'] as const;
export type TrafficEventType = (typeof TRAFFIC_EVENT_TYPES)[number];

export class TrackTrafficDto {
  @IsIn(TRAFFIC_DEVICE_TYPES)
  deviceType!: TrafficDeviceType;

  @IsIn(TRAFFIC_EVENT_TYPES)
  eventType!: TrafficEventType;
}
