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
import { ReportStatus } from '../../common/enums/report-status.enum';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';

@Entity('reports')
@Index('IDX_reports_product', ['productId'])
@Index('IDX_reports_reporter', ['reporterId'])
@Index('IDX_reports_status', ['status'])
@Index('IDX_reports_comment', ['commentId'])
export class Report {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  reporterId: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'reporterId' })
  reporter: User;

  @Column()
  productId: number;

  @ManyToOne(() => Product)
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

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
