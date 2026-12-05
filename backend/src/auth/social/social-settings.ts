import { API_PREFIX } from '../../common/api-version';
import { SocialProvider } from './social-provider.enum';

export interface OAuthSettings {
  clientID: string;
  clientSecret: string;
  // Where the provider sends the browser back: <API_URL>/v1/auth/<provider>/callback
  callbackURL: string;
  // The provider's endpoints; left unset, each strategy uses the real ones.
  authorizationURL?: string;
  tokenURL?: string;
  userProfileURL?: string;
  userEmailURL?: string;
}

export interface SocialSettings {
  providers: Partial<Record<SocialProvider, OAuthSettings>>;
  // A frontend page that receives ?code=… (or ?error=…) after sign-in.
  // Without one the API shows a small page with the code.
  redirectUrl?: string;
  // Mark the state cookie Secure when the API is served over https.
  secureCookies: boolean;
}

export const SOCIAL_SETTINGS = Symbol('SOCIAL_SETTINGS');

const KEYS: Record<SocialProvider, [string, string]> = {
  [SocialProvider.GOOGLE]: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  [SocialProvider.GITHUB]: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
};

// A provider is on when both its client id and secret are set.
export function socialSettingsFrom(
  get: (key: string) => string | undefined,
): SocialSettings {
  const apiUrl = (
    get('API_URL') ?? `http://localhost:${get('PORT') ?? 3000}`
  ).replace(/\/+$/, '');
  const providers: SocialSettings['providers'] = {};
  for (const provider of Object.values(SocialProvider)) {
    const [idKey, secretKey] = KEYS[provider];
    const clientID = get(idKey);
    const clientSecret = get(secretKey);
    if (clientID && clientSecret) {
      providers[provider] = {
        clientID,
        clientSecret,
        callbackURL: `${apiUrl}${API_PREFIX}/auth/${provider}/callback`,
      };
    }
  }
  return {
    providers,
    redirectUrl: get('OAUTH_REDIRECT_URL') || undefined,
    secureCookies: apiUrl.startsWith('https://'),
  };
}
