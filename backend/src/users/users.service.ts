import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { createToken } from '../common/utils/token.util';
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
    return this.users.save(user);
  }

  suspend(id: number) {
    return this.setStatus(id, UserStatus.SUSPENDED);
  }

  reactivate(id: number) {
    return this.setStatus(id, UserStatus.ACTIVE);
  }

  async updatePasswordHash(userId: number, passwordHash: string) {
    const user = await this.findById(userId);
    user.passwordHash = passwordHash;
    return this.users.save(user);
  }

  async requestEmailVerification(userId: number) {
    const user = await this.findById(userId);
    if (user.emailVerified) {
      throw new BadRequestException('Email is already verified.');
    }
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);
    const token = this.verificationTokens.create({
      userId: user.id,
      token: createToken(),
      expiresAt,
      usedAt: null,
    });
    const saved = await this.verificationTokens.save(token);
    await this.mail.sendVerificationEmail(user.email, saved.token);
    return { message: 'A verification link has been sent to your email.' };
  }

  async verifyEmail(rawToken: string) {
    const record = await this.verificationTokens.findOne({
      where: { token: rawToken },
    });
    if (!record || record.usedAt) {
      throw new BadRequestException('Invalid verification token.');
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Verification token has expired.');
    }
    const user = await this.findById(record.userId);
    user.emailVerified = true;
    await this.users.save(user);
    record.usedAt = new Date();
    await this.verificationTokens.save(record);
    return { verified: true };
  }
}
