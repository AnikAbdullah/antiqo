import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { UserStatus } from '../common/enums/user-status.enum';
import { MailService } from '../mail/mail.service';
import { UsersService } from '../users/users.service';
import { asRepo, config, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { AuthService } from './auth.service';

const DAY = 24 * 60 * 60 * 1000;

async function setup(status = UserStatus.ACTIVE) {
  const users = {
    findByEmail: jest.fn().mockResolvedValue({
      id: 7,
      email: 'ben@example.com',
      status,
      passwordHash: await argon2.hash('Password123!'),
    }),
    findOptionalById: jest
      .fn()
      .mockResolvedValue({ id: 7, status, deletedAt: null }),
  };
  const refreshTokens = mockRepo();
  const service = new AuthService(
    users as unknown as UsersService,
    { sign: () => 'access' } as unknown as JwtService,
    config() as unknown as ConfigService,
    asRepo(mockRepo()),
    asRepo(refreshTokens),
    {} as MailService,
  );
  return { service, users, refreshTokens };
}

const stored = (change: object = {}) => ({
  id: 1,
  userId: 7,
  familyId: 'family',
  revokedAt: null,
  expiresAt: new Date(Date.now() + DAY),
  ...change,
});

describe('AuthService', () => {
  it('gives the same answer for an unknown email and a wrong password', async () => {
    const { service, users } = await setup();
    await expect(
      refusal(service.login({ email: 'ben@example.com', password: 'nope' })),
    ).resolves.toBe('401 INVALID_CREDENTIALS');
    users.findByEmail.mockResolvedValue(null);
    await expect(
      refusal(service.login({ email: 'who@example.com', password: 'nope' })),
    ).resolves.toBe('401 INVALID_CREDENTIALS');
    // An account made with Google or GitHub has no password to match.
    users.findByEmail.mockResolvedValue({
      id: 8,
      email: 'social@example.com',
      status: UserStatus.ACTIVE,
      passwordHash: null,
    });
    await expect(
      refusal(service.login({ email: 'social@example.com', password: '' })),
    ).resolves.toBe('401 INVALID_CREDENTIALS');
  });

  it('only says an account is suspended to someone who knows its password', async () => {
    const { service } = await setup(UserStatus.SUSPENDED);
    await expect(
      refusal(service.login({ email: 'ben@example.com', password: 'nope' })),
    ).resolves.toBe('401 INVALID_CREDENTIALS');
    await expect(
      refusal(
        service.login({ email: 'ben@example.com', password: 'Password123!' }),
      ),
    ).resolves.toBe('403 ACCOUNT_SUSPENDED');
  });

  it('refuses a second account on the same email', async () => {
    const { service } = await setup();
    await expect(
      refusal(
        service.register({
          name: 'Ben',
          email: 'ben@example.com',
          password: 'Password123!',
        }),
      ),
    ).resolves.toBe('409 EMAIL_TAKEN');
  });

  it('swaps a refresh token once and revokes the family when it comes back', async () => {
    const { service, refreshTokens } = await setup();
    refreshTokens.findOne.mockResolvedValue(stored());
    await expect(refusal(service.refresh('raw'))).resolves.toBe('allowed');

    refreshTokens.findOne.mockResolvedValue(stored({ revokedAt: new Date() }));
    await expect(refusal(service.refresh('raw'))).resolves.toBe(
      '401 REFRESH_TOKEN_REUSED',
    );
    expect(refreshTokens.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ familyId: 'family' }),
      { revokedAt: expect.any(Date) as Date },
    );
  });

  it('treats losing the race for a refresh token as reuse', async () => {
    const { service, refreshTokens } = await setup();
    refreshTokens.findOne.mockResolvedValue(stored());
    refreshTokens.update.mockResolvedValueOnce({ affected: 0 });
    await expect(refusal(service.refresh('raw'))).resolves.toBe(
      '401 REFRESH_TOKEN_REUSED',
    );
  });

  it('refuses an expired session, and a suspended user', async () => {
    const expired = await setup();
    expired.refreshTokens.findOne.mockResolvedValue(
      stored({ expiresAt: new Date(Date.now() - 1) }),
    );
    await expect(refusal(expired.service.refresh('raw'))).resolves.toBe(
      '401 SESSION_EXPIRED',
    );

    const suspended = await setup(UserStatus.SUSPENDED);
    suspended.refreshTokens.findOne.mockResolvedValue(stored());
    await expect(refusal(suspended.service.refresh('raw'))).resolves.toBe(
      '401 ACCOUNT_DELETED',
    );
  });
});
