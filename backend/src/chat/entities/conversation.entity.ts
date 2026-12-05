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
import { ConversationType } from '../../common/enums/conversation-type.enum';
import { SupportStatus } from '../../common/enums/support-status.enum';
import { Order } from '../../orders/entities/order.entity';
import { Product } from '../../products/entities/product.entity';
import { Shop } from '../../shops/entities/shop.entity';
import { User } from '../../users/entities/user.entity';

// One table for both kinds of chat:
//   shop    - a buyer (requester) and the shop's seller, optionally about a product
//   support - a buyer or seller (requester) and the admin team
@Entity('conversations')
@Index(
  'UQ_conversations_shop_product',
  ['requesterId', 'shopId', 'productId'],
  { unique: true, where: `"type" = 'shop' AND "productId" IS NOT NULL` },
)
@Index('IDX_conversations_requester', ['requesterId', 'lastMessageAt'])
@Index('IDX_conversations_shop', ['shopId', 'lastMessageAt'])
@Index('IDX_conversations_support', ['type', 'supportStatus'])
@Check(
  'CHK_conversations_kind',
  `("type" = 'shop' AND "shopId" IS NOT NULL AND "supportStatus" IS NULL) OR ("type" = 'support' AND "shopId" IS NULL AND "supportStatus" IS NOT NULL)`,
)
export class Conversation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'enum', enum: ConversationType })
  type: ConversationType;

  @Column()
  requesterId: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'requesterId' })
  requester: User;

  @Column({ type: 'int', nullable: true })
  shopId: number | null;

  @ManyToOne(() => Shop, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'shopId' })
  shop: Shop | null;

  @Column({ type: 'int', nullable: true })
  productId: number | null;

  @ManyToOne(() => Product, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'productId' })
  product: Product | null;

  @Column({ type: 'int', nullable: true })
  orderId: number | null;

  @ManyToOne(() => Order, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'orderId' })
  order: Order | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  subject: string | null;

  @Column({ type: 'enum', enum: SupportStatus, nullable: true })
  supportStatus: SupportStatus | null;

  @Column({ type: 'int', nullable: true })
  assignedAdminId: number | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assignedAdminId' })
  assignedAdmin: User | null;

  @Column({ type: 'timestamp', nullable: true })
  lastMessageAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
