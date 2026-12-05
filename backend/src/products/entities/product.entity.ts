import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Category } from '../../categories/entities/category.entity';
import { ProductCondition } from '../../common/enums/product-condition.enum';
import { ProductStatus } from '../../common/enums/product-status.enum';
import { Shop } from '../../shops/entities/shop.entity';
import { ProductImage } from './product-image.entity';

@Entity('products')
@Index('IDX_products_shop', ['shopId'])
@Index('IDX_products_category', ['categoryId'])
@Index('IDX_products_status_created', ['status', 'createdAt'])
@Check('CHK_products_stock', '"stock" >= 0')
@Check('CHK_products_price', '"price" >= 0')
@Check('CHK_products_year', '"year" BETWEEN 1000 AND 2100')
// Full-text (GIN on searchVector) and fuzzy title (GIN trigram) indexes are
// created in the migration; TypeORM cannot describe them.
@Index('IDX_products_search', { synchronize: false })
@Index('IDX_products_title_trgm', { synchronize: false })
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  shopId: number;

  @ManyToOne(() => Shop, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'shopId' })
  shop: Shop;

  @Column()
  categoryId: number;

  @ManyToOne(() => Category, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categoryId' })
  category: Category;

  @Column()
  title: string;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: string;

  @Column({ type: 'int', default: 0 })
  stock: number;

  @Column({ type: 'enum', enum: ProductCondition })
  condition: ProductCondition;

  @Column({ type: 'enum', enum: ProductStatus, default: ProductStatus.ACTIVE })
  status: ProductStatus;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  // Free text such as "1960s" or "Victorian".
  @Column({ type: 'varchar', length: 60, nullable: true })
  era: string | null;

  @Column({ type: 'int', nullable: true })
  year: number | null;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  materials: string[];

  // Free text such as "45 × 30 × 80 cm".
  @Column({ type: 'varchar', length: 120, nullable: true })
  dimensions: string | null;

  // What the seller knows about origin, maker marks or restoration.
  @Column({ type: 'text', nullable: true })
  authenticity: string | null;

  // Kept up to date by a trigger from title, description, era and
  // materials; only read by search queries.
  @Column({
    type: 'tsvector',
    nullable: true,
    select: false,
    insert: false,
    update: false,
  })
  searchVector: string | null;

  @OneToMany(() => ProductImage, (image) => image.product)
  images: ProductImage[];

  // Set when the seller deletes the product. The row stays so orders, offers
  // and reports keep pointing at it, but it never shows or sells again.
  @Column({ type: 'timestamp', nullable: true })
  deletedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
