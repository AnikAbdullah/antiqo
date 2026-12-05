import { Expose } from 'class-transformer';

export class AddressResponse {
  @Expose() id: number;
  @Expose() recipientName: string;
  @Expose() phone: string;
  @Expose() line1: string;
  @Expose() line2: string | null;
  @Expose() city: string;
  @Expose() postalCode: string;
  @Expose() isDefault: boolean;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}
