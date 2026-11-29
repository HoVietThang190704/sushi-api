import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SessionStateService } from '@common';
import type { RequestUser } from '@common';
import { PrismaService } from '../prisma.service';
import { ListCustomersQueryDto } from './dto/customers.dto';

const CUSTOMER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly sessionState?: SessionStateService,
  ) {}

  async list(query: ListCustomersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.UserWhereInput = {
      role: 'CUSTOMER',
    };
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }
    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: {
          ...CUSTOMER_SELECT,
          _count: {
            select: { addresses: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async findOne(id: string) {
    const customer = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...CUSTOMER_SELECT,
        addresses: {
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        },
      },
    });

    if (!customer || customer.role !== 'CUSTOMER') {
      throw new NotFoundException('Không tìm thấy khách hàng');
    }

    return customer;
  }

  async setStatus(actor: RequestUser, id: string, isActive: boolean) {
    const target = await this.findOne(id);

    let revokedTv: number | null = null;
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          isActive,
          ...(!isActive ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: {
          ...CUSTOMER_SELECT,
          tokenVersion: true,
        },
      });

      if (!isActive) {
        revokedTv = user.tokenVersion;
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: actor.sub,
          action: isActive ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_DEACTIVATED',
          targetUserId: id,
          before: { isActive: target.isActive },
          after: { isActive },
        },
      });

      const { tokenVersion, ...publicUser } = user;
      void tokenVersion;
      return publicUser;
    });

    if (revokedTv !== null) {
      await this.sessionState?.publish(id, revokedTv);
    }

    return updated;
  }
}
