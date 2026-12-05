import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { UserStatus } from '../common/enums/user-status.enum';
import { JwtPayload } from '../common/interfaces/jwt-payload.interface';
import { createToken, hashToken } from '../common/utils/token.util';
import { MailService } from '../mail/mail.service';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RequestPasswordResetDto } from './dto/request-password-reset.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { coded } from '../common/errors/error-codes';

const DAY_MS = 1000 * 60 * 60 * 24;
const RESET_TOKEN_TTL_MS = 1000 * 60 * 60;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    @InjectRepository(PasswordResetToken)
    private readonly resetTokens: Repository<PasswordResetToken>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
    private readonly mail: MailService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException(
        coded('EMAIL_TAKEN', 'An account with this email already exists.'),
      );
    }

    const passwordHash = await argon2.hash(dto.password);
    const user = await this.usersService.createUser({
      name: dto.name,
      email: dto.email,
      passwordHash,
    });

    await this.mail.sendWelcomeEmail(user.email, user.name);
    return this.startSession(user);
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) {
      throw new UnauthorizedException(
        coded('INVALID_CREDENTIALS', 'Email or password is wrong.'),
      );
    }

    // An account made through Google or GitHub has no password yet.
    const passwordOk =
      user.passwordHash !== null &&
      (await argon2.verify(user.passwordHash, dto.password));
    if (!passwordOk) {
      throw new UnauthorizedException(
        coded('INVALID_CREDENTIALS', 'Email or password is wrong.'),
      );
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException(
        coded('ACCOUNT_SUSPENDED', 'This account is suspended.'),
      );
    }

    return this.startSession(user);
  }

  // Swaps a refresh token for a new pair. Each refresh token works once;
  // presenting a used one means it leaked, so the whole family is revoked.
  async refresh(rawToken: string) {
    const record = await this.refreshTokens.findOne({
      where: { tokenHash: hashToken(rawToken) },
    });
    if (!record) {
      throw new UnauthorizedException(
        coded('REFRESH_TOKEN_INVALID', 'Invalid refresh token.'),
      );
    }
    if (record.revokedAt) {
      await this.revokeFamily(record.familyId);
      throw new UnauthorizedException(
        coded(
          'REFRESH_TOKEN_REUSED',
          'This refresh token was already used. Please log in again.',
        ),
      );
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException(
        coded(
          'SESSION_EXPIRED',
          'Your session has expired. Please log in again.',
        ),
      );
    }

    const claimed = await this.refreshTokens.update(
      { id: record.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    if (!claimed.affected) {
      await this.revokeFamily(record.familyId);
      throw new UnauthorizedException(
        coded(
          'REFRESH_TOKEN_REUSED',
          'This refresh token was already used. Please log in again.',
        ),
      );
    }

    const user = await this.usersService.findOptionalById(record.userId);
    if (!user || user.deletedAt || user.status === UserStatus.SUSPENDED) {
      await this.revokeFamily(record.familyId);
      throw new UnauthorizedException(
        coded('ACCOUNT_DELETED', 'This account cannot sign in.'),
      );
    }
    return this.startSession(user, record.familyId);
  }

  async logout(rawToken: string) {
    const record = await this.refreshTokens.findOne({
      where: { tokenHash: hashToken(rawToken) },
    });
    if (record) {
      await this.revokeFamily(record.familyId);
    }
    return { loggedOut: true };
  }

  async logoutEverywhere(userId: number) {
    await this.usersService.invalidateSessions(userId);
    return { loggedOut: true };
  }

  async requestPasswordReset(dto: RequestPasswordResetDto) {
    const message = 'If that email exists, a reset link has been sent.';
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) {
      return { message };
    }

    const rawToken = createToken();
    await this.resetTokens.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    await this.resetTokens.save(
      this.resetTokens.create({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        usedAt: null,
      }),
    );
    await this.mail.sendPasswordResetEmail(user.email, rawToken);
    return { message };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const record = await this.resetTokens.findOne({
      where: { tokenHash: hashToken(dto.token) },
    });
    if (!record || record.usedAt) {
      throw new BadRequestException(
        coded('RESET_TOKEN_INVALID', 'Invalid reset token.'),
      );
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(
        coded('RESET_TOKEN_EXPIRED', 'Reset token has expired.'),
      );
    }
    const claimed = await this.resetTokens.update(
      { id: record.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    if (!claimed.affected) {
      throw new BadRequestException(
        coded('RESET_TOKEN_INVALID', 'Invalid reset token.'),
      );
    }

    const passwordHash = await argon2.hash(dto.newPassword);
    await this.usersService.updatePasswordHash(record.userId, passwordHash);
    return { reset: true };
  }

  private async revokeFamily(familyId: string) {
    await this.refreshTokens.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  // A new login: a refresh token family and an access token. Also used
  // once a Google or GitHub sign-in code is exchanged.
  async startSession(user: User, familyId: string = randomUUID()) {
    const ttlDays = Number(this.config.get('REFRESH_TOKEN_TTL_DAYS') ?? 7);
    const refreshToken = createToken();
    await this.refreshTokens.save(
      this.refreshTokens.create({
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + ttlDays * DAY_MS),
        revokedAt: null,
      }),
    );

    const payload: JwtPayload = {
      sub: user.id,
      role: user.role,
      tv: user.tokenVersion,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.get<string>('JWT_EXPIRES_IN') ?? '15m',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        emailVerified: user.emailVerified,
      },
    };
  }
}
