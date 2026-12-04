import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  FindOptionsWhere,
  ILike,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { Category } from '../categories/entities/category.entity';
import { OrderStatus } from '../common/enums/order-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { OrderItem } from '../orders/entities/order-item.entity';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { Shop } from '../shops/entities/shop.entity';
import { Product } from './entities/product.entity';
import { ImageStorageService } from './image-storage.service';
import { ProductImage } from './entities/product-image.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

const MAX_IMAGES_PER_PRODUCT = 8;

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Shop)
    private readonly shops: Repository<Shop>,
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(ProductImage)
    private readonly productImages: Repository<ProductImage>,
    private readonly imageStorage: ImageStorageService,
    @InjectRepository(OrderItem)
    private readonly orderItems: Repository<OrderItem>,
  ) {}

  async create(sellerId: number, dto: CreateProductDto) {
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop) {
      throw new BadRequestException('You need a shop before adding products.');
    }
    const category = await this.categories.findOne({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new NotFoundException('Category not found.');
    }
    const product = this.products.create({
      shopId: shop.id,
      categoryId: dto.categoryId,
      title: dto.title,
      price: dto.price.toFixed(2),
      stock: dto.stock,
      condition: dto.condition,
    });
    return this.products.save(product);
  }

  async findAll(filters: {
    search?: string;
    categoryId?: number;
    minPrice?: number;
    maxPrice?: number;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<Product>> {
    const where: FindOptionsWhere<Product> = {
      status: ProductStatus.ACTIVE,
    };
    if (filters.search) {
      where.title = ILike(`%${filters.search}%`);
    }
    if (filters.categoryId) {
      where.categoryId = filters.categoryId;
    }
    const { minPrice, maxPrice } = filters;
    if (minPrice !== undefined && maxPrice !== undefined) {
      where.price = Between(minPrice.toFixed(2), maxPrice.toFixed(2));
    } else if (minPrice !== undefined) {
      where.price = MoreThanOrEqual(minPrice.toFixed(2));
    } else if (maxPrice !== undefined) {
      where.price = LessThanOrEqual(maxPrice.toFixed(2));
    }

    const page = filters.page && filters.page > 0 ? filters.page : 1;
    const limit = Math.min(
      filters.limit && filters.limit > 0 ? filters.limit : 12,
      50,
    );

    const [items, total] = await this.products.findAndCount({
      where,
      relations: { shop: true, category: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async findOne(id: number) {
    const product = await this.products.findOne({
      where: { id },
      relations: { shop: true, category: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    return product;
  }

  async update(sellerId: number, id: number, dto: UpdateProductDto) {
    const product = await this.findOwned(sellerId, id);
    if (dto.categoryId !== undefined) {
      const category = await this.categories.findOne({
        where: { id: dto.categoryId },
      });
      if (!category) {
        throw new NotFoundException('Category not found.');
      }
      product.categoryId = dto.categoryId;
    }
    if (dto.title !== undefined) {
      product.title = dto.title;
    }
    if (dto.price !== undefined) {
      product.price = dto.price.toFixed(2);
    }
    if (dto.stock !== undefined) {
      product.stock = dto.stock;
    }
    if (dto.condition !== undefined) {
      product.condition = dto.condition;
    }
    return this.products.save(product);
  }

  async remove(sellerId: number, id: number) {
    const product = await this.findOwned(sellerId, id);
    const liveOrderItem = await this.orderItems.findOne({
      where: {
        productId: id,
        order: {
          status: In([
            OrderStatus.PENDING,
            OrderStatus.CONFIRMED,
            OrderStatus.SHIPPED,
          ]),
        },
      },
      relations: { order: true },
    });
    if (liveOrderItem) {
      throw new ConflictException(
        'Cannot delete a product that is part of active orders.',
      );
    }
    await this.products.remove(product);
    return { deleted: true };
  }

  async addImage(
    sellerId: number,
    productId: number,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('No image uploaded.');
    }
    const product = await this.findOwned(sellerId, productId);
    const count = await this.productImages.count({
      where: { productId: product.id },
    });
    if (count >= MAX_IMAGES_PER_PRODUCT) {
      throw new BadRequestException(
        `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images.`,
      );
    }

    const stored = await this.imageStorage.store(file.buffer);
    try {
      return await this.productImages.save(
        this.productImages.create({ productId: product.id, ...stored }),
      );
    } catch (error) {
      await this.imageStorage.remove([stored.path, stored.thumbnailPath]);
      throw error;
    }
  }

  async removeImage(sellerId: number, productId: number, imageId: number) {
    const product = await this.findOwned(sellerId, productId);
    const image = await this.productImages.findOne({
      where: { id: imageId, productId: product.id },
    });
    if (!image) {
      throw new NotFoundException('Image not found.');
    }
    await this.productImages.remove(image);
    await this.imageStorage.remove([image.path, image.thumbnailPath]);
    return { removed: true };
  }

  async setStatus(id: number, status: ProductStatus) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    product.status = status;
    return this.products.save(product);
  }

  hide(id: number) {
    return this.setStatus(id, ProductStatus.HIDDEN);
  }

  restore(id: number) {
    return this.setStatus(id, ProductStatus.ACTIVE);
  }

  private async findOwned(sellerId: number, id: number) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop || product.shopId !== shop.id) {
      throw new ForbiddenException('This product is not yours.');
    }
    return product;
  }
}
