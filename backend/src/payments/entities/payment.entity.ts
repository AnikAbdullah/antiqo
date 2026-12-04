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
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { TransactionStatus } from '../../common/enums/transaction-status.enum';
import { Order } from '../../orders/entities/order.entity';

@Entity('payments')
@Unique('UQ_payments_tran_id', ['tranId'])
@Index('IDX_payments_order', ['orderId'])
@Index('IDX_payments_status', ['status'])
@Check('CHK_payments_amount', '"amountPaisa" > 0')
@Check(
  'CHK_payments_refunded',
  '"refundedPaisa" >= 0 AND "refundedPaisa" <= "amountPaisa"',
)
export class Payment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  orderId: number;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'orderId' })
  order: Order;

  @Column({ type: 'varchar', length: 20 })
  provider: string;

  // Our id for this attempt, sent to the gateway as tran_id.
  @Column({ type: 'varchar', length: 30 })
  tranId: string;

  @Column({ type: 'int' })
  amountPaisa: number;

  @Column({ type: 'char', length: 3, default: 'BDT' })
  currency: string;

  @Column({
    type: 'enum',
    enum: TransactionStatus,
    default: TransactionStatus.INITIATED,
  })
  status: TransactionStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  gatewayUrl: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  valId: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bankTranId: string | null;

  // What the buyer paid with, e.g. "BKASH-BKash" or "VISA-Dutch Bangla".
  @Column({ type: 'varchar', length: 80, nullable: true })
  method: string | null;

  @Column({ type: 'int', default: 0 })
  refundedPaisa: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  failureReason: string | null;

  @Exclude()
  @Column({ type: 'jsonb', nullable: true })
  gatewayResponse: Record<string, unknown> | null;

  @Column({ type: 'timestamp', nullable: true })
  paidAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
