import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { SocialProvider } from '../social/social-provider.enum';

export class ExchangeLoginCodeDto {
  /** The `code` from the sign-in redirect or page; works once, for two minutes. */
  @IsString()
  @Length(64, 64)
  code: string;
}

export class SocialProvidersResponse {
  /** Whether "Sign in with Google" is set up on this server. */
  @Expose() google: boolean;
  /** Whether "Sign in with GitHub" is set up on this server. */
  @Expose() github: boolean;
}

export class UnlinkedProviderResponse {
  @Expose() unlinked: boolean;
  @ApiProperty({ enum: SocialProvider })
  @Expose()
  provider: SocialProvider;
}
