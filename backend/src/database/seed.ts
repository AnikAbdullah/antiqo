// Demo data. The default "demo" profile adds six shops, about fifty products
// with photos and a realistic history of orders, reviews and chats on top of
// the three demo logins. SEED_PROFILE=minimal seeds only the three logins,
// one shop, two products and one delivered order (used by the test scripts).
import 'reflect-metadata';
import 'dotenv/config';
import * as argon2 from 'argon2';
import { Address } from '../addresses/entities/address.entity';
import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { OrderStatus } from '../common/enums/order-status.enum';
import { ProductCondition } from '../common/enums/product-condition.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { Category } from '../categories/entities/category.entity';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Shop } from '../shops/entities/shop.entity';
import { seedDemo } from './demo/seed-demo';
import { User } from '../users/entities/user.entity';
import dataSource from './data-source';

async function seed() {
  await dataSource.initialize();
  await dataSource.runMigrations();

  const users = dataSource.getRepository(User);
  const already = await users.findOne({
    where: { email: 'admin@antiqo.test' },
  });
  if (already) {
    console.log('Demo data already present, nothing to do.');
    await dataSource.destroy();
    return;
  }

  const password = await argon2.hash('Password123');
  const demo = process.env.SEED_PROFILE !== 'minimal';
  const admin = await users.save(
    users.create({
      name: 'Antiqo Admin',
      email: 'admin@antiqo.test',
      passwordHash: password,
      role: UserRole.ADMIN,
      emailVerified: true,
    }),
  );
  const seller = await users.save(
    users.create({
      name: 'Sophie Seller',
      email: 'seller@antiqo.test',
      passwordHash: password,
      role: UserRole.SELLER,
      emailVerified: true,
    }),
  );
  const buyer = await users.save(
    users.create({
      name: 'Ben Buyer',
      email: 'buyer@antiqo.test',
      passwordHash: password,
      role: UserRole.BUYER,
      emailVerified: true,
    }),
  );

  const category = await dataSource
    .getRepository(Category)
    .save({ name: 'Vintage Furniture', slug: 'vintage-furniture' });

  const shop = await dataSource.getRepository(Shop).save({
    sellerId: seller.id,
    name: 'Sophie Vintage',
    approvalStatus: ApprovalStatus.APPROVED,
  });

  const products = dataSource.getRepository(Product);
  const chair = await products.save(
    products.create({
      shopId: shop.id,
      categoryId: category.id,
      title: 'Teak Lounge Chair',
      price: '4500.00',
      stock: 5,
      condition: ProductCondition.USED,
    }),
  );
  const lamp = await products.save(
    products.create({
      shopId: shop.id,
      categoryId: category.id,
      title: 'Brass Floor Lamp',
      price: '2200.00',
      stock: 3,
      condition: ProductCondition.LIKE_NEW,
    }),
  );

  const address = await dataSource.getRepository(Address).save({
    userId: buyer.id,
    recipientName: 'Ben Buyer',
    phone: '01712345678',
    line1: 'House 12, Road 5',
    line2: 'Dhanmondi',
    city: 'Dhaka',
    postalCode: '1205',
    isDefault: true,
  });

  const order = await dataSource.getRepository(Order).save({
    buyerId: buyer.id,
    shopId: shop.id,
    status: OrderStatus.DELIVERED,
    itemsTotal: '4500.00',
    deliveryFee: '60.00',
    total: '4560.00',
    deliveredAt: new Date(),
    shipping: {
      recipientName: address.recipientName,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2,
      city: address.city,
      postalCode: address.postalCode,
    },
  });
  await dataSource.getRepository(OrderItem).save({
    orderId: order.id,
    productId: chair.id,
    productTitle: chair.title,
    quantity: 1,
    unitPrice: '4500.00',
  });

  const extra = demo
    ? await seedDemo(dataSource, {
        passwordHash: password,
        admin,
        seller,
        buyer,
        category,
        shop,
        chair,
        lamp,
        address,
        order,
      })
    : [];

  console.log(`Seed complete (${demo ? 'demo' : 'minimal'} profile).`);
  console.log('  admin  -> admin@antiqo.test  / Password123');
  console.log('  seller -> seller@antiqo.test / Password123');
  console.log('  buyer  -> buyer@antiqo.test  / Password123');
  console.log(
    `  shop #${shop.id} "${shop.name}" (owner ${seller.id}), products ${chair.id} & ${lamp.id}`,
  );
  console.log(`  delivered order #${order.id} for buyer ${buyer.id}`);
  console.log(`  admin id ${admin.id}`);
  for (const line of extra) {
    console.log(line);
  }

  await dataSource.destroy();
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
