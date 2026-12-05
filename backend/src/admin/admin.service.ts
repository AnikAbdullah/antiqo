import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, In, IsNull, Not, ObjectLiteral } from 'typeorm';
import { Conversation } from '../chat/entities/conversation.entity';
import { ListSort, pageWindow } from '../common/dto/pagination-query.dto';
import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ConversationType } from '../common/enums/conversation-type.enum';
import { OrderStatus } from '../common/enums/order-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { RefundStatus } from '../common/enums/refund-status.enum';
import { ReportStatus } from '../common/enums/report-status.enum';
import { ReturnStatus } from '../common/enums/return-status.enum';
import { SupportStatus } from '../common/enums/support-status.enum';
import { TransactionStatus } from '../common/enums/transaction-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { containsPattern } from '../common/utils/like';
import { fromPaisa } from '../common/utils/money.util';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { Payment } from '../payments/entities/payment.entity';
import { Refund } from '../payments/entities/refund.entity';
import { Product } from '../products/entities/product.entity';
import { Report } from '../reports/entities/report.entity';
import { Return } from '../returns/entities/return.entity';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import {
  AdminOrdersQueryDto,
  AdminProductsQueryDto,
  AdminShopsQueryDto,
  AdminUsersQueryDto,
} from './dto/admin-query.dto';

type Counts = Record<string, number>;

// Read-only views for the admin panel: one dashboard of counts and paged,
// filterable lists. Actions stay on their own endpoints (approve a shop,
// suspend a user, hide a product, resolve a report).
@Injectable()
export class AdminService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async dashboard() {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [
      roles,
      userStatuses,
      newUsers,
      shops,
      products,
      outOfStock,
      orders,
      newOrders,
      sales,
      onlinePaid,
      openReports,
      openTickets,
      returnsToInspect,
      failedRefunds,
      deleted,
    ] = await Promise.all([
      this.countBy(User, 'role', true),
      this.countBy(User, 'status', true),
      this.db
        .getRepository(User)
        .createQueryBuilder('u')
        .where('u.createdAt >= :weekAgo', { weekAgo })
        .getCount(),
      this.countBy(Shop, 'approvalStatus', true),
      this.countBy(Product, 'status', true),
      this.db.getRepository(Product).count({
        where: { status: ProductStatus.ACTIVE, stock: 0 },
      }),
      this.countBy(Order, 'status'),
      this.db
        .getRepository(Order)
        .createQueryBuilder('o')
        .where('o.createdAt >= :weekAgo', { weekAgo })
        .getCount(),
      this.db
        .getRepository(Order)
        .createQueryBuilder('o')
        .select('COALESCE(SUM(o.total), 0)', 'value')
        .addSelect('COALESCE(SUM(o.commission), 0)', 'commission')
        .where('o.status = :delivered', { delivered: OrderStatus.DELIVERED })
        .getRawOne<{ value: string; commission: string }>(),
      this.db
        .getRepository(Payment)
        .createQueryBuilder('p')
        .select('COALESCE(SUM(p.amountPaisa - p.refundedPaisa), 0)', 'paisa')
        .where('p.status IN (:...paid)', {
          paid: [TransactionStatus.SUCCEEDED, TransactionStatus.REFUNDED],
        })
        .getRawOne<{ paisa: string }>(),
      this.db
        .getRepository(Report)
        .count({ where: { status: ReportStatus.OPEN } }),
      this.db.getRepository(Conversation).count({
        where: {
          type: ConversationType.SUPPORT,
          supportStatus: SupportStatus.OPEN,
        },
      }),
      this.db
        .getRepository(Return)
        .count({ where: { status: ReturnStatus.REQUESTED } }),
      this.db
        .getRepository(Refund)
        .count({ where: { status: RefundStatus.FAILED } }),
      Promise.all(
        [User, Shop, Product].map((entity) =>
          this.db.getRepository(entity).count({
            where: { deletedAt: Not(IsNull()) },
          }),
        ),
      ),
    ]);

    return {
      users: {
        total: sum(roles),
        buyers: roles[UserRole.BUYER] ?? 0,
        sellers: roles[UserRole.SELLER] ?? 0,
        admins: roles[UserRole.ADMIN] ?? 0,
        suspended: userStatuses[UserStatus.SUSPENDED] ?? 0,
        joinedLast7Days: newUsers,
        deleted: deleted[0],
      },
      shops: {
        approved: shops[ApprovalStatus.APPROVED] ?? 0,
        pending: shops[ApprovalStatus.PENDING] ?? 0,
        rejected: shops[ApprovalStatus.REJECTED] ?? 0,
        closed: deleted[1],
      },
      products: {
        active: products[ProductStatus.ACTIVE] ?? 0,
        hidden: products[ProductStatus.HIDDEN] ?? 0,
        activeOutOfStock: outOfStock,
        deleted: deleted[2],
      },
      orders: {
        total: sum(orders),
        placedLast7Days: newOrders,
        byStatus: Object.fromEntries(
          Object.values(OrderStatus).map((s) => [s, orders[s] ?? 0]),
        ),
      },
      sales: {
        deliveredValue: Number(sales?.value ?? 0).toFixed(2),
        commissionEarned: Number(sales?.commission ?? 0).toFixed(2),
        collectedOnline: fromPaisa(Number(onlinePaid?.paisa ?? 0)),
      },
      needsAttention: {
        pendingShops: shops[ApprovalStatus.PENDING] ?? 0,
        openReports,
        openSupportTickets: openTickets,
        returnsToInspect,
        failedRefunds,
      },
    };
  }

  async users(query: AdminUsersQueryDto) {
    const { page, limit, skip, order } = pageWindow(query);
    const qb = this.db
      .getRepository(User)
      .createQueryBuilder('u')
      .orderBy('u.createdAt', order)
      .addOrderBy('u.id', order);
    if (query.q) {
      qb.andWhere(
        new Brackets((w) =>
          w.where('u.name ILIKE :q').orWhere('u.email ILIKE :q'),
        ),
        { q: containsPattern(query.q) },
      );
    }
    if (query.role) {
      qb.andWhere('u.role = :role', { role: query.role });
    }
    if (query.status) {
      qb.andWhere('u.status = :status', { status: query.status });
    }
    qb.andWhere(`u.deletedAt IS ${query.deleted ? 'NOT ' : ''}NULL`);
    const [rows, total] = await qb.skip(skip).take(limit).getManyAndCount();
    const shops = rows.length
      ? await this.db.getRepository(Shop).find({
          where: { sellerId: In(rows.map((u) => u.id)) },
        })
      : [];
    const items = rows.map((u) => {
      const shop = shops.find((s) => s.sellerId === u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status,
        emailVerified: u.emailVerified,
        createdAt: u.createdAt,
        deletedAt: u.deletedAt,
        shop: shop
          ? {
              id: shop.id,
              name: shop.name,
              approvalStatus: shop.approvalStatus,
              closedAt: shop.deletedAt,
            }
          : null,
      };
    });
    return { items, total, page, limit };
  }

  // Pending applications come oldest first, as a review queue, unless
  // sort says otherwise.
  async shops(query: AdminShopsQueryDto) {
    const { page, limit, skip, order } = pageWindow(
      query,
      query.status === ApprovalStatus.PENDING
        ? ListSort.OLDEST
        : ListSort.NEWEST,
    );
    const qb = this.db
      .getRepository(Shop)
      .createQueryBuilder('s')
      .innerJoin('s.seller', 'seller')
      .addSelect(['seller.id', 'seller.name', 'seller.email', 'seller.status'])
      .orderBy('s.createdAt', order)
      .addOrderBy('s.id', order);
    if (query.q) {
      qb.andWhere('s.name ILIKE :q', { q: containsPattern(query.q) });
    }
    if (query.status) {
      qb.andWhere('s.approvalStatus = :status', { status: query.status });
    }
    qb.andWhere(`s.deletedAt IS ${query.deleted ? 'NOT ' : ''}NULL`);
    const [rows, total] = await qb.skip(skip).take(limit).getManyAndCount();
    const productCounts = await this.countPer(
      Product,
      'shopId',
      rows.map((s) => s.id),
      { deletedAt: null },
    );
    const items = rows.map((shop) => ({
      ...shop,
      productCount: productCounts.get(shop.id) ?? 0,
    }));
    return { items, total, page, limit };
  }

  async orders(
    query: AdminOrdersQueryDto,
  ): Promise<PaginatedResult<Order & { itemCount: number }>> {
    const { page, limit, skip, order } = pageWindow(query);
    const qb = this.db
      .getRepository(Order)
      .createQueryBuilder('o')
      .innerJoin('o.buyer', 'buyer')
      .addSelect(['buyer.id', 'buyer.name', 'buyer.email'])
      .innerJoin('o.shop', 'shop')
      .addSelect(['shop.id', 'shop.name'])
      .orderBy('o.createdAt', order)
      .addOrderBy('o.id', order);
    if (query.status) {
      qb.andWhere('o.status = :status', { status: query.status });
    }
    if (query.paymentStatus) {
      qb.andWhere('o.paymentStatus = :paymentStatus', {
        paymentStatus: query.paymentStatus,
      });
    }
    if (query.shopId) {
      qb.andWhere('o.shopId = :shopId', { shopId: query.shopId });
    }
    if (query.buyerId) {
      qb.andWhere('o.buyerId = :buyerId', { buyerId: query.buyerId });
    }
    const [rows, total] = await qb.skip(skip).take(limit).getManyAndCount();
    const itemCounts = await this.countPer(
      OrderItem,
      'orderId',
      rows.map((o) => o.id),
    );
    const items = rows.map((order) =>
      Object.assign(order, { itemCount: itemCounts.get(order.id) ?? 0 }),
    );
    return { items, total, page, limit };
  }

  // Every product, hidden ones included, with how many open reports it has.
  // Deleted products are listed only with ?deleted=true.
  async products(query: AdminProductsQueryDto) {
    const { page, limit, skip, order } = pageWindow(query);
    const qb = this.db
      .getRepository(Product)
      .createQueryBuilder('p')
      .innerJoin('p.shop', 'shop')
      .addSelect(['shop.id', 'shop.name'])
      .innerJoinAndSelect('p.category', 'category')
      .orderBy('p.createdAt', order)
      .addOrderBy('p.id', order);
    if (query.q) {
      qb.andWhere('p.title ILIKE :q', { q: containsPattern(query.q) });
    }
    if (query.status) {
      qb.andWhere('p.status = :status', { status: query.status });
    }
    qb.andWhere(`p.deletedAt IS ${query.deleted ? 'NOT ' : ''}NULL`);
    if (query.shopId) {
      qb.andWhere('p.shopId = :shopId', { shopId: query.shopId });
    }
    if (query.categoryId) {
      qb.andWhere('p.categoryId = :categoryId', {
        categoryId: query.categoryId,
      });
    }
    const [rows, total] = await qb.skip(skip).take(limit).getManyAndCount();
    const reportCounts = await this.countPer(
      Report,
      'productId',
      rows.map((p) => p.id),
      { status: ReportStatus.OPEN },
    );
    const items = rows.map((product) => ({
      ...product,
      openReports: reportCounts.get(product.id) ?? 0,
    }));
    return { items, total, page, limit };
  }

  // How many rows of `entity` point at each of `ids` through `column`.
  private async countPer<T extends ObjectLiteral>(
    entity: new () => T,
    column: string,
    ids: number[],
    where: Record<string, unknown> = {},
  ) {
    const counts = new Map<number, number>();
    if (ids.length === 0) {
      return counts;
    }
    const qb = this.db
      .getRepository(entity)
      .createQueryBuilder('t')
      .select(`t.${column}`, 'id')
      .addSelect('COUNT(*)', 'count')
      .where(`t.${column} IN (:...ids)`, { ids })
      .groupBy(`t.${column}`);
    for (const [key, value] of Object.entries(where)) {
      if (value === null) {
        qb.andWhere(`t.${key} IS NULL`);
      } else {
        qb.andWhere(`t.${key} = :${key}`, { [key]: value });
      }
    }
    const rows = await qb.getRawMany<{ id: number; count: string }>();
    for (const row of rows) {
      counts.set(Number(row.id), Number(row.count));
    }
    return counts;
  }

  // Rows of `entity` grouped by `column`; `liveOnly` leaves out deleted ones.
  private async countBy<T extends object>(
    entity: new () => T,
    column: string,
    liveOnly = false,
  ): Promise<Counts> {
    const qb = this.db
      .getRepository(entity)
      .createQueryBuilder('t')
      .select(`t.${column}`, 'key')
      .addSelect('COUNT(*)', 'count')
      .groupBy(`t.${column}`);
    if (liveOnly) {
      qb.where('t.deletedAt IS NULL');
    }
    const rows = await qb.getRawMany<{ key: string; count: string }>();
    return Object.fromEntries(rows.map((r) => [r.key, Number(r.count)]));
  }
}

function sum(counts: Counts) {
  return Object.values(counts).reduce((a, b) => a + b, 0);
}
