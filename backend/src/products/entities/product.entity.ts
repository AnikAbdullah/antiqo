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
import { Category } from '../../categories/entities/category.entity';
import { ProductCondition } from '../../common/enums/product-condition.enum';
import { ProductStatus } from '../../common/enums/product-status.enum';
import { Shop } from '../../shops/entities/shop.entity';

@Entity('products')
@Index('IDX_products_shop', ['shopId'])
@Index('IDX_products_category', ['categoryId'])
@Index('IDX_products_status_created', ['status', 'createdAt'])
@Check('CHK_products_stock', '"stock" >= 0')
@Check('CHK_products_price', '"price" >= 0')
export class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  shopId: number;

  @ManyToOne(() => Shop)
  @JoinColumn({ name: 'shopId' })
  shop: Shop;

  @Column()
  categoryId: number;

  @ManyToOne(() => Category)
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

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
