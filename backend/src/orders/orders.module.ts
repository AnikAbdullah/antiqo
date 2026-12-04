import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Address } from '../addresses/entities/address.entity';
import { CartItem } from '../cart/entities/cart-item.entity';
import { MailModule } from '../mail/mail.module';
import { Offer } from '../offers/entities/offer.entity';
import { PaymentsModule } from '../payments/payments.module';
import { Product } from '../products/entities/product.entity';
import { SettingsModule } from '../settings/settings.module';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { SellerOrdersController } from './seller-orders.controller';
import { OrderItem } from './entities/order-item.entity';
import { Order } from './entities/order.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      OrderItem,
      CartItem,
      Address,
      Offer,
      Product,
      Shop,
      User,
    ]),
    MailModule,
    SettingsModule,
    PaymentsModule,
  ],
  controllers: [OrdersController, SellerOrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
