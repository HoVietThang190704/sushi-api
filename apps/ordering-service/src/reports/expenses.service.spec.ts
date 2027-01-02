import { ForbiddenException } from '@nestjs/common';
import type { RequestUser } from '@common';
import { PrismaService } from '../prisma.service';
import { ExpensesService } from './expenses.service';
import { todayInVietnam } from './vietnam-date';

const admin: RequestUser = {
  sub: 'admin-1',
  email: 'admin@x.com',
  role: 'SUPER_ADMIN',
  branchId: null,
};

const managerB1: RequestUser = {
  sub: 'mgr-1',
  email: 'mgr@x.com',
  role: 'BRANCH_MANAGER',
  branchId: 'branch-1',
};

describe('ExpensesService', () => {
  it('materializes due recurring expense once, sets lastGeneratedMonth, and does NOT resurrect deleted month', async () => {
    const todayStr = todayInVietnam();
    const currentMonth = todayStr.slice(0, 7);

    let lastGeneratedMonth: string | null = null;
    const createManyMock = jest.fn().mockResolvedValue({ count: 1 });
    const updateRecurringMock = jest
      .fn()
      .mockImplementation(
        ({ data }: { data: { lastGeneratedMonth: string } }) => {
          lastGeneratedMonth = data.lastGeneratedMonth;
          return Promise.resolve({});
        },
      );

    const prismaMock = {
      recurringExpense: {
        findMany: jest.fn().mockImplementation(() =>
          Promise.resolve([
            {
              id: 'rec-1',
              branchId: 'branch-1',
              category: 'RENT',
              title: 'Thuê mặt bằng',
              amount: 25000000,
              billingDay: 1, // always due (day 1 <= todayDay)
              isActive: true,
              lastGeneratedMonth,
              note: null,
              createdBy: 'admin-1',
              createdAt: new Date(`${currentMonth}-01T00:00:00.000Z`),
            },
          ]),
        ),
        update: updateRecurringMock,
      },
      operatingExpense: {
        createMany: createManyMock,
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({
          id: 'exp-1',
          branchId: 'branch-1',
        }),
        delete: jest.fn().mockResolvedValue({}),
      },
    } as unknown as PrismaService;

    const service = new ExpensesService(prismaMock);

    // 1. First run generates for currentMonth and updates lastGeneratedMonth
    await service.ensureRecurringExpenses(true);
    expect(createManyMock).toHaveBeenCalledTimes(1);
    expect(lastGeneratedMonth).toBe(currentMonth);

    // 2. Accountant deletes this month's auto-generated row
    await service.deleteExpense('exp-1', admin);

    // 3. Even a forced re-run in the same month must NOT re-insert the deleted row
    await service.ensureRecurringExpenses(true);
    expect(createManyMock).toHaveBeenCalledTimes(1);
  });

  it('catches up missed prior month when report was not opened at month end', async () => {
    const todayStr = todayInVietnam();
    const [yStr, mStr] = todayStr.slice(0, 7).split('-');
    const total = Number(yStr) * 12 + (Number(mStr) - 1);
    const twoMonthsAgoTotal = total - 2;
    const prevMonthTotal = total - 1;
    const fmtYm = (tot: number) =>
      `${String(Math.floor(tot / 12)).padStart(4, '0')}-${String((tot % 12) + 1).padStart(2, '0')}`;

    const twoMonthsAgo = fmtYm(twoMonthsAgoTotal);
    const prevMonth = fmtYm(prevMonthTotal);

    const createManyMock = jest.fn().mockResolvedValue({ count: 1 });
    const updateRecurringMock = jest.fn().mockResolvedValue({});

    const prismaMock = {
      recurringExpense: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'rec-catchup',
            branchId: null,
            category: 'SALARY',
            title: 'Lương cố định',
            amount: 15000000,
            billingDay: 28,
            isActive: true,
            lastGeneratedMonth: twoMonthsAgo,
            note: null,
            createdBy: 'admin-1',
            createdAt: new Date(`${twoMonthsAgo}-01T00:00:00.000Z`),
          },
        ]),
        update: updateRecurringMock,
      },
      operatingExpense: {
        createMany: createManyMock,
      },
    } as unknown as PrismaService;

    const service = new ExpensesService(prismaMock);
    await service.ensureRecurringExpenses(true);

    expect(createManyMock).toHaveBeenCalledTimes(1);
    const insertedData = createManyMock.mock.calls[0][0].data as Array<{
      billingMonth: string;
    }>;
    expect(insertedData.some((row) => row.billingMonth === prevMonth)).toBe(
      true,
    );
  });

  it('prevents BRANCH_MANAGER from deleting chain-wide or another branch expense', async () => {
    const prismaMock = {
      operatingExpense: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'exp-chain',
          branchId: null,
        }),
        delete: jest.fn(),
      },
    } as unknown as PrismaService;

    const service = new ExpensesService(prismaMock);
    await expect(service.deleteExpense('exp-chain', managerB1)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
