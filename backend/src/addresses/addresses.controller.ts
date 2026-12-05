import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { AddressesService } from './addresses.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';

@Controller('addresses')
export class AddressesController {
  constructor(private readonly addressesService: AddressesService) {}

  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: PaginationQueryDto) {
    return this.addressesService.listForUser(current.userId, query);
  }

  @Post()
  add(@CurrentUser() current: AuthUser, @Body() dto: CreateAddressDto) {
    return this.addressesService.addForUser(current.userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.addressesService.updateForUser(current.userId, id, dto);
  }
}
