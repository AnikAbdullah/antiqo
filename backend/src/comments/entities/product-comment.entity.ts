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
import { CommentStatus } from '../../common/enums/comment-status.enum';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';

// Public questions and discussion on a product page, one level of replies.
// Deleting is soft (deletedAt) so a thread keeps its shape.
@Entity('product_comments')
@Index('IDX_product_comments_thread', ['productId', 'parentId', 'createdAt'])
@Index('IDX_product_comments_parent', ['parentId'])
@Index('IDX_product_comments_author', ['authorId'])
@Check('CHK_product_comments_body', `char_length("body") BETWEEN 1 AND 2000`)
export class ProductComment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  productId: number;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'productId' })
  product: Product;

  @Column()
  authorId: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'authorId' })
  author: User;

  @Column({ type: 'int', nullable: true })
  parentId: number | null;

  @ManyToOne(() => ProductComment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'parentId' })
  parent: ProductComment | null;

  @Column({ type: 'text' })
  body: string;

  @Column({
    type: 'enum',
    enum: CommentStatus,
    default: CommentStatus.VISIBLE,
  })
  status: CommentStatus;

  @Column({ type: 'timestamp', nullable: true })
  editedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  deletedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
