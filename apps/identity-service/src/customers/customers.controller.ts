import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Roles, RolesGuard } from '@common';
import type { RequestUser } from '@common';
import { CustomersService } from './customers.service';
import {
  ListCustomersQueryDto,
  UpdateCustomerStatusDto,
} from './dto/customers.dto';

@Controller('customers')
@Roles('SUPER_ADMIN', 'BRANCH_MANAGER', 'CASHIER')
@UseGuards(RolesGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  list(@Query() query: ListCustomersQueryDto) {
    return this.customersService.list(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.findOne(id);
  }

  @Patch(':id/status')
  setStatus(
    @CurrentUser() actor: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerStatusDto,
  ) {
    return this.customersService.setStatus(actor, id, dto.isActive);
  }
}
