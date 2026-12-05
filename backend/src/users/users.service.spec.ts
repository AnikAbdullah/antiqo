import * as argon2 from 'argon2';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { MailService } from '../mail/mail.service';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { User } from './entities/user.entity';
import { asRepo, mockManager, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { UsersService } from './users.service';

async function setup(change: object = {}) {
  const users = mockRepo();
  const manager = mockManager();
  Object.assign(users, { manager });
  const service = new UsersService(
    asRepo(users),
    asRepo(mockRepo()),
    asRepo(mockRepo()),
    {} as MailService,
  );
  users.findOne.mockResolvedValue({
    id: 7,
    role: UserRole.BUYER,
    status: UserStatus.ACTIVE,
    tokenVersion: 3,
    deletedAt: null,
    passwordHash: await argon2.hash('Password123!'),
    ...change,
  });
  return { service, users, manager };
}

describe('UsersService', () => {
  it('needs the current password, and a different new one', async () => {
    const { service } = await setup();
    await expect(
      refusal(service.changePassword(7, 'wrong', 'Password456!')),
    ).resolves.toBe('400 WRONG_PASSWORD');
    await expect(
      refusal(service.changePassword(7, 'Password123!', 'Password123!')),
    ).resolves.toBe('400 PASSWORD_UNCHANGED');
  });

  it('ends every session when the password changes', async () => {
    const { service, users, manager } = await setup();
    await service.changePassword(7, 'Password123!', 'Password456!');
    expect(users.update).toHaveBeenCalledWith(
      { id: 7 },
      { passwordHash: expect.any(String) as string },
    );
    expect(manager.increment).toHaveBeenCalledWith(
      User,
      { id: 7 },
      'tokenVersion',
      1,
    );
    expect(manager.update).toHaveBeenCalledWith(
      RefreshToken,
      expect.objectContaining({ userId: 7 }),
      { revokedAt: expect.any(Date) as Date },
    );
  });

  it('never deletes an admin account', async () => {
    const { service } = await setup({ role: UserRole.ADMIN });
    await expect(
      refusal(service.deleteAccount(7, 'Password123!')),
    ).resolves.toBe('403 ADMIN_NOT_DELETABLE');
  });

  it('asks for the password before deleting an account', async () => {
    const { service } = await setup();
    await expect(refusal(service.deleteAccount(7, 'wrong'))).resolves.toBe(
      '400 WRONG_PASSWORD',
    );
  });

  it('sends a Google or GitHub account without a password to password reset', async () => {
    const { service } = await setup({ passwordHash: null });
    await expect(
      refusal(service.changePassword(7, 'anything', 'Password456!')),
    ).resolves.toBe('400 PASSWORD_NOT_SET');
    await expect(refusal(service.deleteAccount(7, 'anything'))).resolves.toBe(
      '400 PASSWORD_NOT_SET',
    );
  });
});
