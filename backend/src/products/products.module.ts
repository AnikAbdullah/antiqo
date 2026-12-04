import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../categories/entities/category.entity';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Shop } from '../shops/entities/shop.entity';
import { Product } from './entities/product.entity';
import { ProductImage } from './entities/product-image.entity';
import { ImageStorageService } from './image-storage.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Product,
      Shop,
      Category,
      ProductImage,
      OrderItem,
    ]),
  ],
  controllers: [ProductsController],
  providers: [ProductsService, ImageStorageService],
})
export class ProductsModule {}
