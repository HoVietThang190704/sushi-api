import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Roles, RolesGuard } from '@common';
import type { RequestUser } from '@common';
import { ExpensesService } from './expenses.service';
import { AnalyticsQueryDto } from './dto/analytics-query.dto';
import {
  CreateOperatingExpenseDto,
  CreateRecurringExpenseDto,
  UpdateRecurringExpenseDto,
} from './dto/operating-expense.dto';

/**
 * Mounted under `/orders/expenses` so the API Gateway `/api/orders` proxy
 * forwards directly without extra proxy routes. Registered before
 * OrderingController so `expenses` never collides with `:id`.
 */
@Controller('orders/expenses')
@Roles('SUPER_ADMIN', 'BRANCH_MANAGER')
@UseGuards(RolesGuard)
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Get('recurring')
  listRecurringExpenses(
    @CurrentUser() user: RequestUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.expensesService.listRecurringExpenses(user, branchId);
  }

  @Post('recurring')
  createRecurringExpense(
    @Body() dto: CreateRecurringExpenseDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.expensesService.createRecurringExpense(dto, user);
  }

  @Patch('recurring/:id')
  updateRecurringExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRecurringExpenseDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.expensesService.updateRecurringExpense(id, dto, user);
  }

  @Delete('recurring/:id')
  deleteRecurringExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.expensesService.deleteRecurringExpense(id, user);
  }

  @Get()
  listExpenses(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.expensesService.listExpenses(query, user);
  }

  @Post()
  createExpense(
    @Body() dto: CreateOperatingExpenseDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.expensesService.createExpense(dto, user);
  }

  @Delete(':id')
  deleteExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.expensesService.deleteExpense(id, user);
  }
}
