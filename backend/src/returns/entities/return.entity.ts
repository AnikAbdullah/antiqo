import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { ReturnStatus } from '../../common/enums/return-status.enum';
import { Order } from '../../orders/entities/order.entity';

@Entity('returns')
@Unique('UQ_returns_order', ['orderId'])
@Check('CHK_returns_refund', '"refundAmount" IS NULL OR "refundAmount" >= 0')
export class Return {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  orderId: number;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order: Order;

  @Column({ type: 'enum', enum: ReturnStatus, default: ReturnStatus.REQUESTED })
  status: ReturnStatus;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'boolean', nullable: true })
  resaleFit: boolean | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  refundAmount: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
