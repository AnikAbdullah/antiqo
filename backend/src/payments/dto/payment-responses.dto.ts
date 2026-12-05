import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import { RefundStatus } from '../../common/enums/refund-status.enum';
import { TransactionStatus } from '../../common/enums/transaction-status.enum';
import type { RefundMethod } from '../entities/refund.entity';

// A gateway session to send the buyer to (checkout and POST /orders/:id/pay).
export class PaymentSessionResponse {
  @Expose() paymentId: number;
  @Expose() tranId: string;
  /** Taka, two decimals. */
  @Expose() amount: string;
  @Expose() currency: string;
  /** Redirect the buyer here to pay. */
  @Expose() gatewayUrl: string | null;
  /** Unpaid orders are cancelled after this. */
  @Expose() payBy: Date | null;
}

// A payment attempt as the buyer sees it on their order.
export class OrderPaymentResponse {
  @Expose() id: number;
  @Expose() tranId: string;
  @Expose() amountPaisa: number;
  @Expose() currency: string;
  @Expose() status: TransactionStatus;
  @Expose() method: string | null;
  @Expose() gatewayUrl: string | null;
  @Expose() refundedPaisa: number;
  @Expose() paidAt: Date | null;
  @Expose() createdAt: Date;
}

export class OrderRefundResponse {
  @Expose() id: number;
  @Expose() amountPaisa: number;
  @ApiProperty({ enum: ['gateway', 'manual'] })
  @Expose()
  method: RefundMethod;
  @Expose() status: RefundStatus;
  @Expose() reason: string;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

// GET /admin/payments
export class PaymentResponse extends OrderPaymentResponse {
  @Expose() orderId: number;
  @Expose() provider: string;
  @Expose() valId: string | null;
  @Expose() bankTranId: string | null;
  @Expose() failureReason: string | null;
  @Expose() updatedAt: Date;
}

// GET /admin/refunds
export class RefundResponse extends OrderRefundResponse {
  @Expose() orderId: number;
  @Expose() paymentId: number | null;
  @Expose() returnId: number | null;
  @Expose() gatewayRefundId: string | null;
  @Expose() failureReason: string | null;
}

export class IpnReceivedResponse {
  @Expose() received: boolean;
}
