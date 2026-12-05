import { randomBytes } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { DataSource, IsNull } from 'typeorm';
import { Address } from '../../addresses/entities/address.entity';
import { Category } from '../../categories/entities/category.entity';
import { Conversation } from '../../chat/entities/conversation.entity';
import { Message } from '../../chat/entities/message.entity';
import { ProductComment } from '../../comments/entities/product-comment.entity';
import { ApprovalStatus } from '../../common/enums/approval-status.enum';
import { ConversationType } from '../../common/enums/conversation-type.enum';
import { OfferStatus } from '../../common/enums/offer-status.enum';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { PaymentMethod } from '../../common/enums/payment-method.enum';
import { PaymentStatus } from '../../common/enums/payment-status.enum';
import { ProductCondition } from '../../common/enums/product-condition.enum';
import { ProductStatus } from '../../common/enums/product-status.enum';
import { ReportOutcome } from '../../common/enums/report-outcome.enum';
import { ReportStatus } from '../../common/enums/report-status.enum';
import { ReturnStatus } from '../../common/enums/return-status.enum';
import { SupportStatus } from '../../common/enums/support-status.enum';
import { TransactionStatus } from '../../common/enums/transaction-status.enum';
import { UserRole } from '../../common/enums/user-role.enum';
import { UserStatus } from '../../common/enums/user-status.enum';
import { fromPaisa, toPaisa } from '../../common/utils/money.util';
import { NotificationType } from '../../notifications/notification-types';
import { Notification } from '../../notifications/entities/notification.entity';
import { Offer } from '../../offers/entities/offer.entity';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { Order } from '../../orders/entities/order.entity';
import { splitEarnings } from '../../payments/commission';
import { Payment } from '../../payments/entities/payment.entity';
import { ProductImage } from '../../products/entities/product-image.entity';
import { Product } from '../../products/entities/product.entity';
import { ImageStorageService } from '../../products/image-storage.service';
import { createImageStore } from '../../products/create-image-store';
import { Report } from '../../reports/entities/report.entity';
import { Return } from '../../returns/entities/return.entity';
import { Review } from '../../reviews/entities/review.entity';
import { Shop } from '../../shops/entities/shop.entity';
import { User } from '../../users/entities/user.entity';
import { Wishlist } from '../../wishlists/entities/wishlist.entity';
import {
  CATEGORIES,
  LISTINGS,
  ORIGINAL_PRODUCT_PHOTOS,
  SELLERS,
  ShopKey,
} from './catalogue';

// What the minimal seed created (see ../seed.ts).
export interface BaseSeed {
  passwordHash: string;
  admin: User;
  seller: User;
  buyer: User;
  category: Category;
  shop: Shop;
  chair: Product;
  lamp: Product;
  address: Address;
  order: Order;
}

const DELIVERY_FEE = 60;
const COMMISSION_PERCENT = 10;
const PHOTO_DIR = join(process.cwd(), 'seed-assets', 'products');

const now = Date.now();
const ago = (days: number, hours = 0) =>
  new Date(now - (days * 24 + hours) * 60 * 60 * 1000);

// Fills the database so every screen has something to show: six shops and
// about fifty products with photos, orders in every status (one paid online
// and waiting for the seller), reviews, comment threads, chats, a support
// ticket, offers, a return, reports and a few notifications. Every account
// uses the password Password123.
export async function seedDemo(ds: DataSource, base: BaseSeed) {
  const users = ds.getRepository(User);
  const photos = new ImageStorageService(
    createImageStore((key) => process.env[key]),
  );

  // ------------------------------------------------------------ categories
  const categoryId = new Map<string, number>();
  for (const top of CATEGORIES) {
    const parent =
      top.slug === base.category.slug
        ? base.category
        : await ds.getRepository(Category).save({
            name: top.name,
            slug: top.slug,
          });
    categoryId.set(top.slug, parent.id);
    for (const child of top.children ?? []) {
      const saved = await ds.getRepository(Category).save({
        name: child.name,
        slug: child.slug,
        parentId: parent.id,
      });
      categoryId.set(child.slug, saved.id);
    }
  }
  const category = (slug: string) => {
    const id = categoryId.get(slug);
    if (!id) {
      throw new Error(`Unknown demo category ${slug}`);
    }
    return id;
  };

  // ------------------------------------------------------------ people
  const person = (
    name: string,
    email: string,
    role: UserRole,
    joinedDaysAgo: number,
    status = UserStatus.ACTIVE,
  ) =>
    users.save(
      users.create({
        name,
        email,
        passwordHash: base.passwordHash,
        role,
        status,
        emailVerified: true,
        createdAt: ago(joinedDaysAgo),
      }),
    );

  const support = await person(
    'Nadia Support',
    'support@antiqo.test',
    UserRole.ADMIN,
    200,
  );
  const shops = new Map<ShopKey, Shop>([['sophie', base.shop]]);
  const sellerOf = new Map<ShopKey, User>([['sophie', base.seller]]);
  await ds.getRepository(Shop).update(base.shop.id, {
    description:
      'Furniture with a story, restored in our Dhanmondi workshop. Chairs, tables and cabinets from 1860 to 1930.',
  });
  for (const [i, s] of SELLERS.entries()) {
    const user = await person(s.name, s.email, UserRole.SELLER, 160 - i * 12);
    const shop = await ds.getRepository(Shop).save({
      sellerId: user.id,
      name: s.shopName,
      description: s.description,
      approvalStatus: ApprovalStatus.APPROVED,
      createdAt: ago(155 - i * 12),
    });
    shops.set(s.shop, shop);
    sellerOf.set(s.shop, user);
  }

  const buyers = {
    ben: base.buyer,
    nusrat: await person(
      'Nusrat Jahan',
      'nusrat@antiqo.test',
      UserRole.BUYER,
      95,
    ),
    arif: await person('Arif Hossain', 'arif@antiqo.test', UserRole.BUYER, 80),
    sadia: await person('Sadia Islam', 'sadia@antiqo.test', UserRole.BUYER, 64),
    imran: await person('Imran Khan', 'imran@antiqo.test', UserRole.BUYER, 41),
    lena: await person('Lena Fischer', 'lena@antiqo.test', UserRole.BUYER, 22),
  };
  await person(
    'Tarek Mollah',
    'tarek@antiqo.test',
    UserRole.BUYER,
    30,
    UserStatus.SUSPENDED,
  );

  // A shop application waiting for review and one that was turned down.
  const kamal = await person(
    'Kamal Uddin',
    'kamal@antiqo.test',
    UserRole.BUYER,
    6,
  );
  await ds.getRepository(Shop).save({
    sellerId: kamal.id,
    name: 'Chattogram Curios',
    description:
      'Brass, ship fittings and colonial-era curios from the port city.',
    approvalStatus: ApprovalStatus.PENDING,
    createdAt: ago(2),
  });
  const rubel = await person(
    'Rubel Sarkar',
    'rubel@antiqo.test',
    UserRole.BUYER,
    18,
  );
  await ds.getRepository(Shop).save({
    sellerId: rubel.id,
    name: 'Replica Bazaar',
    approvalStatus: ApprovalStatus.REJECTED,
    rejectionReason:
      'The sample listings were modern reproductions described as antiques.',
    createdAt: ago(15),
  });

  // ------------------------------------------------------------ products
  const products = ds.getRepository(Product);
  const byPhoto = new Map<number, Product>();
  const addPhoto = async (product: Product, photo: number) => {
    const stored = await photos.store(
      readFileSync(join(PHOTO_DIR, `${photo}.jpg`)),
    );
    await ds.getRepository(ProductImage).save({
      productId: product.id,
      path: stored.path,
      thumbnailPath: stored.thumbnailPath,
      position: 0,
    });
    byPhoto.set(photo, product);
  };

  await products.update(base.chair.id, {
    categoryId: category('chairs-seating'),
    description:
      'Low mid-century lounge chair in solid teak with a woven cane seat. Re-oiled, and the cane was replaced in 2025.',
    era: 'Mid-century',
    year: 1958,
    materials: ['teak', 'cane'],
    dimensions: '95.5 × 48 × 52 cm',
  });
  await addPhoto(base.chair, ORIGINAL_PRODUCT_PHOTOS.chair);
  await products.update(base.lamp.id, {
    categoryId: category('lamps'),
    description:
      'Bronze lamp with a shell-shaped leaded-glass shade on an adjustable arm. Rewired for 220V.',
    era: 'Art Nouveau',
    year: 1899,
    materials: ['bronze', 'brass', 'leaded glass'],
    dimensions: '34.5 × 21.5 × 13.5 cm',
  });
  await addPhoto(base.lamp, ORIGINAL_PRODUCT_PHOTOS.lamp);

  for (const [i, listing] of LISTINGS.entries()) {
    const shop = shops.get(listing.shop);
    if (!shop) {
      throw new Error(`Unknown demo shop ${listing.shop}`);
    }
    const product = await products.save(
      products.create({
        shopId: shop.id,
        categoryId: category(listing.category),
        title: listing.title,
        price: listing.price.toFixed(2),
        stock: listing.stock,
        condition: listing.condition,
        description: listing.description,
        era: listing.era,
        year: listing.year,
        materials: listing.materials,
        dimensions: listing.dimensions,
        authenticity: listing.authenticity ?? null,
        createdAt: ago(120 - i * 2, i % 7),
      }),
    );
    await addPhoto(product, listing.photo);
  }
  const item = (photo: number) => {
    const product = byPhoto.get(photo);
    if (!product) {
      throw new Error(`No demo product with photo ${photo}`);
    }
    return product;
  };

  // A listing the seller deleted (shows under ?deleted=true in the admin
  // panel; its row stays for history).
  await products.save(
    products.create({
      shopId: base.shop.id,
      categoryId: category('chairs-seating'),
      title: 'Rattan Planter Stand',
      price: '3200.00',
      stock: 1,
      condition: ProductCondition.FAIR,
      status: ProductStatus.HIDDEN,
      deletedAt: ago(5),
      createdAt: ago(70),
    }),
  );

  // ------------------------------------------------------------ addresses
  const cities: Record<keyof typeof buyers, [string, string, string]> = {
    ben: ['House 12, Road 5', 'Dhaka', '1205'],
    nusrat: ['Flat 4B, 22 Lake Drive', 'Dhaka', '1212'],
    arif: ['17 CDA Avenue', 'Chattogram', '4000'],
    sadia: ['Zindabazar Road 9', 'Sylhet', '3100'],
    imran: ['Sector 7, Road 14, House 3', 'Dhaka', '1230'],
    lena: ['House 8, Road 2, Baridhara', 'Dhaka', '1212'],
  };
  const shippingOf = new Map<number, Order['shipping']>();
  for (const [key, buyer] of Object.entries(buyers)) {
    const [line1, city, postalCode] = cities[key as keyof typeof buyers];
    if (buyer.id === base.buyer.id) {
      shippingOf.set(buyer.id, base.order.shipping);
      continue;
    }
    const saved = await ds.getRepository(Address).save({
      userId: buyer.id,
      recipientName: buyer.name,
      phone: `0171${String(buyer.id).padStart(7, '0')}`,
      line1,
      city,
      postalCode,
      isDefault: true,
    });
    shippingOf.set(buyer.id, {
      recipientName: saved.recipientName,
      phone: saved.phone,
      line1: saved.line1,
      line2: null,
      city: saved.city,
      postalCode: saved.postalCode,
    });
  }

  // ------------------------------------------------------------ orders
  interface PlaceOrder {
    buyer: User;
    items: [number, number][]; // [photo, quantity]
    status: OrderStatus;
    online?: string; // card or wallet used, for orders paid online
    daysAgo: number;
    codCollected?: boolean;
    cancelledBy?: 'buyer' | 'seller';
  }
  const orders = ds.getRepository(Order);
  const place = async (o: PlaceOrder) => {
    const lines = o.items.map(([photo, quantity]) => ({
      product: item(photo),
      quantity,
    }));
    const shopId = lines[0].product.shopId;
    const itemsPaisa = lines.reduce(
      (sum, l) => sum + toPaisa(l.product.price) * l.quantity,
      0,
    );
    const itemsTotal = fromPaisa(itemsPaisa);
    const total = fromPaisa(itemsPaisa + DELIVERY_FEE * 100);
    const awaiting = o.status === OrderStatus.AWAITING_PAYMENT;
    const cancelled = o.status === OrderStatus.CANCELLED;
    let paymentStatus = o.online
      ? PaymentStatus.PAID
      : PaymentStatus.COD_PENDING;
    if (awaiting) {
      paymentStatus = PaymentStatus.UNPAID;
    } else if (o.codCollected) {
      paymentStatus = PaymentStatus.COD_COLLECTED;
    }
    const settled =
      paymentStatus === PaymentStatus.PAID ||
      paymentStatus === PaymentStatus.COD_COLLECTED;
    const placedAt = ago(o.daysAgo);
    const order = await orders.save(
      orders.create({
        buyerId: o.buyer.id,
        shopId,
        status: o.status,
        itemsTotal,
        deliveryFee: DELIVERY_FEE.toFixed(2),
        total,
        paymentMethod: o.online ? PaymentMethod.ONLINE : PaymentMethod.COD,
        paymentStatus,
        paymentDueAt: awaiting ? new Date(now + 25 * 60 * 1000) : null,
        ...(settled ? splitEarnings(itemsTotal, COMMISSION_PERCENT) : {}),
        shipping: shippingOf.get(o.buyer.id),
        deliveredAt:
          o.status === OrderStatus.DELIVERED
            ? ago(Math.max(o.daysAgo - 4, 0))
            : null,
        cancelledAt: cancelled ? ago(o.daysAgo, -3) : null,
        cancelledBy: o.cancelledBy ?? null,
        createdAt: placedAt,
      }),
    );
    for (const l of lines) {
      await ds.getRepository(OrderItem).save({
        orderId: order.id,
        productId: l.product.id,
        productTitle: l.product.title,
        quantity: l.quantity,
        unitPrice: l.product.price,
        createdAt: placedAt,
      });
      if (!cancelled) {
        await products.decrement({ id: l.product.id }, 'stock', l.quantity);
      }
    }
    if (o.online) {
      const paid = !awaiting;
      await ds.getRepository(Payment).save({
        orderId: order.id,
        provider: 'sslcommerz',
        tranId: `AQ-${order.id}-${randomBytes(5).toString('hex')}`,
        amountPaisa: toPaisa(total),
        currency: 'BDT',
        status: paid
          ? TransactionStatus.SUCCEEDED
          : TransactionStatus.INITIATED,
        valId: paid ? `demo-val-${order.id}` : null,
        bankTranId: paid ? `demo-bank-${order.id}` : null,
        method: paid ? o.online : null,
        paidAt: paid ? ago(o.daysAgo, -1) : null,
        createdAt: placedAt,
      });
    }
    return order;
  };

  // The original delivered order: cash collected, so commission is booked.
  base.order.createdAt = ago(48);
  await orders.update(base.order.id, {
    paymentStatus: PaymentStatus.COD_COLLECTED,
    ...splitEarnings(base.order.itemsTotal, COMMISSION_PERCENT),
    createdAt: base.order.createdAt,
    deliveredAt: ago(44),
  });

  const { ben, nusrat, arif, sadia, imran, lena } = buyers;
  const peacockOrder = await place({
    buyer: nusrat,
    items: [[93149, 1]],
    status: OrderStatus.DELIVERED,
    online: 'VISA-Dutch Bangla Bank',
    daysAgo: 40,
  });
  const teaOrder = await place({
    buyer: arif,
    items: [
      [519488, 1],
      [447759, 1],
    ],
    status: OrderStatus.DELIVERED,
    daysAgo: 35,
    codCollected: true,
  });
  const broochOrder = await place({
    buyer: sadia,
    items: [[141210, 1]],
    status: OrderStatus.DELIVERED,
    online: 'BKASH-BKash',
    daysAgo: 30,
  });
  const tableOrder = await place({
    buyer: imran,
    items: [[151966, 1]],
    status: OrderStatus.DELIVERED,
    daysAgo: 27,
    codCollected: true,
  });
  const coverletOrder = await place({
    buyer: lena,
    items: [[157032, 1]],
    status: OrderStatus.DELIVERED,
    online: 'MASTER-City Bank',
    daysAgo: 20,
  });
  const loomOrder = await place({
    buyer: arif,
    items: [[129333, 1]],
    status: OrderStatus.DELIVERED,
    daysAgo: 16,
    codCollected: true,
  });
  const gobletOrder = await place({
    buyer: ben,
    items: [[160005, 2]],
    status: OrderStatus.DELIVERED,
    daysAgo: 12,
  });
  const clockOrder = await place({
    buyer: nusrat,
    items: [[167839, 1]],
    status: OrderStatus.SHIPPED,
    online: 'NAGAD-Nagad',
    daysAgo: 6,
  });
  await place({
    buyer: arif,
    items: [[148708, 2]],
    status: OrderStatus.CONFIRMED,
    daysAgo: 4,
  });
  const paidOrder = await place({
    buyer: sadia,
    items: [[172833, 1]],
    status: OrderStatus.PENDING,
    online: 'VISA-Brac Bank',
    daysAgo: 1,
  });
  await place({
    buyer: imran,
    items: [[150985, 1]],
    status: OrderStatus.PENDING,
    daysAgo: 0,
  });
  const awaitingOrder = await place({
    buyer: lena,
    items: [[169593, 1]],
    status: OrderStatus.AWAITING_PAYMENT,
    online: 'pending',
    daysAgo: 0,
  });
  await place({
    buyer: ben,
    items: [[93173, 1]],
    status: OrderStatus.CANCELLED,
    daysAgo: 9,
    cancelledBy: 'buyer',
  });
  await place({
    buyer: nusrat,
    items: [[447764, 1]],
    status: OrderStatus.CANCELLED,
    daysAgo: 8,
    cancelledBy: 'seller',
  });

  // One goblet arrived chipped: the return is waiting for the seller.
  await ds.getRepository(Return).save({
    orderId: gobletOrder.id,
    status: ReturnStatus.REQUESTED,
    reason: 'One of the two goblets arrived with a chip on the rim.',
    createdAt: ago(10),
  });

  // ------------------------------------------------------------ reviews
  const reviews: [Order, User, number, string][] = [
    [
      base.order,
      ben,
      5,
      'The teak chair is even better in person. Sophie packed it like it was made of glass.',
    ],
    [
      peacockOrder,
      nusrat,
      5,
      'Stunning lamp, rewired properly and delivered by Ayesha herself. Worth every taka.',
    ],
    [
      teaOrder,
      arif,
      4,
      'Both pieces exactly as described. Took a week to reach Chattogram, but well packed.',
    ],
    [
      broochOrder,
      sadia,
      5,
      'The dragonfly wings glow in sunlight. Came in a lovely box with a care card.',
    ],
    [
      tableOrder,
      imran,
      3,
      'Beautiful table, but delivery was two days late and I had to chase it.',
    ],
    [
      coverletOrder,
      lena,
      5,
      'Clean, soft and the colours are amazing. Farhana answered all my questions.',
    ],
    [
      loomOrder,
      arif,
      4,
      'Heavier than I expected, which is a good sign. Hanging it in the hall.',
    ],
  ];
  for (const [order, buyer, rating, body] of reviews) {
    await ds.getRepository(Review).save({
      buyerId: buyer.id,
      shopId: order.shopId,
      orderId: order.id,
      rating,
      body,
      visible: true,
      createdAt: ago(Math.max(daysSince(order.createdAt) - 5, 0)),
    });
  }
  await ds.query(`
    UPDATE "shops" s
    SET "ratingAverage" = r."average", "ratingCount" = r."count"
    FROM (
      SELECT "shopId", ROUND(AVG("rating")::numeric, 1) AS "average", COUNT(*)::int AS "count"
      FROM "reviews" WHERE "visible" = true GROUP BY "shopId"
    ) r
    WHERE s."id" = r."shopId"
  `);

  // ------------------------------------------------------------ comments
  const comments = ds.getRepository(ProductComment);
  const thread = async (
    photo: number,
    question: [User, string, number],
    replies: [User, string, number][],
  ) => {
    const product = item(photo);
    const root = await comments.save({
      productId: product.id,
      authorId: question[0].id,
      body: question[1],
      createdAt: ago(question[2]),
    });
    for (const [author, body, daysAgo] of replies) {
      await comments.save({
        productId: product.id,
        authorId: author.id,
        parentId: root.id,
        body,
        createdAt: ago(daysAgo),
      });
    }
  };
  const seller = (key: ShopKey) => sellerOf.get(key) as User;
  await thread(
    93165,
    [arif, 'Is the wiring original? Will it work on 220V?', 14],
    [
      [
        seller('lumiere'),
        'Rewired in 2019 for 220V with a new switch and plug. The shade and base are original.',
        13,
      ],
      [sadia, 'Saw this one at the Dhaka antiques fair, it is gorgeous.', 11],
    ],
  );
  await thread(
    156855,
    [lena, 'Does it chime on the hour?', 9],
    [
      [
        seller('clockworks'),
        'Yes, a Westminster chime on the quarters, and it can be silenced at night. We deliver and set it up within Dhaka.',
        9,
      ],
    ],
  );
  await thread(
    161700,
    [imran, 'How heavy is it? Thinking of hanging it on a wall.', 7],
    [
      [
        seller('oldloom'),
        'About 2.5 kg. We can sew a hanging sleeve on the back for free.',
        6,
      ],
    ],
  );
  await thread(
    151001,
    [nusrat, 'Do you have a matching pair?', 5],
    [[base.seller, 'Only the one, sorry! It came from a single estate.', 5]],
  );
  await thread(
    520329,
    [ben, 'Any chips or restoration?', 3],
    [
      [
        seller('kintsugi'),
        'One tiny glaze fleck at the foot rim, visible in the photo. No restoration at all.',
        3,
      ],
      [ben, 'Perfect, thanks. Adding it to my wishlist.', 2],
    ],
  );
  await thread(141210, [lena, 'Is a gift box included?', 1], []);

  // ------------------------------------------------------------ chats
  const conversations = ds.getRepository(Conversation);
  const messages = ds.getRepository(Message);
  const chat = async (
    c: Partial<Conversation>,
    lines: [User, string, number, boolean][], // sender, body, hours ago, read
  ) => {
    const conversation = await conversations.save({
      ...c,
      lastMessageAt: ago(0, lines[lines.length - 1][2]),
      createdAt: ago(0, lines[0][2]),
    });
    for (const [sender, body, hoursAgo, read] of lines) {
      await messages.save({
        conversationId: conversation.id,
        senderId: sender.id,
        fromRequester: sender.id === c.requesterId,
        body,
        readAt: read ? ago(0, Math.max(hoursAgo - 1, 0)) : null,
        createdAt: ago(0, hoursAgo),
      });
    }
  };
  await chat(
    {
      type: ConversationType.SHOP,
      requesterId: nusrat.id,
      shopId: clockOrder.shopId,
      orderId: clockOrder.id,
    },
    [
      [nusrat, 'Hi! When will the mantel clock arrive?', 70, true],
      [
        seller('clockworks'),
        'Handed to the courier this morning. Tracking number SA-58213.',
        66,
        true,
      ],
      [nusrat, 'Thank you! Can’t wait.', 65, false],
    ],
  );
  await chat(
    {
      type: ConversationType.SHOP,
      requesterId: arif.id,
      shopId: shops.get('lumiere')?.id,
      productId: item(93160).id,
    },
    [
      [arif, 'Would you consider 40,000 for the basketweave lamp?', 30, true],
      [
        seller('lumiere'),
        'I can do 43,000 because of the two small cracks. Send it as an offer and I will accept.',
        28,
        true,
      ],
      [arif, 'Done, offer sent.', 27, false],
    ],
  );
  await chat(
    {
      type: ConversationType.SHOP,
      requesterId: sadia.id,
      shopId: shops.get('glassgilt')?.id,
      productId: item(150488).id,
    },
    [
      [sadia, 'Is the enamel on the comb intact?', 5, true],
      [
        seller('glassgilt'),
        'Yes, no losses at all. I can send more photos on WhatsApp if you like.',
        3,
        false,
      ],
    ],
  );
  await chat(
    {
      type: ConversationType.SUPPORT,
      requesterId: ben.id,
      orderId: gobletOrder.id,
      subject: `Chipped goblet on order #${gobletOrder.id}`,
      supportStatus: SupportStatus.PENDING,
      assignedAdminId: support.id,
    },
    [
      [
        ben,
        'One of my goblets arrived chipped. I have opened a return, is there anything else I should do?',
        200,
        true,
      ],
      [
        support,
        'Sorry about that, Ben. Your return is logged; keep the packaging and the seller will arrange a pickup.',
        190,
        false,
      ],
    ],
  );
  await chat(
    {
      type: ConversationType.SUPPORT,
      requesterId: lena.id,
      orderId: awaitingOrder.id,
      subject: 'Payment page timed out',
      supportStatus: SupportStatus.OPEN,
    },
    [
      [
        lena,
        `The card page timed out while paying for order #${awaitingOrder.id}. Will I be charged twice if I try again?`,
        1,
        false,
      ],
    ],
  );

  // ------------------------------------------------------------ offers
  const offers = ds.getRepository(Offer);
  await offers.save({
    buyerId: arif.id,
    productId: item(93160).id,
    quantity: 1,
    price: '43000.00',
    status: OfferStatus.PENDING,
    createdAt: ago(1),
  });
  await offers.save({
    buyerId: imran.id,
    productId: item(148803).id,
    quantity: 1,
    price: '72000.00',
    status: OfferStatus.ACCEPTED,
    expiresAt: new Date(now + 48 * 60 * 60 * 1000),
    createdAt: ago(2),
  });
  await offers.save({
    buyerId: ben.id,
    productId: item(300120).id,
    quantity: 1,
    price: '50000.00',
    status: OfferStatus.REJECTED,
    createdAt: ago(6),
  });

  // ------------------------------------------------------------ wishlists
  for (const [buyer, photo] of [
    [ben, 156855],
    [ben, 520329],
    [sadia, 170410],
    [nusrat, 167682],
    [lena, 92928],
  ] as [User, number][]) {
    await ds.getRepository(Wishlist).save({
      userId: buyer.id,
      productId: item(photo).id,
    });
  }

  // ------------------------------------------------------------ reports
  const reports = ds.getRepository(Report);
  await reports.save({
    reporterId: imran.id,
    productId: item(92928).id,
    reason:
      'Listed as 1929, but the photos look like a modern reproduction to me.',
    createdAt: ago(1),
  });
  await reports.save({
    reporterId: lena.id,
    productId: item(167682).id,
    reason: 'Price seems too low for real diamonds.',
    status: ReportStatus.RESOLVED,
    outcome: ReportOutcome.DISMISSED,
    resolutionNote: 'The seller supplied a gemologist report; nothing wrong.',
    resolvedById: base.admin.id,
    resolvedAt: ago(3),
    createdAt: ago(4),
  });
  const duplicate = item(148707);
  await reports.save({
    reporterId: nusrat.id,
    productId: duplicate.id,
    reason: 'Same candlestick is listed twice in this shop.',
    status: ReportStatus.RESOLVED,
    outcome: ReportOutcome.CONTENT_HIDDEN,
    resolutionNote: 'Duplicate of another listing.',
    resolvedById: support.id,
    resolvedAt: ago(2),
    createdAt: ago(3),
  });
  await products.update(duplicate.id, { status: ProductStatus.HIDDEN });

  // ------------------------------------------------------------ notifications
  const notify = (
    user: User,
    type: string,
    title: string,
    body: string,
    link: string | null,
    hoursAgo: number,
    read = false,
  ) =>
    ds.getRepository(Notification).save({
      userId: user.id,
      type,
      title,
      body,
      link,
      readAt: read ? ago(0, hoursAgo - 1) : null,
      createdAt: ago(0, hoursAgo),
    });
  await notify(
    nusrat,
    NotificationType.ORDER_STATUS,
    'Your order has shipped',
    `Order #${clockOrder.id} is on its way.`,
    `/orders/${clockOrder.id}`,
    66,
  );
  await notify(
    seller('kintsugi'),
    NotificationType.PAYMENT_CONFIRMED,
    'New paid order',
    `Order #${paidOrder.id} was paid online. Please confirm it.`,
    `/seller/orders/${paidOrder.id}`,
    20,
  );
  await notify(
    base.seller,
    NotificationType.ORDER_PLACED,
    'New order',
    'You have a new cash-on-delivery order for the Parisian Mahogany Side Chair.',
    '/seller/orders',
    2,
  );
  await notify(
    seller('glassgilt'),
    NotificationType.RETURN_REQUESTED,
    'Return requested',
    `Ben Buyer asked to return order #${gobletOrder.id}.`,
    `/seller/orders/${gobletOrder.id}`,
    240,
    true,
  );
  await notify(
    seller('lumiere'),
    NotificationType.OFFER_NEW,
    'New offer',
    'Arif Hossain offered 43,000 for the Basketweave Leaded-Glass Lamp.',
    '/seller/offers',
    24,
  );
  await notify(
    ben,
    NotificationType.SUPPORT_UPDATE,
    'Support replied',
    'Nadia from support answered your ticket about the chipped goblet.',
    null,
    190,
  );

  const listed = await products.count({ where: { deletedAt: IsNull() } });
  return [
    `  demo data: ${shops.size} shops, ${listed} products with photos, ${await orders.count()} orders`,
    '  more logins (all Password123): support@, rafiq@, ayesha@, tanvir@, maliha@, farhana@,',
    '    nusrat@, arif@, sadia@, imran@, lena@ (all @antiqo.test)',
    `  paid order waiting for the seller: #${paidOrder.id} (tanvir@antiqo.test)`,
  ];
}

function daysSince(date: Date) {
  return Math.floor((now - date.getTime()) / (24 * 60 * 60 * 1000));
}
