import { Test, TestingModule } from '@nestjs/testing';
import { OrderingController } from './ordering.controller';
import { OrderingService } from './ordering.service';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { JwtAuthGuard, RolesGuard } from '@common';

describe('OrderingController', () => {
  let controller: OrderingController;
  let service: OrderingService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrderingController],
      providers: [
        {
          provide: OrderingService,
          useValue: {
            createOrder: jest.fn(),
            getMyOrders: jest.fn(),
            getCustomerOrders: jest.fn(),
            trackOrder: jest.fn(),
            getOrders: jest.fn(),
            updateOrderStatus: jest.fn(),
            updatePaymentStatus: jest.fn(),
            cancelOrderByCustomer: jest.fn(),
            getPaymentConfig: jest.fn(),
            updatePaymentConfig: jest.fn(),
            getStoreConfig: jest.fn(),
            updateStoreConfig: jest.fn(),
            createStaffOrder: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<OrderingController>(OrderingController);
    service = module.get<OrderingService>(OrderingService);
  });

  it('should call service.createOrder with idempotency header if body missing key', async () => {
    const dto = {
      customerName: 'A',
      customerPhone: '090',
      items: [],
    };
    await controller.createOrder(dto as any, 'hdr-key');
    expect(service.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'hdr-key',
      }),
    );
  });

  it('should call service.trackOrder with code and token', async () => {
    await controller.trackOrder('ORD-1', 'tok-1');
    expect(service.trackOrder).toHaveBeenCalledWith(
      'ORD-1',
      'tok-1',
      undefined,
    );
  });

  it('should call service.trackOrder with code and phone', async () => {
    await controller.trackOrder('ORD-1', undefined, '0901234567');
    expect(service.trackOrder).toHaveBeenCalledWith(
      'ORD-1',
      undefined,
      '0901234567',
    );
  });

  it('should call service.getOrders with query dto including date range', async () => {
    const query = {
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.UNPAID,
      branchId: 'b-1',
      startDate: '2026-11-01',
      endDate: '2026-11-04',
    };
    await controller.getOrders(query);
    expect(service.getOrders).toHaveBeenCalledWith(query);
  });

  it('should call service.updateOrderStatus with id and dto', async () => {
    await controller.updateStatus(
      'uuid-1',
      { status: OrderStatus.CONFIRMED, reason: 'ok' },
      'ADMIN',
    );
    expect(service.updateOrderStatus).toHaveBeenCalledWith(
      'uuid-1',
      OrderStatus.CONFIRMED,
      'ok',
      'ADMIN',
    );
  });

  it('should call service.updatePaymentStatus with id and payment status', async () => {
    await controller.updatePayment('uuid-1', {
      paymentStatus: PaymentStatus.PAID,
    });
    expect(service.updatePaymentStatus).toHaveBeenCalledWith(
      'uuid-1',
      PaymentStatus.PAID,
    );
  });

  it('should call service.cancelOrderByCustomer with code and token', async () => {
    await controller.cancelOrder('ORD-1', {
      token: 'tok-1',
      reason: 'change mind',
    });
    expect(service.cancelOrderByCustomer).toHaveBeenCalledWith(
      'ORD-1',
      'tok-1',
      'change mind',
    );
  });

  it('should call service.getPaymentConfig', async () => {
    await controller.getPaymentConfig();
    expect(service.getPaymentConfig).toHaveBeenCalled();
  });

  it('should call service.updatePaymentConfig with dto', async () => {
    const dto = { bankName: 'Vietcombank', accountNumber: '999999' };
    await controller.updatePaymentConfig(dto);
    expect(service.updatePaymentConfig).toHaveBeenCalledWith(dto);
  });

  it('should call service.getStoreConfig', async () => {
    await controller.getStoreConfig();
    expect(service.getStoreConfig).toHaveBeenCalled();
  });

  it('should call service.updateStoreConfig with dto and role header', async () => {
    const dto = { customerOrderingEnabled: false, contactPhone: '0988888888' };
    await controller.updateStoreConfig(dto, 'ADMIN');
    expect(service.updateStoreConfig).toHaveBeenCalledWith(dto, 'ADMIN');
  });

  it('should call service.createStaffOrder with staff dto, staffId, and role', async () => {
    const dto = {
      customerName: 'Khach B',
      customerPhone: '0901234567',
      address: '123 Le Loi',
      district: 'Quận 1',
      ward: 'Phường Bến Nghé',
      branchId: '00000000-0000-0000-0000-000000000001',
      items: [{ productId: 'uuid-1', quantity: 1 }],
    };
    await controller.createStaffOrder(dto, 'staff-1', 'STAFF', 'idem-1');
    expect(service.createStaffOrder).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'idem-1' }),
      'staff-1',
      'STAFF',
    );
  });

  it('should pass valid x-user-id header to service.createOrder for registered customer', async () => {
    const dto = {
      customerName: 'A',
      customerPhone: '0901234567',
      items: [],
    };
    const userId = '11111111-1111-1111-1111-111111111111';
    await controller.createOrder(dto as any, undefined, userId);
    expect(service.createOrder).toHaveBeenCalledWith(dto, userId);
  });

  it('should call service.getMyOrders with current user sub', async () => {
    await controller.getMyOrders(
      '11111111-1111-1111-1111-111111111111',
      undefined,
      '2',
      '10',
    );
    expect(service.getMyOrders).toHaveBeenCalledWith(
      '11111111-1111-1111-1111-111111111111',
      { page: 2, limit: 10 },
    );
  });

  it('should call service.getCustomerOrders with userId param', async () => {
    await controller.getCustomerOrders(
      '11111111-1111-1111-1111-111111111111',
      '1',
      '15',
    );
    expect(service.getCustomerOrders).toHaveBeenCalledWith(
      '11111111-1111-1111-1111-111111111111',
      { page: 1, limit: 15 },
    );
  });
});
