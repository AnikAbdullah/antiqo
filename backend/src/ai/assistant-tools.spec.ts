import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { UserRole } from '../common/enums/user-role.enum';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Review } from '../reviews/entities/review.entity';
import { SettingsService } from '../settings/settings.service';
import { AssistantTools } from './assistant-tools';

const buyer = { userId: 7, role: UserRole.BUYER, emailVerified: true };

function tools(order: Partial<Order> | null = null) {
  const orders = {
    findOne: () => Promise.resolve(order),
  } as unknown as Repository<Order>;
  const items = {
    find: () => Promise.resolve([]),
  } as unknown as Repository<OrderItem>;
  return new AssistantTools(
    {} as Repository<Product>,
    orders,
    items,
    {} as Repository<Review>,
    { getDeliveryFee: () => Promise.resolve(60) } as SettingsService,
    { get: () => undefined } as unknown as ConfigService,
  );
}

describe('AssistantTools', () => {
  it('answers about the caller’s own order', async () => {
    const result = await tools({
      id: 5,
      buyerId: 7,
      status: 'shipped',
      total: '1060.00',
      createdAt: new Date('2026-12-01'),
      paymentDueAt: null,
      deliveredAt: null,
      cancelledAt: null,
    } as unknown as Order).run(buyer, 'get_order_status', { orderId: 5 });
    expect(result).toMatchObject({ id: 5, status: 'shipped' });
  });

  it('treats another user’s order as missing', async () => {
    const result = await tools({ id: 5, buyerId: 99 }).run(
      buyer,
      'get_order_status',
      { orderId: 5 },
    );
    expect(result).toEqual({ error: 'There is no order #5 in your account.' });
  });

  it('returns bad arguments to the model as an error result', async () => {
    const t = tools();
    await expect(
      t.run(buyer, 'get_order_status', { orderId: 'drop table' }),
    ).resolves.toEqual({ error: 'orderId must be a positive whole number.' });
    const badCondition = await t.run(buyer, 'search_products', {
      query: 'lamp',
      condition: 'mint',
    });
    expect(String(badCondition.error)).toContain('condition must be one of');
    await expect(t.run(buyer, 'delete_everything', {})).resolves.toEqual({
      error: 'There is no tool called delete_everything.',
    });
  });

  it('reads policies from settings', async () => {
    const result = await tools().run(buyer, 'get_policies', {
      topic: 'delivery',
    });
    expect(result).toMatchObject({ delivery: { fee: '60.00' } });
  });
});
