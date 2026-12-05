import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  PaginationQueryDto,
  pageWindow,
} from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { Address } from './entities/address.entity';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';

@Injectable()
export class AddressesService {
  constructor(
    @InjectRepository(Address)
    private readonly addresses: Repository<Address>,
  ) {}

  async addForUser(userId: number, dto: CreateAddressDto) {
    if (dto.isDefault) {
      await this.addresses.update({ userId }, { isDefault: false });
    }
    const address = this.addresses.create({ ...dto, userId });
    return this.addresses.save(address);
  }

  async updateForUser(userId: number, id: number, dto: UpdateAddressDto) {
    const address = await this.addresses.findOne({ where: { id, userId } });
    if (!address) {
      throw new NotFoundException('Address not found.');
    }
    if (dto.isDefault) {
      await this.addresses.update({ userId }, { isDefault: false });
    }
    if (dto.recipientName !== undefined) {
      address.recipientName = dto.recipientName;
    }
    if (dto.phone !== undefined) {
      address.phone = dto.phone;
    }
    if (dto.line1 !== undefined) {
      address.line1 = dto.line1;
    }
    if (dto.line2 !== undefined) {
      address.line2 = dto.line2;
    }
    if (dto.city !== undefined) {
      address.city = dto.city;
    }
    if (dto.postalCode !== undefined) {
      address.postalCode = dto.postalCode;
    }
    if (dto.isDefault !== undefined) {
      address.isDefault = dto.isDefault;
    }
    return this.addresses.save(address);
  }

  // The default address first, then the rest by date.
  async listForUser(
    userId: number,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<Address>> {
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.addresses.findAndCount({
      where: { userId },
      order: { isDefault: 'DESC', createdAt: order, id: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }
}
