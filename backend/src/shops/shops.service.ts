import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { Shop } from './entities/shop.entity';
import { CreateShopDto } from './dto/create-shop.dto';
import { UpdateShopDto } from './dto/update-shop.dto';

@Injectable()
export class ShopsService {
  constructor(
    @InjectRepository(Shop)
    private readonly shops: Repository<Shop>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
  ) {}

  async apply(sellerId: number, dto: CreateShopDto) {
    const existing = await this.shops.findOne({ where: { sellerId } });
    if (existing?.approvalStatus === ApprovalStatus.PENDING) {
      throw new ConflictException(
        'Your shop application is still under review.',
      );
    }
    if (existing?.approvalStatus === ApprovalStatus.APPROVED) {
      throw new ConflictException('You already have a shop.');
    }
    if (existing) {
      existing.name = dto.name;
      existing.description = dto.description ?? existing.description;
      existing.approvalStatus = ApprovalStatus.PENDING;
      existing.rejectionReason = null;
      return this.shops.save(existing);
    }
    return this.shops.save(
      this.shops.create({
        sellerId,
        name: dto.name,
        description: dto.description ?? null,
      }),
    );
  }

  async getOwn(sellerId: number) {
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop) {
      throw new NotFoundException('You do not have a shop yet.');
    }
    return shop;
  }

  async updateOwn(sellerId: number, dto: UpdateShopDto) {
    const shop = await this.getOwn(sellerId);
    if (dto.name !== undefined) {
      shop.name = dto.name;
    }
    if (dto.description !== undefined) {
      shop.description = dto.description;
    }
    return this.shops.save(shop);
  }

  async approve(id: number) {
    const shop = await this.shops.findOne({ where: { id } });
    if (!shop) {
      throw new NotFoundException('Shop not found.');
    }
    shop.approvalStatus = ApprovalStatus.APPROVED;
    shop.rejectionReason = null;
    await this.shops.save(shop);

    const owner = await this.users.findOne({ where: { id: shop.sellerId } });
    if (owner && owner.role === UserRole.BUYER) {
      owner.role = UserRole.SELLER;
      await this.users.save(owner);
    }
    return shop;
  }

  async reject(id: number, reason?: string) {
    const shop = await this.shops.findOne({ where: { id } });
    if (!shop) {
      throw new NotFoundException('Shop not found.');
    }
    shop.approvalStatus = ApprovalStatus.REJECTED;
    shop.rejectionReason = reason?.trim() || null;
    return this.shops.save(shop);
  }

  async getPublicShop(id: number) {
    const shop = await this.shops.findOne({ where: { id } });
    if (!shop || shop.approvalStatus !== ApprovalStatus.APPROVED) {
      throw new NotFoundException('Shop not found.');
    }
    const products = await this.products.find({
      where: { shopId: shop.id, status: ProductStatus.ACTIVE },
      order: { createdAt: 'DESC' },
    });
    return { shop, products };
  }
}
