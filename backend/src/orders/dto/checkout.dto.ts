import { IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { PaymentMethod } from '../../common/enums/payment-method.enum';

export class CheckoutDto {
  @IsInt()
  @Min(1)
  addressId: number;

  // cod (default) or online (SSLCommerz).
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;
}
