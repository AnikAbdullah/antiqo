import {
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
import { ApprovalStatus } from '../../common/enums/approval-status.enum';
import { User } from '../../users/entities/user.entity';

@Entity('shops')
@Unique('UQ_shops_seller', ['sellerId'])
@Index('IDX_shops_approval', ['approvalStatus'])
export class Shop {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  sellerId: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sellerId' })
  seller: User;

  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: ApprovalStatus,
    default: ApprovalStatus.PENDING,
  })
  approvalStatus: ApprovalStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  rejectionReason: string | null;

  // Average of visible reviews (null until the first one) and their count,
  // refreshed whenever a review is added, hidden or restored.
  @Column({
    type: 'decimal',
    precision: 2,
    scale: 1,
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) => (value === null ? null : Number(value)),
    },
  })
  ratingAverage: number | null;

  @Column({ type: 'int', default: 0 })
  ratingCount: number;

  // Set when the shop closes. The row stays for order history; its products
  // are deleted with it.
  @Column({ type: 'timestamp', nullable: true })
  deletedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
