import { Expose } from 'class-transformer';

export class DeliveryFeeResponse {
  /** Taka per order. */
  @Expose() deliveryFee: number;
}
