import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resolveBranchScope } from '@common';
import type { RequestUser } from '@common';
import { PrismaService } from '../prisma.service';
import { AnalyticsQueryDto } from './dto/analytics-query.dto';
import {
  CreateOperatingExpenseDto,
  CreateRecurringExpenseDto,
  UpdateRecurringExpenseDto,
} from './dto/operating-expense.dto';
import {
  addDays,
  inclusiveDays,
  todayInVietnam,
  vietnamDayBoundary,
} from './vietnam-date';

const MAX_RANGE_DAYS = 366;
const DEFAULT_RANGE_DAYS = 7;
const MAX_CATCHUP_MONTHS = 12;

const round = (n: number) => Math.round(n * 100) / 100;
const num = (v: Prisma.Decimal | number | null | undefined) =>
  v === null || v === undefined ? 0 : Number(v);

function nextYearMonth(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (m >= 12) {
    return `${String(y + 1).padStart(4, '0')}-01`;
  }
  return `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}`;
}

function addMonths(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-');
  const total = Number(yStr) * 12 + (Number(mStr) - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}`;
}

@Injectable()
export class ExpensesService {
  private lastCheckedDay: string | null = null;
  private inflightEnsure: Promise<void> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private resolveDateRange(query: AnalyticsQueryDto) {
    const today = todayInVietnam();
    const endDate = query.endDate ?? today;
    const startDate =
      query.startDate ?? addDays(endDate, -(DEFAULT_RANGE_DAYS - 1));

    const gte = vietnamDayBoundary(startDate);
    const lte = vietnamDayBoundary(endDate, true);
    if (gte > lte) {
      throw new BadRequestException('startDate không thể lớn hơn endDate');
    }
    const days = inclusiveDays(startDate, endDate);
    if (days > MAX_RANGE_DAYS) {
      throw new BadRequestException(
        `Khoảng thời gian tối đa là ${MAX_RANGE_DAYS} ngày`,
      );
    }
    return { startDate, endDate };
  }

  /**
   * Idempotently materializes due monthly recurring expenses up to today (VN).
   * - Tracks `lastGeneratedMonth` per template so deleting a single month's
   *   generated row will NOT cause it to re-appear on the next refresh.
   * - Catches up missed prior months (up to 12 months) if no report was opened.
   * - Memoizes per calendar day in memory (coalescing concurrent calls) unless `force` is true.
   */
  async ensureRecurringExpenses(force = false): Promise<void> {
    if (!this.prisma.recurringExpense || !this.prisma.operatingExpense) return;

    const todayStr = todayInVietnam();
    if (!force && this.lastCheckedDay === todayStr) {
      return;
    }

    if (this.inflightEnsure) {
      await this.inflightEnsure;
      if (!force && this.lastCheckedDay === todayStr) return;
    }

    const task = this.runEnsureRecurring(todayStr);
    this.inflightEnsure = task;
    try {
      await task;
      this.lastCheckedDay = todayStr;
    } finally {
      if (this.inflightEnsure === task) {
        this.inflightEnsure = null;
      }
    }
  }

  private async runEnsureRecurring(todayStr: string): Promise<void> {
    const currentMonth = todayStr.slice(0, 7); // YYYY-MM
    const todayDay = Number(todayStr.slice(8, 10));
    const minCatchupMonth = addMonths(currentMonth, -MAX_CATCHUP_MONTHS);

    const activeTemplates = await this.prisma.recurringExpense.findMany({
      where: { isActive: true },
    });
    if (activeTemplates.length === 0) return;

    const rowsToCreate: Array<{
      branchId: string | null;
      recurringId: string;
      billingMonth: string;
      category: string;
      title: string;
      amount: Prisma.Decimal | number;
      expenseDate: Date;
      note: string | null;
      createdBy: string;
    }> = [];
    const templateNewLastMonth = new Map<string, string>();

    for (const tpl of activeTemplates) {
      const createdVnMonth = todayInVietnam(tpl.createdAt).slice(0, 7);
      let cursorMonth: string;

      if (
        tpl.lastGeneratedMonth &&
        /^\d{4}-\d{2}$/.test(tpl.lastGeneratedMonth)
      ) {
        cursorMonth = nextYearMonth(tpl.lastGeneratedMonth);
      } else {
        cursorMonth =
          createdVnMonth > currentMonth ? currentMonth : createdVnMonth;
      }

      if (cursorMonth < minCatchupMonth) {
        cursorMonth = minCatchupMonth;
      }

      let latestGeneratedForTpl: string | null = null;
      while (cursorMonth <= currentMonth) {
        const isDue = cursorMonth < currentMonth || tpl.billingDay <= todayDay;
        if (isDue) {
          const dayStr = String(tpl.billingDay).padStart(2, '0');
          rowsToCreate.push({
            branchId: tpl.branchId,
            recurringId: tpl.id,
            billingMonth: cursorMonth,
            category: tpl.category,
            title: tpl.title,
            amount: tpl.amount,
            expenseDate: new Date(`${cursorMonth}-${dayStr}T00:00:00.000Z`),
            note: tpl.note,
            createdBy: tpl.createdBy,
          });
          latestGeneratedForTpl = cursorMonth;
        }
        cursorMonth = nextYearMonth(cursorMonth);
      }

      if (latestGeneratedForTpl) {
        templateNewLastMonth.set(tpl.id, latestGeneratedForTpl);
      }
    }

    if (rowsToCreate.length === 0) return;

    await this.prisma.operatingExpense.createMany({
      data: rowsToCreate,
      skipDuplicates: true,
    });

    await Promise.all(
      [...templateNewLastMonth.entries()].map(([id, lastGeneratedMonth]) =>
        this.prisma.recurringExpense.update({
          where: { id },
          data: { lastGeneratedMonth },
        }),
      ),
    );
  }

  async listExpenses(query: AnalyticsQueryDto, user: RequestUser) {
    const branchScope = resolveBranchScope(user, query.branchId);
    const { startDate, endDate } = this.resolveDateRange(query);
    await this.ensureRecurringExpenses();

    const rows = await this.prisma.operatingExpense.findMany({
      where: {
        expenseDate: {
          gte: new Date(`${startDate}T00:00:00.000Z`),
          lte: new Date(`${endDate}T00:00:00.000Z`),
        },
        ...(branchScope ? { branchId: branchScope } : {}),
      },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
    });

    const totalAmount = rows.reduce((sum, r) => sum + num(r.amount), 0);

    return {
      items: rows.map((r) => ({
        id: r.id,
        branchId: r.branchId,
        recurringId: r.recurringId,
        billingMonth: r.billingMonth,
        category: r.category,
        title: r.title,
        amount: round(num(r.amount)),
        expenseDate: r.expenseDate.toISOString().slice(0, 10),
        note: r.note,
        createdBy: r.createdBy,
        createdAt: r.createdAt,
      })),
      totalAmount: round(totalAmount),
    };
  }

  async createExpense(dto: CreateOperatingExpenseDto, user: RequestUser) {
    const branchScope = resolveBranchScope(user, dto.branchId);
    vietnamDayBoundary(dto.expenseDate);

    const created = await this.prisma.operatingExpense.create({
      data: {
        branchId: branchScope ?? null,
        category: dto.category,
        title: dto.title.trim(),
        amount: dto.amount,
        expenseDate: new Date(`${dto.expenseDate}T00:00:00.000Z`),
        note: dto.note?.trim() || null,
        createdBy: user.sub,
      },
    });

    return {
      id: created.id,
      branchId: created.branchId,
      recurringId: created.recurringId,
      billingMonth: created.billingMonth,
      category: created.category,
      title: created.title,
      amount: round(num(created.amount)),
      expenseDate: created.expenseDate.toISOString().slice(0, 10),
      note: created.note,
      createdBy: created.createdBy,
      createdAt: created.createdAt,
    };
  }

  async deleteExpense(id: string, user: RequestUser) {
    const existing = await this.prisma.operatingExpense.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy khoản chi phí');
    }

    if (user.role !== 'SUPER_ADMIN') {
      if (!user.branchId || existing.branchId !== user.branchId) {
        throw new ForbiddenException(
          'Bạn không có quyền xóa khoản chi phí của chi nhánh khác hoặc toàn chuỗi',
        );
      }
    }

    await this.prisma.operatingExpense.delete({ where: { id } });
    return { deleted: true, id };
  }

  async listRecurringExpenses(user: RequestUser, branchId?: string) {
    const branchScope = resolveBranchScope(user, branchId);
    const rows = await this.prisma.recurringExpense.findMany({
      where: branchScope ? { branchId: branchScope } : {},
      orderBy: [{ billingDay: 'asc' }, { createdAt: 'desc' }],
    });

    return {
      items: rows.map((r) => ({
        id: r.id,
        branchId: r.branchId,
        category: r.category,
        title: r.title,
        amount: round(num(r.amount)),
        billingDay: r.billingDay,
        isActive: r.isActive,
        lastGeneratedMonth: r.lastGeneratedMonth,
        note: r.note,
        createdAt: r.createdAt,
      })),
    };
  }

  async createRecurringExpense(
    dto: CreateRecurringExpenseDto,
    user: RequestUser,
  ) {
    const branchScope = resolveBranchScope(user, dto.branchId);
    const created = await this.prisma.recurringExpense.create({
      data: {
        branchId: branchScope ?? null,
        category: dto.category,
        title: dto.title.trim(),
        amount: dto.amount,
        billingDay: dto.billingDay,
        isActive: true,
        note: dto.note?.trim() || null,
        createdBy: user.sub,
      },
    });

    await this.ensureRecurringExpenses(true);

    return {
      id: created.id,
      branchId: created.branchId,
      category: created.category,
      title: created.title,
      amount: round(num(created.amount)),
      billingDay: created.billingDay,
      isActive: created.isActive,
      note: created.note,
      createdAt: created.createdAt,
    };
  }

  async updateRecurringExpense(
    id: string,
    dto: UpdateRecurringExpenseDto,
    user: RequestUser,
  ) {
    const existing = await this.prisma.recurringExpense.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy mẫu chi phí định kỳ');
    }
    if (user.role !== 'SUPER_ADMIN') {
      if (!user.branchId || existing.branchId !== user.branchId) {
        throw new ForbiddenException(
          'Bạn không có quyền chỉnh sửa chi phí định kỳ của chi nhánh khác',
        );
      }
    }

    const updated = await this.prisma.recurringExpense.update({
      where: { id },
      data: {
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.billingDay !== undefined ? { billingDay: dto.billingDay } : {}),
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      },
    });

    if (updated.isActive) {
      await this.ensureRecurringExpenses(true);
    }

    return {
      id: updated.id,
      branchId: updated.branchId,
      category: updated.category,
      title: updated.title,
      amount: round(num(updated.amount)),
      billingDay: updated.billingDay,
      isActive: updated.isActive,
      note: updated.note,
      createdAt: updated.createdAt,
    };
  }

  async deleteRecurringExpense(id: string, user: RequestUser) {
    const existing = await this.prisma.recurringExpense.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy mẫu chi phí định kỳ');
    }
    if (user.role !== 'SUPER_ADMIN') {
      if (!user.branchId || existing.branchId !== user.branchId) {
        throw new ForbiddenException(
          'Bạn không có quyền xóa chi phí định kỳ của chi nhánh khác',
        );
      }
    }

    await this.prisma.recurringExpense.delete({ where: { id } });
    return { deleted: true, id };
  }
}
