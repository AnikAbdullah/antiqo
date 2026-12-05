import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { fromPaisa, toPaisa } from '../common/utils/money.util';
import { Offer } from '../offers/entities/offer.entity';
import { Product } from '../products/entities/product.entity';
import { isOnSale, ON_SALE_RELATIONS } from '../products/on-sale';
import { CartItem } from './entities/cart-item.entity';
import { AddCartItemDto } from './dto/add-cart-item.dto';
import { coded } from '../common/errors/error-codes';

@Injectable()
export class CartService {
  constructor(
    @InjectRepository(CartItem)
    private readonly cartItems: Repository<CartItem>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
  ) {}

  async add(buyerId: number, dto: AddCartItemDto) {
    const product = await this.products.findOne({
      where: { id: dto.productId },
      relations: ON_SALE_RELATIONS,
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    assertOnSale(product);
    await this.assertSingleShop(buyerId, product.shopId);

    const existing = await this.cartItems.findOne({
      where: { buyerId, productId: dto.productId },
      relations: { offer: true },
    });
    const quantity = (existing?.quantity ?? 0) + dto.quantity;
    this.assertQuantity(product, quantity, existing?.offer ?? null);

    if (existing) {
      existing.quantity = quantity;
      return this.cartItems.save(existing);
    }
    return this.cartItems.save(
      this.cartItems.create({ buyerId, productId: dto.productId, quantity }),
    );
  }

  async viewCart(buyerId: number) {
    const items = await this.cartItems.find({
      where: { buyerId },
      relations: { product: true, offer: true },
      order: { createdAt: 'ASC' },
    });
    let itemsPaisa = 0;
    const lines = items.map((item) => {
      const offerApplies = item.offer?.status === OfferStatus.ACCEPTED;
      const unitPaisa = toPaisa(
        offerApplies && item.offer ? item.offer.price : item.product.price,
      );
      const linePaisa = unitPaisa * item.quantity;
      itemsPaisa += linePaisa;
      return {
        ...item,
        unitPrice: fromPaisa(unitPaisa),
        lineTotal: fromPaisa(linePaisa),
      };
    });
    return { items: lines, itemsTotal: fromPaisa(itemsPaisa) };
  }

  async removeItem(buyerId: number, productId: number) {
    const item = await this.cartItems.findOne({
      where: { buyerId, productId },
    });
    if (!item) {
      throw new NotFoundException('This product is not in your cart.');
    }
    await this.cartItems.remove(item);
    return { removed: true };
  }

  async changeQuantity(buyerId: number, productId: number, quantity: number) {
    const item = await this.cartItems.findOne({
      where: { buyerId, productId },
      relations: { product: ON_SALE_RELATIONS, offer: true },
    });
    if (!item) {
      throw new NotFoundException('This product is not in your cart.');
    }
    assertOnSale(item.product);
    this.assertQuantity(item.product, quantity, item.offer);
    item.quantity = quantity;
    return this.cartItems.save(item);
  }

  private async assertSingleShop(buyerId: number, shopId: number) {
    const anyItem = await this.cartItems.findOne({
      where: { buyerId },
      relations: { product: true },
    });
    if (anyItem && anyItem.product.shopId !== shopId) {
      throw new BadRequestException(
        coded(
          'CART_SINGLE_SHOP',
          'Your cart can only hold items from one shop. Clear it first.',
        ),
      );
    }
  }

  private assertQuantity(
    product: Product,
    quantity: number,
    offer: Offer | null,
  ) {
    if (quantity > product.stock) {
      throw new BadRequestException(
        coded(
          'STOCK_INSUFFICIENT',
          `Only ${product.stock} of "${product.title}" in stock.`,
        ),
      );
    }
    if (offer && quantity > offer.quantity) {
      throw new BadRequestException(
        coded(
          'OFFER_QUANTITY_EXCEEDED',
          `Your offer covers at most ${offer.quantity} unit(s).`,
        ),
      );
    }
  }
}

function assertOnSale(product: Product) {
  if (!isOnSale(product, product.shop)) {
    throw new BadRequestException(
      coded('PRODUCT_UNAVAILABLE', 'This product is not available.'),
    );
  }
}
