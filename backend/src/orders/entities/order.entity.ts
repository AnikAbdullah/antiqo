import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { PaymentStatus } from '../../common/enums/payment-status.enum';
import { Shop } from '../../shops/entities/shop.entity';
import { User } from '../../users/entities/user.entity';
import { ShippingAddress } from './shipping-address.embedded';

export type CancelledBy = 'buyer' | 'seller';

@Entity('orders')
@Index('IDX_orders_buyer_created', ['buyerId', 'createdAt'])
@Index('IDX_orders_shop_status', ['shopId', 'status'])
@Check('CHK_orders_total', '"total" >= 0')
export class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  buyerId: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'buyerId' })
  buyer: User;

  @Column()
  shopId: number;

  @ManyToOne(() => Shop)
  @JoinColumn({ name: 'shopId' })
  shop: Shop;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING })
  status: OrderStatus;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  itemsTotal: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  deliveryFee: string;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  total: string;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    default: PaymentStatus.COD_PENDING,
  })
  paymentStatus: PaymentStatus;

  @Column(() => ShippingAddress, { prefix: 'ship' })
  shipping: ShippingAddress;

  @Column({ type: 'timestamp', nullable: true })
  deliveredAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  cancelledBy: CancelledBy | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
