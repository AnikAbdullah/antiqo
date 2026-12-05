import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { EntityManager, In, IsNull, Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { Address } from '../addresses/entities/address.entity';
import { AiRequest } from '../ai/entities/ai-request.entity';
import { AssistantConversation } from '../ai/entities/assistant-conversation.entity';
import { PasswordResetToken } from '../auth/entities/password-reset-token.entity';
import { LoginCode } from '../auth/entities/login-code.entity';
import { UserIdentity } from '../auth/entities/user-identity.entity';
import { CartItem } from '../cart/entities/cart-item.entity';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { createToken, hashToken } from '../common/utils/token.util';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { MailService } from '../mail/mail.service';
import { Notification } from '../notifications/entities/notification.entity';
import { Offer } from '../offers/entities/offer.entity';
import { openBusiness } from '../orders/open-business';
import { closeShop, unfinished } from '../shops/close-shop';
import { Shop } from '../shops/entities/shop.entity';
import { Wishlist } from '../wishlists/entities/wishlist.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { User } from './entities/user.entity';
import { coded } from '../common/errors/error-codes';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(EmailVerificationToken)
    private readonly verificationTokens: Repository<EmailVerificationToken>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
    private readonly mail: MailService,
  ) {}

  // Deleted accounts are never found by email, so they cannot sign in or
  // reset a password.
  findByEmail(email: string) {
    return this.users
      .createQueryBuilder('user')
      .where('LOWER(user.email) = :email', {
        email: email.trim().toLowerCase(),
      })
      .andWhere('user.deletedAt IS NULL')
      .getOne();
  }

  findOptionalById(id: number) {
    return this.users.findOne({ where: { id } });
  }

  async findById(id: number) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    return user;
  }

  getProfile(id: number) {
    return this.findById(id);
  }

  async updateProfile(id: number, changes: { name?: string }) {
    const user = await this.findById(id);
    if (changes.name !== undefined) {
      user.name = changes.name;
    }
    return this.users.save(user);
  }

  createUser(data: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
  }) {
    const user = this.users.create(data);
    return this.users.save(user);
  }

  async createAccount(data: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }) {
    const existing = await this.findByEmail(data.email);
    if (existing) {
      throw new ConflictException(
        coded('EMAIL_TAKEN', 'An account with this email already exists.'),
      );
    }
    const passwordHash = await argon2.hash(data.password);
    return this.createUser({
      name: data.name,
      email: data.email,
      passwordHash,
      role: data.role,
    });
  }

  async setStatus(id: number, status: UserStatus) {
    const user = await this.findById(id);
    if (user.deletedAt) {
      throw new ConflictException(
        coded('ACCOUNT_DELETED', 'This account has been deleted.'),
      );
    }
    user.status = status;
    const saved = await this.users.save(user);
    if (status === UserStatus.SUSPENDED) {
      await this.invalidateSessions(id);
    }
    return saved;
  }

  suspend(id: number) {
    return this.setStatus(id, UserStatus.SUSPENDED);
  }

  reactivate(id: number) {
    return this.setStatus(id, UserStatus.ACTIVE);
  }

  async updatePasswordHash(userId: number, passwordHash: string) {
    await this.findById(userId);
    await this.users.update({ id: userId }, { passwordHash });
    await this.invalidateSessions(userId);
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.findById(userId);
    const passwordHash = this.passwordOf(user);
    const currentOk = await argon2.verify(passwordHash, currentPassword);
    if (!currentOk) {
      throw new BadRequestException(
        coded('WRONG_PASSWORD', 'Current password is wrong.'),
      );
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        coded(
          'PASSWORD_UNCHANGED',
          'New password must be different from the current one.',
        ),
      );
    }
    await this.updatePasswordHash(userId, await argon2.hash(newPassword));
    return {
      changed: true,
      message: 'Password changed. Please log in again on all your devices.',
    };
  }

  // Ends every session: old access tokens fail the version check and all
  // refresh tokens stop working.
  // Pass a manager to make it part of the caller's transaction.
  async invalidateSessions(
    userId: number,
    manager: EntityManager = this.users.manager,
  ) {
    await manager.increment(User, { id: userId }, 'tokenVersion', 1);
    await manager.update(
      RefreshToken,
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  // Suspends a user inside the caller's transaction (used when resolving a
  // report), ending their sessions the same way as suspend().
  async suspendWithin(manager: EntityManager, userId: number) {
    await manager.update(
      User,
      { id: userId },
      { status: UserStatus.SUSPENDED },
    );
    await this.invalidateSessions(userId, manager);
  }

  async requestEmailVerification(userId: number) {
    const user = await this.findById(userId);
    if (user.emailVerified) {
      throw new BadRequestException(
        coded('EMAIL_ALREADY_VERIFIED', 'Email is already verified.'),
      );
    }
    const rawToken = createToken();
    await this.verificationTokens.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    await this.verificationTokens.save(
      this.verificationTokens.create({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
        usedAt: null,
      }),
    );
    await this.mail.sendVerificationEmail(user.email, rawToken);
    return { message: 'A verification link has been sent to your email.' };
  }

  async verifyEmail(rawToken: string) {
    const record = await this.verificationTokens.findOne({
      where: { tokenHash: hashToken(rawToken) },
    });
    if (!record || record.usedAt) {
      throw new BadRequestException(
        coded('VERIFICATION_TOKEN_INVALID', 'Invalid verification token.'),
      );
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(
        coded('VERIFICATION_TOKEN_EXPIRED', 'Verification token has expired.'),
      );
    }
    const claimed = await this.verificationTokens.update(
      { id: record.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    if (!claimed.affected) {
      throw new BadRequestException(
        coded('VERIFICATION_TOKEN_INVALID', 'Invalid verification token.'),
      );
    }
    await this.users.update({ id: record.userId }, { emailVerified: true });
    return { verified: true };
  }

  // The person deletes their own account. Refused while they have orders or
  // returns in progress (as a buyer or in their shop). Otherwise, in one
  // transaction: their shop closes and its products are deleted, personal
  // data (addresses, cart, wishlist, notifications, assistant chats, tokens)
  // is removed, open offers expire, and the user row is anonymised and
  // signed out everywhere. Orders, reviews, comments and messages stay, shown
  // as "Deleted user".
  async deleteAccount(userId: number, password: string) {
    const user = await this.findById(userId);
    if (user.role === UserRole.ADMIN) {
      throw new ForbiddenException(
        coded('ADMIN_NOT_DELETABLE', 'Admin accounts cannot be deleted.'),
      );
    }
    if (!(await argon2.verify(this.passwordOf(user), password))) {
      throw new BadRequestException(
        coded('WRONG_PASSWORD', 'Password is wrong.'),
      );
    }
    const unusableHash = await argon2.hash(randomBytes(32).toString('hex'));

    return this.users.manager.transaction(async (manager) => {
      const locked = await manager.getRepository(User).findOne({
        where: { id: userId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) {
        throw new NotFoundException('User not found.');
      }
      const asBuyer = await openBusiness(manager, { buyerId: userId });
      if (asBuyer.orders || asBuyer.returns) {
        throw new ConflictException(
          coded(
            'UNFINISHED_BUSINESS',
            `You still have ${unfinished(asBuyer)}. Wait until they are finished before deleting your account.`,
          ),
        );
      }
      const shop = await manager.getRepository(Shop).findOne({
        where: { sellerId: userId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      const closed = shop ? await closeShop(manager, shop) : null;

      await manager.delete(Address, { userId });
      await manager.delete(CartItem, { buyerId: userId });
      await manager.delete(Wishlist, { userId });
      await manager.delete(Notification, { userId });
      await manager.delete(AssistantConversation, { userId });
      await manager.delete(AiRequest, { userId });
      await manager.delete(PasswordResetToken, { userId });
      await manager.delete(EmailVerificationToken, { userId });
      // Unlinked, so signing in with the same Google or GitHub account
      // later makes a fresh account instead of reaching this deleted one.
      await manager.delete(UserIdentity, { userId });
      await manager.delete(LoginCode, { userId });
      await manager.update(
        Offer,
        {
          buyerId: userId,
          status: In([OfferStatus.PENDING, OfferStatus.ACCEPTED]),
        },
        { status: OfferStatus.EXPIRED },
      );
      await manager.update(
        User,
        { id: userId },
        {
          name: 'Deleted user',
          email: `deleted-${userId}@antiqo.invalid`,
          passwordHash: unusableHash,
          emailVerified: false,
          deletedAt: () => 'now()',
        },
      );
      await this.invalidateSessions(userId, manager);
      return {
        deleted: true,
        shopClosed: Boolean(shop),
        productsRemoved: closed?.productsRemoved ?? 0,
      };
    });
  }

  // Changing the password or deleting the account asks for the current
  // password; an account made through Google or GitHub sets one first
  // (through the password reset email).
  private passwordOf(user: User): string {
    if (user.passwordHash === null) {
      throw new BadRequestException(
        coded(
          'PASSWORD_NOT_SET',
          'Your account signs in with Google or GitHub and has no password yet. Use "forgot password" to set one.',
        ),
      );
    }
    return user.passwordHash;
  }
}
