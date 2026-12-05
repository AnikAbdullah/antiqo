import { Expose } from 'class-transformer';

// Small pieces shared by many responses.

export class UserRefResponse {
  @Expose() id: number;
  @Expose() name: string;
}

export class ShopRefResponse {
  @Expose() id: number;
  @Expose() name: string;
}

export class ProductRefResponse {
  @Expose() id: number;
  @Expose() title: string;
}

export class MessageResponse {
  @Expose() message: string;
}

export class DeletedResponse {
  @Expose() deleted: boolean;
}

export class RemovedResponse {
  @Expose() removed: boolean;
}

export class UpdatedCountResponse {
  /** How many rows changed. */
  @Expose() updated: number;
}
