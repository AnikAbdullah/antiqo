import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CartItem } from '../cart/entities/cart-item.entity';
import { Product } from '../products/entities/product.entity';
import { Shop } from '../shops/entities/shop.entity';
import { OffersController } from './offers.controller';
import { OffersService } from './offers.service';
import { SellerOffersController } from './seller-offers.controller';
import { Offer } from './entities/offer.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Offer, Product, Shop, CartItem])],
  controllers: [OffersController, SellerOffersController],
  providers: [OffersService],
})
export class OffersModule {}
