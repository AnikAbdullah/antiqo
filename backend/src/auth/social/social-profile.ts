import type { Profile as PassportProfile } from 'passport';
import { SocialProvider } from './social-provider.enum';

// What Antiqo needs from a provider account, the same for every provider.
export interface SocialProfile {
  provider: SocialProvider;
  providerUserId: string;
  email: string | null;
  // Only a verified email may create or join an account.
  emailVerified: boolean;
  name: string;
}

const NAME_MAX = 80;

type ProviderEmail = { value: string; verified?: unknown; primary?: unknown };

function cleanName(name: string | undefined, email: string | null) {
  const value = (name ?? '').trim() || (email ? email.split('@')[0] : '');
  return (value || 'Antiqo user').slice(0, NAME_MAX);
}

// Google's userinfo: one email with `email_verified`.
export function fromGoogle(profile: PassportProfile): SocialProfile {
  const email: ProviderEmail | null = profile.emails?.[0] ?? null;
  return {
    provider: SocialProvider.GOOGLE,
    providerUserId: profile.id,
    email: email ? email.value.trim().toLowerCase() : null,
    emailVerified: email?.verified === true || email?.verified === 'true',
    name: cleanName(profile.displayName, email?.value ?? null),
  };
}

// GitHub (with allRawEmails): every address with `primary` and `verified`.
// The primary one counts, and only when GitHub has verified it.
export function fromGitHub(profile: PassportProfile): SocialProfile {
  const emails = (profile.emails ?? []) as ProviderEmail[];
  const primary = emails.find((e) => e.primary === true) ?? null;
  const login = (profile as PassportProfile & { username?: string }).username;
  return {
    provider: SocialProvider.GITHUB,
    providerUserId: String(profile.id),
    email: primary ? primary.value.trim().toLowerCase() : null,
    emailVerified: primary?.verified === true,
    name: cleanName(profile.displayName || login, primary?.value ?? null),
  };
}
