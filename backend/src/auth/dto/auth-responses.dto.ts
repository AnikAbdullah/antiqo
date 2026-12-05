import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';
import { UserRole } from '../../common/enums/user-role.enum';
import { UserStatus } from '../../common/enums/user-status.enum';
import { SocialProvider } from '../social/social-provider.enum';

export class SessionUserResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() email: string;
  @Expose() role: UserRole;
  @Expose() emailVerified: boolean;
}

export class CurrentUserResponse extends SessionUserResponse {
  @Expose() status: UserStatus;
  /** False for accounts made with Google or GitHub until a password is set (via password reset). */
  @Expose() hasPassword: boolean;
  /** Social accounts linked for sign-in. */
  @ApiProperty({ enum: SocialProvider, isArray: true })
  @Expose()
  providers: SocialProvider[];
}

export class AuthTokensResponse {
  /** Short-lived JWT for the Authorization header. */
  @Expose() accessToken: string;
  /** Single-use token for POST /v1/auth/refresh. */
  @Expose() refreshToken: string;
  @Expose() tokenType: string;
  /** Access token lifetime, e.g. "15m". */
  @Expose() expiresIn: string;
  @Expose() @Type(() => SessionUserResponse) user: SessionUserResponse;
}

export class LoggedOutResponse {
  @Expose() loggedOut: boolean;
}

export class PasswordResetResponse {
  @Expose() reset: boolean;
}
