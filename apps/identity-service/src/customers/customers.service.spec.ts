import { NotFoundException } from '@nestjs/common';
import type { RequestUser } from '@common';
import { CustomersService } from './customers.service';

const adminActor: RequestUser = {
  sub: '00000000-0000-0000-0000-000000000099',
  email: 'admin@hanbisushi.vn',
  role: 'SUPER_ADMIN',
  branchId: null,
};

function makeCustomer(over: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'khach@example.com',
    fullName: 'Nguyen Van Khach',
    phone: '0901234567',
    role: 'CUSTOMER',
    isActive: true,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  };
}

describe('CustomersService', () => {
  let tx: any;
  let prisma: any;
  let sessionState: { publish: jest.Mock };
  let service: CustomersService;

  beforeEach(() => {
    tx = {
      user: {
        update: jest.fn(async ({ data }: any) => ({
          ...makeCustomer(),
          isActive: data.isActive,
          tokenVersion: 2,
        })),
      },
      refreshToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };

    prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(async (arg: any) =>
        typeof arg === 'function' ? arg(tx) : Promise.all(arg),
      ),
    };

    sessionState = { publish: jest.fn().mockResolvedValue(undefined) };
    service = new CustomersService(prisma, sessionState as never);
  });

  it('lists only CUSTOMER role with search and isActive filter', async () => {
    await service.list({ search: 'khach', isActive: true, page: 2, limit: 10 });
    const findArgs = prisma.user.findMany.mock.calls[0][0];
    expect(findArgs.where.role).toBe('CUSTOMER');
    expect(findArgs.where.isActive).toBe(true);
    expect(findArgs.where.OR).toHaveLength(3);
    expect(findArgs.skip).toBe(10);
    expect(findArgs.take).toBe(10);
  });

  it('throws NotFoundException when target is not a CUSTOMER', async () => {
    prisma.user.findUnique.mockResolvedValue(makeCustomer({ role: 'CASHIER' }));
    await expect(
      service.findOne('11111111-1111-1111-1111-111111111111'),
    ).rejects.toThrow(NotFoundException);
  });

  it('deactivates customer, revokes tokens, publishes session state and audits', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...makeCustomer(),
      addresses: [],
    });

    const res = await service.setStatus(
      adminActor,
      '11111111-1111-1111-1111-111111111111',
      false,
    );

    expect(res.isActive).toBe(false);
    expect(res).not.toHaveProperty('tokenVersion');
    expect(tx.refreshToken.updateMany).toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'CUSTOMER_DEACTIVATED',
          targetUserId: '11111111-1111-1111-1111-111111111111',
        }),
      }),
    );
    expect(sessionState.publish).toHaveBeenCalledWith(
      '11111111-1111-1111-1111-111111111111',
      2,
    );
  });
});
