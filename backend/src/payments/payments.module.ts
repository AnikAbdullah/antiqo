import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MailModule } from '../mail/mail.module';
import { Order } from '../orders/entities/order.entity';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { AdminPaymentsController } from './admin-payments.controller';
import { Payment } from './entities/payment.entity';
import { Refund } from './entities/refund.entity';
import { PaymentsProcessor } from './payments.processor';
import { PaymentsService } from './payments.service';
import { PAYMENT_PROVIDER } from './providers/payment-provider.interface';
import { SslcommerzProvider } from './providers/sslcommerz.provider';
import { SslcommerzController } from './sslcommerz.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Payment, Refund, Order, OrderItem, User, Shop]),
    MailModule,
  ],
  controllers: [SslcommerzController, AdminPaymentsController],
  providers: [
    PaymentsService,
    PaymentsProcessor,
    { provide: PAYMENT_PROVIDER, useClass: SslcommerzProvider },
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
