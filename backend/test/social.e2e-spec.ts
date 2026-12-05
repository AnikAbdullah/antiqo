import request from 'supertest';
import type { SocialSettings } from '../src/auth/social/social-settings';
import { call, fails, ok, PASSWORD, signUp } from './support/api';
import { FakeOAuth, GitHubAccount, GoogleAccount } from './support/fake-oauth';
import { startApp, TestApp } from './support/test-app';

interface Me {
  id: number;
  email: string;
  emailVerified: boolean;
  hasPassword: boolean;
  providers: string[];
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

type Provider = 'google' | 'github';

let accounts = 0;
const googleAccount = (email: string, verified = true): GoogleAccount => ({
  sub: `g-${++accounts}`,
  name: 'Google Person',
  email,
  email_verified: verified,
});
const githubAccount = (
  email: string,
  { verified = true, primary = true } = {},
): GitHubAccount => ({
  id: 9000 + ++accounts,
  login: `gh-${accounts}`,
  name: null,
  emails: [
    { email: `other.${accounts}@e2e.test`, primary: !primary, verified: true },
    { email, primary, verified },
  ],
});

// Sign-in with Google and GitHub, the whole browser round trip against a
// fake provider (test/support/fake-oauth.ts): start -> provider -> callback
// -> one-time code -> tokens.
describe('Social sign-in (e2e)', () => {
  let t: TestApp;
  let fake: FakeOAuth;
  let settings: SocialSettings;

  beforeAll(async () => {
    fake = await FakeOAuth.start();
    settings = fake.settings();
    t = await startApp({ social: settings });
  });

  afterAll(async () => {
    await t.close();
    await fake.close();
  });

  afterEach(() => {
    settings.redirectUrl = undefined;
  });

  // The browser opens the start route; it is sent to the provider with a
  // state that is also set as a cookie.
  async function start(provider: Provider) {
    const res = await request(t.http).get(`/v1/auth/${provider}`).expect(302);
    const location = new URL(res.headers.location);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`antiqo_oauth_${provider}=`));
    return {
      location,
      setCookie: cookie ?? '',
      cookie: cookie?.split(';')[0] ?? '',
      state: location.searchParams.get('state') ?? '',
    };
  }

  // The provider sends the browser back with its code and our state.
  function callback(
    provider: Provider,
    query: Record<string, string>,
    cookie?: string,
  ) {
    const req = request(t.http)
      .get(`/v1/auth/${provider}/callback`)
      .query(query);
    return cookie ? req.set('Cookie', cookie) : req;
  }

  // The whole round trip; returns the one-time code from the result page.
  async function signInWith(
    grant: Parameters<FakeOAuth['approve']>[0],
  ): Promise<string> {
    const begun = await start(grant.provider);
    const code = fake.approve(grant);
    const res = await callback(
      grant.provider,
      { code, state: begun.state },
      begun.cookie,
    ).expect(200);
    const found = /"code": "([0-9a-f]{64})"/.exec(res.text);
    if (!found) {
      throw new Error(`No code on the result page: ${res.text.slice(0, 300)}`);
    }
    return found[1];
  }

  const exchange = (code: string) =>
    ok<Tokens>(call(t, 'post', '/auth/oauth/exchange', { body: { code } }));
  const me = (token: string) => ok<Me>(call(t, 'get', '/auth/me', { token }));

  it('says which providers are set up', async () => {
    await expect(ok(call(t, 'get', '/auth/providers'))).resolves.toEqual({
      google: true,
      github: true,
    });
  });

  it('sends the browser to the provider with a state cookie', async () => {
    const begun = await start('google');
    expect(begun.location.pathname).toBe('/google/authorize');
    expect(begun.location.searchParams.get('client_id')).toBe('google-client');
    expect(begun.location.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3000/v1/auth/google/callback',
    );
    expect(begun.location.searchParams.get('scope')).toBe(
      'openid email profile',
    );
    expect(begun.state).toMatch(/^[0-9a-f]{48}$/);
    expect(begun.setCookie).toMatch(/HttpOnly/i);
    expect(begun.setCookie).toMatch(/SameSite=Lax/i);
    expect(begun.setCookie).toMatch(/Path=\/v1\/auth/);
  });

  it('signs a new person up with Google; the code works once', async () => {
    const email = 'new.google@e2e.test';
    const account = googleAccount(email);
    const code = await signInWith({ provider: 'google', account });
    const tokens = await exchange(code);
    const created = await me(tokens.accessToken);
    expect(created).toMatchObject({
      email,
      emailVerified: true,
      hasPassword: false,
      providers: ['google'],
    });
    expect(t.mail.to(email, 'welcome')).toHaveLength(1);

    await fails(
      call(t, 'post', '/auth/oauth/exchange', { body: { code } }),
      401,
      'LOGIN_CODE_INVALID',
    );
    // No password to log in with.
    await fails(
      call(t, 'post', '/auth/login', { body: { email, password: PASSWORD } }),
      401,
      'INVALID_CREDENTIALS',
    );

    // Signing in again finds the same account, and welcomes nobody.
    const again = await exchange(
      await signInWith({ provider: 'google', account }),
    );
    await expect(me(again.accessToken)).resolves.toMatchObject({
      id: created.id,
    });
    expect(t.mail.to(email, 'welcome')).toHaveLength(1);

    // A second Google account with the same email is not quietly added.
    const begun = await start('google');
    const res = await callback(
      'google',
      {
        code: fake.approve({
          provider: 'google',
          account: { ...account, sub: 'g-someone-else' },
        }),
        state: begun.state,
      },
      begun.cookie,
    ).expect(409);
    expect(res.text).toContain('already linked to a different Google account');
  });

  it('refuses a callback this browser did not start', async () => {
    const begun = await start('google');
    const code = fake.approve({
      provider: 'google',
      account: googleAccount('csrf@e2e.test'),
    });
    // No cookie: someone else's link.
    const res = await callback('google', { code, state: begun.state }).expect(
      401,
    );
    expect(res.text).toContain('Sign-in failed');
    // A cookie for another state.
    const other = await start('google');
    await callback('google', { code, state: begun.state }, other.cookie).expect(
      401,
    );
    // The person cancelled at the provider.
    const cancelled = await start('google');
    await callback(
      'google',
      { error: 'access_denied', state: cancelled.state },
      cancelled.cookie,
    ).expect(401);
    expect(t.mail.to('csrf@e2e.test')).toHaveLength(0);
  });

  it('hands the code to the frontend page when one is set', async () => {
    settings.redirectUrl = 'http://localhost:5173/auth/done';
    const begun = await start('github');
    const code = fake.approve({
      provider: 'github',
      account: githubAccount('redirect@e2e.test'),
    });
    const res = await callback(
      'github',
      { code, state: begun.state },
      begun.cookie,
    ).expect(303);
    const target = new URL(res.headers.location);
    expect(target.origin + target.pathname).toBe(
      'http://localhost:5173/auth/done',
    );
    expect(target.searchParams.get('provider')).toBe('github');
    const tokens = await exchange(target.searchParams.get('code')!);
    await expect(me(tokens.accessToken)).resolves.toMatchObject({
      email: 'redirect@e2e.test',
      providers: ['github'],
    });

    // A failure goes to the same page as ?error=CODE.
    const unverified = await start('github');
    const refused = await callback(
      'github',
      {
        code: fake.approve({
          provider: 'github',
          account: githubAccount('nope@e2e.test', { verified: false }),
        }),
        state: unverified.state,
      },
      unverified.cookie,
    ).expect(303);
    expect(new URL(refused.headers.location).searchParams.get('error')).toBe(
      'SOCIAL_EMAIL_UNVERIFIED',
    );
  });

  it('links GitHub to an existing verified account and keeps its password', async () => {
    const person = await signUp(t, 'linker');
    const tokens = await exchange(
      await signInWith({
        provider: 'github',
        account: githubAccount(person.email),
      }),
    );
    await expect(me(tokens.accessToken)).resolves.toMatchObject({
      id: person.id,
      hasPassword: true,
      providers: ['github'],
    });
    await ok(
      call(t, 'post', '/auth/login', {
        body: { email: person.email, password: PASSWORD },
      }),
    );
    // The old session still works: nothing was taken over.
    await ok(call(t, 'get', '/auth/me', { token: person.token }));
  });

  it('takes over an unverified sign-up with the same email', async () => {
    const squatter = await signUp(t, 'squatter', { verified: false });
    const tokens = await exchange(
      await signInWith({
        provider: 'google',
        account: googleAccount(squatter.email),
      }),
    );
    await expect(me(tokens.accessToken)).resolves.toMatchObject({
      id: squatter.id,
      emailVerified: true,
      hasPassword: false,
    });
    await fails(call(t, 'get', '/auth/me', { token: squatter.token }), 401);
    await fails(
      call(t, 'post', '/auth/login', {
        body: { email: squatter.email, password: PASSWORD },
      }),
      401,
      'INVALID_CREDENTIALS',
    );
  });

  it('keeps one way in when unlinking, and a reset password counts', async () => {
    const email = 'unlink@e2e.test';
    const tokens = await exchange(
      await signInWith({ provider: 'google', account: googleAccount(email) }),
    );
    const token = tokens.accessToken;
    await fails(
      call(t, 'delete', '/auth/providers/google', { token }),
      409,
      'LAST_SIGN_IN_METHOD',
    );
    await fails(
      call(t, 'delete', '/auth/providers/github', { token }),
      404,
      'PROVIDER_NOT_LINKED',
    );
    await fails(
      call(t, 'patch', '/users/me/password', {
        token,
        body: { currentPassword: 'x', newPassword: 'Password456!' },
      }),
      400,
      'PASSWORD_NOT_SET',
    );

    await ok(
      call(t, 'post', '/auth/password-reset/request', { body: { email } }),
    );
    await ok(
      call(t, 'post', '/auth/password-reset/confirm', {
        body: {
          token: t.mail.tokenFor(email, 'password-reset'),
          newPassword: PASSWORD,
        },
      }),
    );
    const session = await ok<Tokens>(
      call(t, 'post', '/auth/login', { body: { email, password: PASSWORD } }),
    );
    await expect(
      ok(
        call(t, 'delete', '/auth/providers/google', {
          token: session.accessToken,
        }),
      ),
    ).resolves.toEqual({ unlinked: true, provider: 'google' });
    await expect(me(session.accessToken)).resolves.toMatchObject({
      hasPassword: true,
      providers: [],
    });
  });

  it('starts afresh after the account is deleted', async () => {
    const person = await signUp(t, 'leaver');
    const account = githubAccount(person.email);
    await exchange(await signInWith({ provider: 'github', account }));
    await ok(
      call(t, 'delete', '/users/me', {
        token: person.token,
        body: { password: PASSWORD },
      }),
    );
    const tokens = await exchange(
      await signInWith({ provider: 'github', account }),
    );
    const fresh = await me(tokens.accessToken);
    expect(fresh.id).not.toBe(person.id);
    expect(fresh).toMatchObject({ email: person.email, hasPassword: false });
  });

  it('answers 503 for a provider that is not set up', async () => {
    const github = settings.providers.github;
    delete settings.providers.github;
    try {
      await fails(call(t, 'get', '/auth/github'), 503, 'SOCIAL_LOGIN_DISABLED');
      await expect(ok(call(t, 'get', '/auth/providers'))).resolves.toEqual({
        google: true,
        github: false,
      });
    } finally {
      settings.providers.github = github;
    }
  });
});
