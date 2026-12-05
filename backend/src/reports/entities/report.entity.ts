import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ProductComment } from '../../comments/entities/product-comment.entity';
import { ReportOutcome } from '../../common/enums/report-outcome.enum';
import { ReportStatus } from '../../common/enums/report-status.enum';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';

@Entity('reports')
@Index('IDX_reports_product', ['productId'])
@Index('IDX_reports_reporter', ['reporterId'])
@Index('IDX_reports_status', ['status'])
@Index('IDX_reports_comment', ['commentId'])
// One open report per person and item.
@Index('UQ_reports_open_product', ['reporterId', 'productId'], {
  unique: true,
  where: `"commentId" IS NULL AND "status" = 'open'`,
})
@Index('UQ_reports_open_comment', ['reporterId', 'commentId'], {
  unique: true,
  where: `"commentId" IS NOT NULL AND "status" = 'open'`,
})
export class Report {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  reporterId: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reporterId' })
  reporter: User;

  @Column()
  productId: number;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'productId' })
  product: Product;

  // Set when the report is about a comment on the product.
  @Column({ type: 'int', nullable: true })
  commentId: number | null;

  @ManyToOne(() => ProductComment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'commentId' })
  comment: ProductComment | null;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'enum', enum: ReportStatus, default: ReportStatus.OPEN })
  status: ReportStatus;

  @Column({ type: 'enum', enum: ReportOutcome, nullable: true })
  outcome: ReportOutcome | null;

  @Column({ type: 'text', nullable: true })
  resolutionNote: string | null;

  @Column({ type: 'int', nullable: true })
  resolvedById: number | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'resolvedById' })
  resolvedBy: User | null;

  @Column({ type: 'timestamp', nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
