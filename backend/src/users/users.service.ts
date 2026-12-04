import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { createToken, hashToken } from '../common/utils/token.util';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { MailService } from '../mail/mail.service';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { User } from './entities/user.entity';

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

  findByEmail(email: string) {
    return this.users
      .createQueryBuilder('user')
      .where('LOWER(user.email) = :email', {
        email: email.trim().toLowerCase(),
      })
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
      throw new ConflictException('An account with this email already exists.');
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
    const currentOk = await argon2.verify(user.passwordHash, currentPassword);
    if (!currentOk) {
      throw new BadRequestException('Current password is wrong.');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'New password must be different from the current one.',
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
      throw new BadRequestException('Email is already verified.');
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
      throw new BadRequestException('Invalid verification token.');
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Verification token has expired.');
    }
    const claimed = await this.verificationTokens.update(
      { id: record.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    if (!claimed.affected) {
      throw new BadRequestException('Invalid verification token.');
    }
    await this.users.update({ id: record.userId }, { emailVerified: true });
    return { verified: true };
  }
}
