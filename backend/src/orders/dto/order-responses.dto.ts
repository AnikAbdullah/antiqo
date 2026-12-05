import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';
import { ShopRefResponse } from '../../common/dto/common-responses.dto';
import { OrderStatus } from '../../common/enums/order-status.enum';
import { PaymentMethod } from '../../common/enums/payment-method.enum';
import { PaymentStatus } from '../../common/enums/payment-status.enum';
import {
  OrderPaymentResponse,
  OrderRefundResponse,
  PaymentSessionResponse,
} from '../../payments/dto/payment-responses.dto';
import type { CancelledBy } from '../entities/order.entity';

export class ShippingResponse {
  @Expose() recipientName: string;
  @Expose() phone: string;
  @Expose() line1: string;
  @Expose() line2: string | null;
  @Expose() city: string;
  @Expose() postalCode: string;
}

export class OrderItemResponse {
  @Expose() id: number;
  @Expose() productId: number;
  /** The title when the order was placed. */
  @Expose() productTitle: string | null;
  @Expose() quantity: number;
  @Expose() unitPrice: string;
  @Expose() offerId: number | null;
}

// What the buyer sees. Amounts are taka strings with two decimals.
export class OrderResponse {
  @Expose() id: number;
  @Expose() buyerId: number;
  @Expose() shopId: number;
  @Expose() status: OrderStatus;
  @Expose() itemsTotal: string;
  @Expose() deliveryFee: string;
  @Expose() total: string;
  @Expose() paymentMethod: PaymentMethod;
  @Expose() paymentStatus: PaymentStatus;
  /** Online orders only: cancelled if unpaid by then. */
  @Expose() paymentDueAt: Date | null;
  @Expose() @Type(() => ShippingResponse) shipping: ShippingResponse;
  @Expose() deliveredAt: Date | null;
  @Expose() cancelledAt: Date | null;
  @ApiProperty({ enum: ['buyer', 'seller', 'system'], nullable: true })
  @Expose()
  cancelledBy: CancelledBy | null;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

// GET /orders
export class OrderListItemResponse extends OrderResponse {
  @Expose() @Type(() => ShopRefResponse) shop: ShopRefResponse;
}

// POST /orders/checkout
export class PlacedOrderResponse extends OrderResponse {
  @Expose() @Type(() => OrderItemResponse) items: OrderItemResponse[];

  /** Online orders: the gateway session (null if the gateway was down). */
  @Expose()
  @Type(() => PaymentSessionResponse)
  payment?: PaymentSessionResponse | null;

  /** Online orders: why no session was opened; pay later with /pay. */
  @Expose() paymentError?: string;
}

// GET /orders/:id
export class OrderDetailResponse extends OrderListItemResponse {
  @Expose() @Type(() => OrderItemResponse) items: OrderItemResponse[];

  @Expose()
  @Type(() => OrderPaymentResponse)
  payments: OrderPaymentResponse[];

  @Expose()
  @Type(() => OrderRefundResponse)
  refunds: OrderRefundResponse[];
}

// PATCH /orders/:id/cancel: a paid order is refunded at once.
export class CancelledOrderResponse extends OrderResponse {
  @Expose()
  @Type(() => OrderRefundResponse)
  refund: OrderRefundResponse | null;
}

// What the seller (and admin) sees: with the platform's commission and the
// seller's share, set once the order is paid.
export class SellerOrderResponse extends OrderResponse {
  @Expose() commission: string | null;
  @Expose() sellerEarnings: string | null;
}

// GET /seller/orders/:id
export class SellerOrderDetailResponse extends SellerOrderResponse {
  @Expose() @Type(() => OrderItemResponse) items: OrderItemResponse[];
}

// PATCH /orders/:id/reject
export class RejectedOrderResponse extends SellerOrderResponse {
  @Expose()
  @Type(() => OrderRefundResponse)
  refund: OrderRefundResponse | null;
}

export class OrderBuyerResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() email: string;
}

// GET /admin/orders
export class AdminOrderResponse extends SellerOrderResponse {
  @Expose() @Type(() => OrderBuyerResponse) buyer: OrderBuyerResponse;
  @Expose() @Type(() => ShopRefResponse) shop: ShopRefResponse;
  @Expose() itemCount: number;
}
