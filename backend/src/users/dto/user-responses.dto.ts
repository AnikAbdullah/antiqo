import { Expose } from 'class-transformer';
import { UserRole } from '../../common/enums/user-role.enum';
import { UserStatus } from '../../common/enums/user-status.enum';

export class UserResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() email: string;
  @Expose() role: UserRole;
  @Expose() status: UserStatus;
  @Expose() emailVerified: boolean;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class PasswordChangedResponse {
  @Expose() changed: boolean;
  @Expose() message: string;
}

export class EmailVerifiedResponse {
  @Expose() verified: boolean;
}

export class AccountDeletedResponse {
  @Expose() deleted: boolean;
  @Expose() shopClosed: boolean;
  @Expose() productsRemoved: number;
}
