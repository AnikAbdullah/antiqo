import {
  ExecutionContext,
  Inject,
  Injectable,
  ServiceUnavailableException,
  Type,
  CanActivate,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { coded } from '../../common/errors/error-codes';
import { PROVIDER_NAMES, SocialProvider } from './social-provider.enum';
import type { SocialProfile } from './social-profile';
import { SOCIAL_SETTINGS } from './social-settings';
import type { SocialSettings } from './social-settings';

export interface SocialRequest {
  user?: SocialProfile | null;
  // Why the provider step failed, for the result page.
  socialFailure?: string;
}

const guards = new Map<SocialProvider, Type<CanActivate>>();

// Runs the provider's Passport strategy: on the start route it redirects to
// the provider; on the callback it checks `state`, swaps the code and reads
// the profile. A provider without settings answers 503. A failed callback is
// not thrown as JSON: the person is in a browser, so the controller shows a
// page (or redirects to the frontend) instead.
export function SocialAuthGuard(provider: SocialProvider): Type<CanActivate> {
  const existing = guards.get(provider);
  if (existing) {
    return existing;
  }

  @Injectable()
  class ProviderGuard extends AuthGuard(provider) {
    constructor(
      @Inject(SOCIAL_SETTINGS) private readonly settings: SocialSettings,
    ) {
      super();
    }

    canActivate(context: ExecutionContext) {
      if (!this.settings.providers[provider]) {
        throw new ServiceUnavailableException(
          coded(
            'SOCIAL_LOGIN_DISABLED',
            `Sign-in with ${PROVIDER_NAMES[provider]} is not set up on this server.`,
          ),
        );
      }
      return super.canActivate(context);
    }

    handleRequest<TUser>(
      error: unknown,
      user: TUser | false,
      info: unknown,
      context: ExecutionContext,
    ): TUser {
      if (error || !user) {
        const request = context.switchToHttp().getRequest<SocialRequest>();
        request.socialFailure =
          (error as Error | undefined)?.message ??
          (info as { message?: string } | undefined)?.message ??
          'no profile returned';
        return null as TUser;
      }
      return user;
    }
  }

  guards.set(provider, ProviderGuard);
  return ProviderGuard;
}
