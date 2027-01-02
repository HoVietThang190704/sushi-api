import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export const EXPENSE_CATEGORIES = [
  'RENT',
  'UTILITIES',
  'SALARY',
  'PACKAGING',
  'MARKETING',
  'OTHER',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export class CreateOperatingExpenseDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsIn(EXPENSE_CATEGORIES)
  category!: ExpenseCategory;

  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount!: number;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'expenseDate must be YYYY-MM-DD',
  })
  expenseDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateRecurringExpenseDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsIn(EXPENSE_CATEGORIES)
  category!: ExpenseCategory;

  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  billingDay!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateRecurringExpenseDto {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  billingDay?: number;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;
}
