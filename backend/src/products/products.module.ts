import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../categories/entities/category.entity';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Shop } from '../shops/entities/shop.entity';
import { Product } from './entities/product.entity';
import { ProductImage } from './entities/product-image.entity';
import { ImageStorageService } from './image-storage.service';
import { ProductSearchService } from './product-search.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { SellerProductsController } from './seller-products.controller';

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
  controllers: [ProductsController, SellerProductsController],
  providers: [ProductsService, ImageStorageService, ProductSearchService],
  exports: [ProductSearchService],
})
export class ProductsModule {}
