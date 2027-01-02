import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { OrderingService } from './ordering.service';
import { OrderingController } from './ordering.controller';
import { ShippingService } from './shipping/shipping.service';
import { ShippingController } from './shipping/shipping.controller';
import { VietnamAddressService } from './shipping/vietnam-address.service';
import { RabbitMQModule, RabbitMQService } from '@common/rabbitmq';
import { RedisModule } from '@common/redis';
import { AuthModule, OutboxDispatcherService } from '@common';
import { ReportsController } from './reports/reports.controller';
import { ExpensesController } from './reports/expenses.controller';
import { ReportsService } from './reports/reports.service';
import { ExpensesService } from './reports/expenses.service';
import { TrafficController } from './traffic/traffic.controller';
import { TrafficService } from './traffic/traffic.service';

@Module({
  imports: [AuthModule, RabbitMQModule, RedisModule],
  controllers: [
    ReportsController,
    ExpensesController,
    TrafficController,
    OrderingController,
    ShippingController,
  ],
  providers: [
    PrismaService,
    OrderingService,
    ReportsService,
    ExpensesService,
    TrafficService,
    ShippingService,
    VietnamAddressService,
    {
      provide: OutboxDispatcherService,
      useFactory: (prisma: PrismaService, rabbitmq: RabbitMQService) =>
        new OutboxDispatcherService(prisma, rabbitmq, {
          workerId: `ordering-outbox-${process.pid}`,
        }),
      inject: [PrismaService, RabbitMQService],
    },
  ],
  exports: [
    PrismaService,
    OrderingService,
    ShippingService,
    VietnamAddressService,
    OutboxDispatcherService,
  ],
})
export class OrderingServiceModule {}
