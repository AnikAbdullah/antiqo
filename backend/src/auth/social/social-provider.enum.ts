export enum SocialProvider {
  GOOGLE = 'google',
  GITHUB = 'github',
}

export const PROVIDER_NAMES: Record<SocialProvider, string> = {
  [SocialProvider.GOOGLE]: 'Google',
  [SocialProvider.GITHUB]: 'GitHub',
};
