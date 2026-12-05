import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, QueryFailedError, Repository } from 'typeorm';
import { coded } from '../../common/errors/error-codes';
import { UserStatus } from '../../common/enums/user-status.enum';
import { createToken, hashToken } from '../../common/utils/token.util';
import { MailService } from '../../mail/mail.service';
import { User } from '../../users/entities/user.entity';
import { UsersService } from '../../users/users.service';
import { AuthService } from '../auth.service';
import { LoginCode } from '../entities/login-code.entity';
import { UserIdentity } from '../entities/user-identity.entity';
import { SocialProfile } from './social-profile';
import { PROVIDER_NAMES, SocialProvider } from './social-provider.enum';

const LOGIN_CODE_TTL_MS = 2 * 60 * 1000;

@Injectable()
export class SocialAuthService {
  private readonly logger = new Logger('SocialAuth');

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(UserIdentity)
    private readonly identities: Repository<UserIdentity>,
    @InjectRepository(LoginCode)
    private readonly codes: Repository<LoginCode>,
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly mail: MailService,
  ) {}

  // The account a provider sign-in belongs to:
  // 1. the account already linked to this provider account;
  // 2. else the account with the same email, now linked. The provider must
  //    have verified the email. If our account never verified it, whoever
  //    set its password never proved they own the address, so the password
  //    is removed and its sessions end (a pre-registered account cannot be
  //    used to take over the real owner's sign-in);
  // 3. else a new buyer account, already verified, without a password.
  async signIn(profile: SocialProfile): Promise<User> {
    try {
      return await this.findOrCreate(profile);
    } catch (error) {
      // Two callbacks for the same new account at once: the loser finds
      // the winner's row.
      if (isUniqueViolation(error)) {
        return this.findOrCreate(profile);
      }
      throw error;
    }
  }

  private async findOrCreate(profile: SocialProfile): Promise<User> {
    const linked = await this.identities.findOne({
      where: {
        provider: profile.provider,
        providerUserId: profile.providerUserId,
      },
      relations: { user: true },
    });
    if (linked) {
      assertCanSignIn(linked.user);
      return linked.user;
    }

    const email = profile.email;
    if (!email || !profile.emailVerified) {
      throw new ForbiddenException(
        coded(
          'SOCIAL_EMAIL_UNVERIFIED',
          `Your ${PROVIDER_NAMES[profile.provider]} account has no verified email address. Verify one there, or sign up with email and password.`,
        ),
      );
    }

    const existing = await this.users.findByEmail(email);
    if (existing) {
      assertCanSignIn(existing);
      const other = await this.identities.findOneBy({
        userId: existing.id,
        provider: profile.provider,
      });
      if (other) {
        throw new ConflictException(
          coded(
            'PROVIDER_ALREADY_LINKED',
            `The Antiqo account for ${email} is already linked to a different ${PROVIDER_NAMES[profile.provider]} account. Sign in with that one.`,
          ),
        );
      }
    }

    const { user, created } = await this.dataSource.transaction(
      async (manager) => {
        let user: User;
        let created = false;
        if (existing) {
          user = existing;
          if (!existing.emailVerified) {
            await manager.update(
              User,
              { id: existing.id },
              { emailVerified: true, passwordHash: null },
            );
            await this.users.invalidateSessions(existing.id, manager);
            user = await manager.findOneByOrFail(User, { id: existing.id });
          }
        } else {
          user = await manager.save(
            manager.create(User, {
              name: profile.name,
              email,
              passwordHash: null,
              emailVerified: true,
            }),
          );
          created = true;
        }
        await manager.save(
          manager.create(UserIdentity, {
            userId: user.id,
            provider: profile.provider,
            providerUserId: profile.providerUserId,
            email,
          }),
        );
        return { user, created };
      },
    );

    this.logger.log(
      `${created ? 'New account' : 'Linked account'} ${user.id} with ${PROVIDER_NAMES[profile.provider]}.`,
    );
    if (created) {
      await this.mail.sendWelcomeEmail(user.email, user.name);
    }
    return user;
  }

  // A single-use code for this sign-in, valid for two minutes.
  async issueLoginCode(userId: number): Promise<string> {
    const code = createToken();
    await this.codes.save(
      this.codes.create({
        userId,
        codeHash: hashToken(code),
        expiresAt: new Date(Date.now() + LOGIN_CODE_TTL_MS),
        usedAt: null,
      }),
    );
    return code;
  }

  async exchange(code: string) {
    const invalid = () =>
      new UnauthorizedException(
        coded(
          'LOGIN_CODE_INVALID',
          'This sign-in code is wrong, already used or expired. Sign in again.',
        ),
      );
    const record = await this.codes.findOne({
      where: { codeHash: hashToken(code) },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw invalid();
    }
    const claimed = await this.codes.update(
      { id: record.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    if (!claimed.affected) {
      throw invalid();
    }
    const user = await this.users.findOptionalById(record.userId);
    if (!user) {
      throw invalid();
    }
    assertCanSignIn(user);
    return this.auth.startSession(user);
  }

  async linkedProviders(userId: number) {
    const linked = await this.identities.find({
      where: { userId },
      order: { provider: 'ASC' },
    });
    return linked.map((identity) => identity.provider);
  }

  // Keeps at least one way in: a password or another linked provider. The
  // user row is locked so two unlinks at once cannot remove both.
  async unlink(userId: number, provider: SocialProvider) {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, {
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        throw new NotFoundException('User not found.');
      }
      const providers = (
        await manager.find(UserIdentity, { where: { userId } })
      ).map((identity) => identity.provider);
      if (!providers.includes(provider)) {
        throw new NotFoundException(
          coded(
            'PROVIDER_NOT_LINKED',
            `${PROVIDER_NAMES[provider]} is not linked to your account.`,
          ),
        );
      }
      if (user.passwordHash === null && providers.length === 1) {
        throw new ConflictException(
          coded(
            'LAST_SIGN_IN_METHOD',
            `${PROVIDER_NAMES[provider]} is the only way into your account. Set a password ("forgot password") or link another provider first.`,
          ),
        );
      }
      await manager.delete(UserIdentity, { userId, provider });
      return { unlinked: true, provider };
    });
  }
}

function assertCanSignIn(user: User) {
  if (user.deletedAt) {
    throw new UnauthorizedException(
      coded('ACCOUNT_DELETED', 'This account no longer exists.'),
    );
  }
  if (user.status === UserStatus.SUSPENDED) {
    throw new ForbiddenException(
      coded('ACCOUNT_SUSPENDED', 'This account is suspended.'),
    );
  }
}

function isUniqueViolation(error: unknown) {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === '23505'
  );
}
