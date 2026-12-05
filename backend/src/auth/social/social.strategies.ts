import { PassportStrategy } from '@nestjs/passport';
import type { Profile as PassportProfile } from 'passport';
import { Strategy as GitHubOAuth } from 'passport-github2';
import { Strategy as GoogleOAuth } from 'passport-google-oauth20';
import type { StateStore } from 'passport-oauth2';
import { CookieStateStore } from './cookie-state.store';
import { fromGitHub, fromGoogle, SocialProfile } from './social-profile';
import { SocialProvider } from './social-provider.enum';
import { OAuthSettings } from './social-settings';

// The authorization code flow for each provider. Passport exchanges the
// code for an access token and reads the profile; validate() only maps it.
// Accounts are created or linked after the guard, in SocialAuthService.

export class GoogleStrategy extends PassportStrategy(
  GoogleOAuth,
  SocialProvider.GOOGLE,
) {
  constructor(settings: OAuthSettings, secureCookies: boolean) {
    super({
      ...settings,
      scope: ['openid', 'email', 'profile'],
      store: new CookieStateStore(
        SocialProvider.GOOGLE,
        secureCookies,
      ) as unknown as StateStore,
    });
  }

  validate(...args: [string, string, PassportProfile]): SocialProfile {
    return fromGoogle(args[2]);
  }
}

export class GitHubStrategy extends PassportStrategy(
  GitHubOAuth,
  SocialProvider.GITHUB,
) {
  constructor(settings: OAuthSettings, secureCookies: boolean) {
    super({
      ...settings,
      scope: ['read:user', 'user:email'],
      // Every address with its verified flag, not just the primary one.
      allRawEmails: true,
      store: new CookieStateStore(
        SocialProvider.GITHUB,
        secureCookies,
      ) as unknown as StateStore,
    });
  }

  validate(...args: [string, string, PassportProfile]): SocialProfile {
    return fromGitHub(args[2]);
  }
}
