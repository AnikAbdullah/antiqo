import type { Request, Response } from 'express';
import type { Profile } from 'passport';
import { UserStatus } from '../../common/enums/user-status.enum';
import { hashToken } from '../../common/utils/token.util';
import type { MailService } from '../../mail/mail.service';
import type { User } from '../../users/entities/user.entity';
import type { UsersService } from '../../users/users.service';
import {
  asRepo,
  dataSourceWith,
  mockManager,
  mockRepo,
} from '../../../test/unit/mocks';
import { refusal } from '../../../test/unit/errors';
import type { AuthService } from '../auth.service';
import { CookieStateStore } from './cookie-state.store';
import { SocialAuthService } from './social-auth.service';
import { fromGitHub, fromGoogle, SocialProfile } from './social-profile';
import { SocialProvider } from './social-provider.enum';
import { socialSettingsFrom } from './social-settings';

describe('social profiles', () => {
  it('reads Google: one email and its verified flag', () => {
    const profile = {
      id: 'g-1',
      displayName: '  Rahim Uddin ',
      emails: [{ value: 'Rahim@Example.com', verified: true }],
    } as unknown as Profile;
    expect(fromGoogle(profile)).toEqual({
      provider: SocialProvider.GOOGLE,
      providerUserId: 'g-1',
      email: 'rahim@example.com',
      emailVerified: true,
      name: 'Rahim Uddin',
    });
    expect(
      fromGoogle({ id: 'g-2', emails: [{ value: 'x@y.z' }] } as Profile),
    ).toMatchObject({ emailVerified: false, name: 'x' });
  });

  it('reads GitHub: only the primary address, if GitHub verified it', () => {
    const profile = {
      id: 42,
      username: 'karim',
      emails: [
        { value: 'old@example.com', primary: false, verified: true },
        { value: 'karim@example.com', primary: true, verified: false },
      ],
    } as unknown as Profile;
    expect(fromGitHub(profile)).toEqual({
      provider: SocialProvider.GITHUB,
      providerUserId: '42',
      email: 'karim@example.com',
      emailVerified: false,
      name: 'karim',
    });
  });

  it('turns on only the providers with an id and a secret', () => {
    const settings = socialSettingsFrom(
      (key) =>
        ({
          GOOGLE_CLIENT_ID: 'id',
          GOOGLE_CLIENT_SECRET: 'secret',
          GITHUB_CLIENT_ID: 'only-id',
          API_URL: 'https://api.antiqo.test/',
        })[key],
    );
    expect(Object.keys(settings.providers)).toEqual(['google']);
    expect(settings.providers.google?.callbackURL).toBe(
      'https://api.antiqo.test/v1/auth/google/callback',
    );
    expect(settings.secureCookies).toBe(true);
    expect(settings.redirectUrl).toBeUndefined();
  });
});

describe('CookieStateStore', () => {
  function browser(cookie?: string) {
    const res = { cookie: jest.fn(), clearCookie: jest.fn() };
    const req = {
      headers: cookie ? { cookie } : {},
      res,
    } as unknown as Request & { res: typeof res & Response };
    return { req, res };
  }

  it('keeps the state in an httpOnly cookie and accepts it back once', () => {
    const store = new CookieStateStore('google', true);
    const start = browser();
    let state = '';
    store.store(start.req, (_err, value) => (state = value!));
    expect(state).toMatch(/^[0-9a-f]{48}$/);
    expect(start.res.cookie).toHaveBeenCalledWith(
      'antiqo_oauth_google',
      state,
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        secure: true,
        path: '/v1/auth',
      }),
    );

    const back = browser(`other=1; antiqo_oauth_google=${state}`);
    const done = jest.fn();
    store.verify(back.req, state, done);
    expect(done).toHaveBeenCalledWith(null, true);
    expect(back.res.clearCookie).toHaveBeenCalled();
  });

  it('refuses a missing, different or mangled state', () => {
    const store = new CookieStateStore('github', false);
    for (const [cookie, state] of [
      [undefined, 'abc'],
      ['antiqo_oauth_github=abc', 'abd'],
      ['antiqo_oauth_github=%E0%A4%A', 'abc'],
      ['antiqo_oauth_google=abc', 'abc'],
    ] as const) {
      const done = jest.fn();
      store.verify(browser(cookie).req, state, done);
      expect(done).toHaveBeenCalledWith(null, false, expect.anything());
    }
  });
});

describe('SocialAuthService', () => {
  const google = (over: Partial<SocialProfile> = {}): SocialProfile => ({
    provider: SocialProvider.GOOGLE,
    providerUserId: 'g-1',
    email: 'rahim@example.com',
    emailVerified: true,
    name: 'Rahim',
    ...over,
  });
  const account = (over: Partial<User> = {}) =>
    ({
      id: 7,
      name: 'Rahim',
      email: 'rahim@example.com',
      passwordHash: 'argon-hash',
      emailVerified: true,
      status: UserStatus.ACTIVE,
      deletedAt: null,
      ...over,
    }) as User;

  function setup() {
    const manager = Object.assign(mockManager(), {
      findOneByOrFail: jest.fn(),
    });
    const identities = mockRepo();
    const codes = mockRepo();
    const users = {
      findByEmail: jest.fn().mockResolvedValue(null),
      findOptionalById: jest.fn().mockResolvedValue(null),
      invalidateSessions: jest.fn().mockResolvedValue(undefined),
    };
    const auth = { startSession: jest.fn().mockResolvedValue({ ok: true }) };
    const mail = { sendWelcomeEmail: jest.fn().mockResolvedValue(undefined) };
    const service = new SocialAuthService(
      dataSourceWith(manager),
      asRepo(identities),
      asRepo(codes),
      users as unknown as UsersService,
      auth as unknown as AuthService,
      mail as unknown as MailService,
    );
    jest.spyOn(service['logger'], 'log').mockImplementation(() => undefined);
    return { service, manager, identities, codes, users, auth, mail };
  }

  it('signs a linked provider account straight in', async () => {
    const { service, identities, manager } = setup();
    identities.findOne.mockResolvedValue({ user: account() });
    await expect(service.signIn(google())).resolves.toMatchObject({ id: 7 });
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('refuses a linked account that is suspended or deleted', async () => {
    const { service, identities } = setup();
    identities.findOne.mockResolvedValue({
      user: account({ status: UserStatus.SUSPENDED }),
    });
    expect(await refusal(service.signIn(google()))).toBe(
      '403 ACCOUNT_SUSPENDED',
    );
    identities.findOne.mockResolvedValue({
      user: account({ deletedAt: new Date() }),
    });
    expect(await refusal(service.signIn(google()))).toBe('401 ACCOUNT_DELETED');
  });

  it('needs a verified email to make or join an account', async () => {
    const { service, users } = setup();
    expect(
      await refusal(service.signIn(google({ emailVerified: false }))),
    ).toBe('403 SOCIAL_EMAIL_UNVERIFIED');
    expect(await refusal(service.signIn(google({ email: null })))).toBe(
      '403 SOCIAL_EMAIL_UNVERIFIED',
    );
    expect(users.findByEmail).not.toHaveBeenCalled();
  });

  it('links a verified account with the same email and keeps its password', async () => {
    const { service, users, manager, mail } = setup();
    users.findByEmail.mockResolvedValue(account());
    await expect(service.signIn(google())).resolves.toMatchObject({ id: 7 });
    expect(manager.update).not.toHaveBeenCalled();
    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        provider: 'google',
        providerUserId: 'g-1',
      }),
    );
    expect(mail.sendWelcomeEmail).not.toHaveBeenCalled();
  });

  it('takes an unverified account over: password removed, sessions ended', async () => {
    const { service, users, manager } = setup();
    users.findByEmail.mockResolvedValue(account({ emailVerified: false }));
    manager.findOneByOrFail.mockResolvedValue(
      account({ passwordHash: null, emailVerified: true }),
    );
    await expect(service.signIn(google())).resolves.toMatchObject({
      passwordHash: null,
    });
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 7 },
      { emailVerified: true, passwordHash: null },
    );
    expect(users.invalidateSessions).toHaveBeenCalledWith(7, manager);
  });

  it('refuses a second account at the same provider for one email', async () => {
    const { service, users, identities } = setup();
    users.findByEmail.mockResolvedValue(account());
    identities.findOneBy.mockResolvedValue({ provider: 'google' });
    expect(await refusal(service.signIn(google()))).toBe(
      '409 PROVIDER_ALREADY_LINKED',
    );
  });

  it('makes a new verified buyer without a password, and welcomes them', async () => {
    const { service, manager, mail } = setup();
    manager.save.mockImplementation((value: object) =>
      Promise.resolve({ id: 9, ...value }),
    );
    await expect(service.signIn(google())).resolves.toMatchObject({
      id: 9,
      email: 'rahim@example.com',
      passwordHash: null,
      emailVerified: true,
    });
    expect(mail.sendWelcomeEmail).toHaveBeenCalledWith(
      'rahim@example.com',
      'Rahim',
    );
  });

  it('swaps a login code for tokens once, and only in time', async () => {
    const { service, codes, users, auth } = setup();
    const code = await service.issueLoginCode(7);
    const [[saved]] = codes.save.mock.calls as [
      [{ codeHash: string; expiresAt: Date }],
    ];
    expect(saved.codeHash).toBe(hashToken(code));
    expect(saved.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(
      2 * 60 * 1000,
    );

    codes.findOne.mockResolvedValue({ id: 1, userId: 7, ...saved });
    users.findOptionalById.mockResolvedValue(account());
    await expect(service.exchange(code)).resolves.toEqual({ ok: true });
    expect(auth.startSession).toHaveBeenCalledTimes(1);

    codes.update.mockResolvedValue({ affected: 0 }); // already claimed
    expect(await refusal(service.exchange(code))).toBe(
      '401 LOGIN_CODE_INVALID',
    );
    codes.findOne.mockResolvedValue({
      id: 1,
      userId: 7,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect(await refusal(service.exchange(code))).toBe(
      '401 LOGIN_CODE_INVALID',
    );
    codes.findOne.mockResolvedValue(null);
    expect(await refusal(service.exchange('f'.repeat(64)))).toBe(
      '401 LOGIN_CODE_INVALID',
    );
    expect(auth.startSession).toHaveBeenCalledTimes(1);
  });

  it('keeps at least one way to sign in when unlinking', async () => {
    const { service, manager } = setup();
    manager.findOne.mockResolvedValue(account({ passwordHash: null }));
    manager.find.mockResolvedValue([{ provider: 'google' }]);
    expect(await refusal(service.unlink(7, SocialProvider.GOOGLE))).toBe(
      '409 LAST_SIGN_IN_METHOD',
    );
    expect(await refusal(service.unlink(7, SocialProvider.GITHUB))).toBe(
      '404 PROVIDER_NOT_LINKED',
    );

    manager.find.mockResolvedValue([
      { provider: 'github' },
      { provider: 'google' },
    ]);
    await expect(service.unlink(7, SocialProvider.GOOGLE)).resolves.toEqual({
      unlinked: true,
      provider: 'google',
    });
    expect(manager.findOne).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );

    manager.find.mockResolvedValue([{ provider: 'google' }]);
    manager.findOne.mockResolvedValue(account());
    await expect(service.unlink(7, SocialProvider.GOOGLE)).resolves.toEqual({
      unlinked: true,
      provider: 'google',
    });
  });
});
