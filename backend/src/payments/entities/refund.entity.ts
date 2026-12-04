import { Exclude } from 'class-transformer';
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
import { RefundStatus } from '../../common/enums/refund-status.enum';
import { Order } from '../../orders/entities/order.entity';
import { Return } from '../../returns/entities/return.entity';
import { Payment } from './payment.entity';

export type RefundMethod = 'gateway' | 'manual';

// Every refund, online (through the gateway) or cash, recorded the same way.
@Entity('refunds')
@Index('IDX_refunds_order', ['orderId'])
@Check('CHK_refunds_amount', '"amountPaisa" > 0')
export class Refund {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  orderId: number;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order: Order;

  @Column({ type: 'int', nullable: true })
  paymentId: number | null;

  @ManyToOne(() => Payment, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'paymentId' })
  payment: Payment | null;

  @Column({ type: 'int', nullable: true })
  returnId: number | null;

  @ManyToOne(() => Return, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'returnId' })
  return: Return | null;

  @Column({ type: 'int' })
  amountPaisa: number;

  @Column({ type: 'varchar', length: 10 })
  method: RefundMethod;

  @Column({ type: 'enum', enum: RefundStatus, default: RefundStatus.PENDING })
  status: RefundStatus;

  @Column({ type: 'varchar', length: 255 })
  reason: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  gatewayRefundId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  failureReason: string | null;

  @Exclude()
  @Column({ type: 'jsonb', nullable: true })
  gatewayResponse: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
