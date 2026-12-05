import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Category } from '../categories/entities/category.entity';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { openBusiness } from '../orders/open-business';
import { Shop } from '../shops/entities/shop.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { ProductDetailsDto } from './dto/product-details.dto';
import { SellerProductsQueryDto } from './dto/seller-products-query.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductImage } from './entities/product-image.entity';
import { Product } from './entities/product.entity';
import { ImageStorageService } from './image-storage.service';
import { ProductSearchService } from './product-search.service';
import { retireProducts } from './retire-products';
import { coded } from '../common/errors/error-codes';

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
    private readonly search: ProductSearchService,
  ) {}

  async create(sellerId: number, dto: CreateProductDto) {
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (shop?.deletedAt) {
      throw new ConflictException(coded('SHOP_CLOSED', 'Your shop is closed.'));
    }
    if (shop?.approvalStatus !== ApprovalStatus.APPROVED) {
      throw new BadRequestException(
        coded(
          'SHOP_REQUIRED',
          'Your shop needs to be approved before you add products.',
        ),
      );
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
    applyDetails(product, dto);
    return this.products.save(product);
  }

  // The public product page: details, every photo in order (the first is
  // primary), the category with its parent, and the shop with its rating.
  async findOne(id: number) {
    const product = await this.search.findVisible(id);
    const images = await this.productImages.find({
      where: { productId: id },
      order: { position: 'ASC', id: 'ASC' },
    });
    const { shop } = product;
    return {
      ...product,
      shop: {
        id: shop.id,
        name: shop.name,
        description: shop.description,
        ratingAverage: shop.ratingAverage,
        ratingCount: shop.ratingCount,
      },
      images: images.map(publicImage),
      primaryImage: images.length ? publicImage(images[0]) : null,
    };
  }

  // A seller's own products in any status (except deleted), newest first.
  async listOwn(
    sellerId: number,
    query: SellerProductsQueryDto,
  ): Promise<PaginatedResult<Product>> {
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop) {
      throw new NotFoundException('You do not have a shop yet.');
    }
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.products.findAndCount({
      where: {
        shopId: shop.id,
        deletedAt: IsNull(),
        ...(query.status ? { status: query.status } : {}),
      },
      relations: { category: true, images: true },
      order: { createdAt: order, id: order, images: { position: 'ASC' } },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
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
    applyDetails(product, dto);
    return this.products.save(product);
  }

  // Soft delete: the product disappears for good, but its row and photos stay
  // so past orders, offers and reports still make sense.
  async remove(sellerId: number, id: number) {
    const product = await this.findOwned(sellerId, id);
    await this.products.manager.transaction(async (manager) => {
      const open = await openBusiness(manager, { productIds: [product.id] });
      if (open.orders > 0) {
        throw new ConflictException(
          coded(
            'PRODUCT_IN_ACTIVE_ORDERS',
            'Cannot delete a product that is part of active orders.',
          ),
        );
      }
      await retireProducts(manager, { ids: [product.id] });
    });
    return { deleted: true };
  }

  async addImage(
    sellerId: number,
    productId: number,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException(
        coded('IMAGE_REQUIRED', 'No image uploaded.'),
      );
    }
    const product = await this.findOwned(sellerId, productId);
    const count = await this.productImages.count({
      where: { productId: product.id },
    });
    if (count >= MAX_IMAGES_PER_PRODUCT) {
      throw new BadRequestException(
        coded(
          'IMAGE_LIMIT_REACHED',
          `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images.`,
        ),
      );
    }

    const last = await this.productImages.findOne({
      where: { productId: product.id },
      order: { position: 'DESC' },
    });
    const stored = await this.imageStorage.store(file.buffer);
    try {
      return await this.productImages.save(
        this.productImages.create({
          productId: product.id,
          ...stored,
          position: last ? last.position + 1 : 0,
        }),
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

  // Sets the display order; the first image becomes the primary one. The
  // list must name every image of the product exactly once.
  async reorderImages(sellerId: number, productId: number, imageIds: number[]) {
    const product = await this.findOwned(sellerId, productId);
    const images = await this.productImages.find({
      where: { productId: product.id },
    });
    const unique = new Set(imageIds);
    if (
      unique.size !== imageIds.length ||
      unique.size !== images.length ||
      images.some((image) => !unique.has(image.id))
    ) {
      throw new BadRequestException(
        coded(
          'IMAGE_ORDER_INVALID',
          'imageIds must list every image of this product exactly once.',
        ),
      );
    }
    await this.productImages.manager.transaction(async (manager) => {
      for (const [position, id] of imageIds.entries()) {
        await manager.update(ProductImage, { id }, { position });
      }
    });
    const ordered = await this.productImages.find({
      where: { productId: product.id, id: In(imageIds) },
      order: { position: 'ASC' },
    });
    return ordered.map(publicImage);
  }

  async setStatus(id: number, status: ProductStatus) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    if (product.deletedAt) {
      throw new ConflictException(
        coded('PRODUCT_DELETED', 'This product was deleted by its seller.'),
      );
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
    const product = await this.products.findOne({
      where: { id, deletedAt: IsNull() },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop || product.shopId !== shop.id) {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'This product is not yours.'),
      );
    }
    return product;
  }
}

function applyDetails(product: Product, dto: ProductDetailsDto) {
  const text = (value: string | null | undefined) =>
    value === undefined ? undefined : value?.trim() || null;
  const fields = {
    description: text(dto.description),
    era: text(dto.era),
    dimensions: text(dto.dimensions),
    authenticity: text(dto.authenticity),
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) {
      product[key as keyof typeof fields] = value;
    }
  }
  if (dto.year !== undefined) {
    product.year = dto.year;
  }
  if (dto.materials !== undefined) {
    // null clears the list, like the other details.
    product.materials = dto.materials ?? [];
  }
}

function publicImage(image: ProductImage) {
  return {
    id: image.id,
    path: image.path,
    thumbnailPath: image.thumbnailPath,
    position: image.position,
  };
}
