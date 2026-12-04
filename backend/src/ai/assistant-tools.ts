import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { OrderStatus } from '../common/enums/order-status.enum';
import { ProductCondition } from '../common/enums/product-condition.enum';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { SearchProductsDto } from '../products/dto/search-products.dto';
import { Product } from '../products/entities/product.entity';
import { ProductSearchService } from '../products/product-search.service';
import { SettingsService } from '../settings/settings.service';
import { AiToolDeclaration } from './providers/ai-provider.interface';

// Read-only tools the assistant can call. Arguments come from the model, so
// each one is checked here before any query runs, and the user is always
// the signed-in caller (never an id the model supplies).

export class ToolInputError extends Error {}

type Args = Record<string, unknown>;
type ToolResult = Record<string, unknown>;

const CONDITIONS = Object.values(ProductCondition);
const ORDER_STATUSES = Object.values(OrderStatus);
const POLICY_TOPICS = ['returns', 'delivery', 'payment', 'offers', 'all'];
const MAX_RESULTS = 8;

export const ASSISTANT_TOOLS: AiToolDeclaration[] = [
  {
    name: 'search_products',
    description:
      'Search the Antiqo catalogue of vintage items that are on sale. Use plain keywords for the query (e.g. "brass lamp"). Prices are in Bangladeshi taka.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keywords, 1-100 characters.' },
        maxPrice: { type: 'number', description: 'Highest price in taka.' },
        minPrice: { type: 'number', description: 'Lowest price in taka.' },
        condition: { type: 'string', enum: CONDITIONS },
        categoryId: { type: 'integer' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_product',
    description:
      'Full details of one product: price, condition, stock, category, shop and the shop rating.',
    parameters: {
      type: 'object',
      properties: { productId: { type: 'integer' } },
      required: ['productId'],
    },
  },
  {
    name: 'compare_products',
    description: 'Details of 2 to 5 products side by side.',
    parameters: {
      type: 'object',
      properties: {
        productIds: {
          type: 'array',
          items: { type: 'integer' },
          minItems: 2,
          maxItems: 5,
        },
      },
      required: ['productIds'],
    },
  },
  {
    name: 'list_my_orders',
    description:
      "The signed-in user's own most recent orders, optionally filtered by status.",
    parameters: {
      type: 'object',
      properties: { status: { type: 'string', enum: ORDER_STATUSES } },
    },
  },
  {
    name: 'get_order_status',
    description:
      "Status, payment and items of one of the signed-in user's own orders.",
    parameters: {
      type: 'object',
      properties: { orderId: { type: 'integer' } },
      required: ['orderId'],
    },
  },
  {
    name: 'get_policies',
    description:
      'Antiqo store policies: returns, delivery fee, payment methods and offers.',
    parameters: {
      type: 'object',
      properties: { topic: { type: 'string', enum: POLICY_TOPICS } },
      required: ['topic'],
    },
  },
];

@Injectable()
export class AssistantTools {
  private readonly appUrl: string;

  constructor(
    private readonly catalogue: ProductSearchService,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItems: Repository<OrderItem>,
    private readonly settings: SettingsService,
    private readonly config: ConfigService,
  ) {
    this.appUrl = (
      config.get<string>('APP_URL') || 'http://localhost:3000'
    ).replace(/\/$/, '');
  }

  // Runs a tool. Bad input is returned to the model as an error result
  // (so it can correct itself) rather than thrown at the user.
  async run(user: AuthUser, name: string, args: Args): Promise<ToolResult> {
    try {
      switch (name) {
        case 'search_products':
          return await this.searchProducts(args);
        case 'get_product':
          return await this.getProduct(int(args.productId, 'productId'));
        case 'compare_products':
          return await this.compareProducts(args.productIds);
        case 'list_my_orders':
          return await this.listMyOrders(user, args);
        case 'get_order_status':
          return await this.getOrderStatus(user, int(args.orderId, 'orderId'));
        case 'get_policies':
          return await this.getPolicies(args);
        default:
          return { error: `There is no tool called ${name}.` };
      }
    } catch (error) {
      if (error instanceof ToolInputError) {
        return { error: error.message };
      }
      throw error;
    }
  }

  async searchProducts(args: Args): Promise<ToolResult> {
    const query = str(args.query, 'query', 100);
    const words = query
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 1)
      .slice(0, 6);
    const maxPrice = optNumber(args.maxPrice, 'maxPrice');
    const minPrice = optNumber(args.minPrice, 'minPrice');
    const condition = optEnum(args.condition, CONDITIONS, 'condition');
    const categoryId =
      args.categoryId === undefined
        ? undefined
        : int(args.categoryId, 'categoryId');

    // The same catalogue search as GET /products: stemmed full-text plus
    // typo-tolerant title matching, active items from open shops only.
    const filters: SearchProductsDto = {
      search: query,
      maxPrice,
      minPrice,
      condition: condition ? [condition] : undefined,
      categoryId,
      inStock: true,
      limit: MAX_RESULTS,
    };
    try {
      let result = await this.catalogue.search(filters, { match: 'all' });
      let matched = 'all keywords';
      if (result.items.length === 0 && words.length > 1) {
        result = await this.catalogue.search(filters, { match: 'any' });
        matched = 'some keywords';
      }
      return {
        matched,
        count: result.items.length,
        products: result.items.map((p) => this.productSummary(p)),
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        return { error: `There is no category with id ${categoryId}.` };
      }
      throw error;
    }
  }

  async getProduct(productId: number): Promise<ToolResult> {
    const [detail] = await this.details([productId]);
    return detail ?? { error: `No product with id ${productId} is on sale.` };
  }

  async compareProducts(raw: unknown): Promise<ToolResult> {
    if (!Array.isArray(raw) || raw.length < 2 || raw.length > 5) {
      throw new ToolInputError('productIds must list 2 to 5 product ids.');
    }
    const ids = [...new Set(raw.map((id) => int(id, 'productIds')))];
    const found = await this.details(ids);
    const missing = ids.filter((id) => !found.some((p) => p.id === id));
    return {
      products: found,
      ...(missing.length ? { notFound: missing } : {}),
    };
  }

  async listMyOrders(user: AuthUser, args: Args): Promise<ToolResult> {
    const status = optEnum(args.status, ORDER_STATUSES, 'status');
    const rows = await this.orders.find({
      where: { buyerId: user.userId, ...(status ? { status } : {}) },
      order: { createdAt: 'DESC' },
      take: 10,
    });
    const items = rows.length
      ? await this.orderItems.find({
          where: { orderId: In(rows.map((o) => o.id)) },
        })
      : [];
    return {
      count: rows.length,
      orders: rows.map((o) => ({
        id: o.id,
        status: o.status,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        total: o.total,
        placedAt: o.createdAt.toISOString(),
        items: items
          .filter((i) => i.orderId === o.id)
          .map((i) => `${i.quantity} x ${i.productTitle ?? 'item'}`),
        link: `${this.appUrl}/orders/${o.id}`,
      })),
    };
  }

  async getOrderStatus(user: AuthUser, orderId: number): Promise<ToolResult> {
    const order = await this.orders.findOne({ where: { id: orderId } });
    // Someone else's order looks exactly like a missing one.
    if (!order || order.buyerId !== user.userId) {
      return { error: `There is no order #${orderId} in your account.` };
    }
    const items = await this.orderItems.find({ where: { orderId } });
    return {
      id: order.id,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      itemsTotal: order.itemsTotal,
      deliveryFee: order.deliveryFee,
      total: order.total,
      placedAt: order.createdAt.toISOString(),
      payBy: order.paymentDueAt?.toISOString() ?? null,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
      cancelledAt: order.cancelledAt?.toISOString() ?? null,
      cancelledBy: order.cancelledBy,
      shipTo: order.shipping?.city ?? null,
      items: items.map((i) => ({
        title: i.productTitle,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
      link: `${this.appUrl}/orders/${order.id}`,
    };
  }

  async getPolicies(args: Args): Promise<ToolResult> {
    const topic = optEnum(args.topic, POLICY_TOPICS, 'topic') ?? 'all';
    const all: Record<string, unknown> = {
      returns: {
        windowDays: Number(this.config.get('RETURN_WINDOW_DAYS') ?? 7),
        rule: 'Delivered orders can be returned within the window. An admin inspects the item, then refunds it (online payments go back through SSLCommerz, cash refunds are handled manually).',
      },
      delivery: {
        fee: (await this.settings.getDeliveryFee()).toFixed(2),
        rule: 'One delivery fee per order. Each order comes from a single shop.',
      },
      payment: {
        methods: [
          'Cash on delivery',
          'Online through SSLCommerz (cards, bKash, Nagad and other mobile banking)',
        ],
        unpaidOnlineOrderExpiresAfterMinutes: Number(
          this.config.get('PAYMENT_EXPIRY_MINUTES') ?? 30,
        ),
      },
      offers: {
        rule: 'Buyers can offer a price below the list price. An accepted offer can be added to the cart for 48 hours.',
      },
    };
    return topic === 'all' ? all : { [topic]: all[topic] };
  }

  private async details(ids: number[]) {
    const found = await Promise.all(
      ids.map((id) =>
        this.catalogue.findVisible(id).catch((error: unknown) => {
          if (error instanceof NotFoundException) {
            return null;
          }
          throw error;
        }),
      ),
    );
    return found
      .filter((p): p is Product => p !== null)
      .map((p) => ({
        ...this.productSummary(p),
        stock: p.stock,
        description: p.description?.slice(0, 600) ?? null,
        era: p.era,
        year: p.year,
        materials: p.materials,
        dimensions: p.dimensions,
        authenticity: p.authenticity,
        shopRating: p.shop.ratingCount
          ? { average: p.shop.ratingAverage, reviews: p.shop.ratingCount }
          : null,
      }));
  }

  private productSummary(p: {
    id: number;
    title: string;
    price: string;
    condition: ProductCondition;
    stock: number;
    category: { name: string };
    shop: { name: string };
  }) {
    return {
      id: p.id,
      title: p.title,
      price: p.price,
      condition: p.condition,
      inStock: p.stock > 0,
      category: p.category?.name ?? null,
      shop: p.shop?.name ?? null,
      link: `${this.appUrl}/products/${p.id}`,
    };
  }
}

// ---- argument checks

function int(value: unknown, name: string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 2 ** 31) {
    throw new ToolInputError(`${name} must be a positive whole number.`);
  }
  return n;
}

function str(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new ToolInputError(`${name} must be text of 1-${max} characters.`);
  }
  return value.trim();
}

function optNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1e9) {
    throw new ToolInputError(`${name} must be a positive number.`);
  }
  return n;
}

function optEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  name: string,
): T | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ToolInputError(`${name} must be one of: ${allowed.join(', ')}.`);
  }
  return value as T;
}
