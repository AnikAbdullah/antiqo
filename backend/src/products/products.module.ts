import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../categories/entities/category.entity';
import { Shop } from '../shops/entities/shop.entity';
import { Product } from './entities/product.entity';
import { ProductImage } from './entities/product-image.entity';
import { ImageStorageService } from './image-storage.service';
import { createImageStore } from './create-image-store';
import { IMAGE_STORE } from './image-store';
import { ProductSearchService } from './product-search.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { SellerProductsController } from './seller-products.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Product, Shop, Category, ProductImage])],
  controllers: [ProductsController, SellerProductsController],
  providers: [
    ProductsService,
    ImageStorageService,
    ProductSearchService,
    {
      provide: IMAGE_STORE,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const store = createImageStore((key) => config.get<string>(key));
        new Logger('Images').log(`Product images are stored on ${store.name}.`);
        return store;
      },
    },
  ],
  exports: [ProductSearchService],
})
export class ProductsModule {}
