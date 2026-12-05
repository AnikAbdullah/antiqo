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
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { AddressesService } from './addresses.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import { AddressResponse } from './dto/address-response.dto';

@ApiTags('Addresses')
@Controller('addresses')
export class AddressesController {
  constructor(private readonly addressesService: AddressesService) {}

  @ApiPage(AddressResponse)
  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: PaginationQueryDto) {
    return this.addressesService.listForUser(current.userId, query);
  }

  @ApiData(AddressResponse)
  @Post()
  add(@CurrentUser() current: AuthUser, @Body() dto: CreateAddressDto) {
    return this.addressesService.addForUser(current.userId, dto);
  }

  @ApiData(AddressResponse)
  @Patch(':id')
  update(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.addressesService.updateForUser(current.userId, id, dto);
  }
}
