import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityTarget, LessThan } from 'typeorm';
import { EmailVerificationToken } from '../users/entities/email-verification-token.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { RefreshToken } from './entities/refresh-token.entity';

// Expired tokens are kept a day longer, so a late attempt still gets the
// usual "expired" answer rather than "not found".
const GRACE_MS = 24 * 60 * 60 * 1000;

// Deletes tokens that can no longer be used: password reset, email
// verification and refresh tokens. Runs nightly.
@Injectable()
export class TokenCleanupService {
  private readonly logger = new Logger(TokenCleanupService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, {
    name: 'purge-expired-tokens',
    waitForCompletion: true,
  })
  async purgeExpired() {
    const counts = {
      passwordReset: await this.purge(PasswordResetToken),
      emailVerification: await this.purge(EmailVerificationToken),
      refresh: await this.purge(RefreshToken),
    };
    const total =
      counts.passwordReset + counts.emailVerification + counts.refresh;
    if (total > 0) {
      this.logger.log(
        `Deleted ${total} expired token(s): ${counts.passwordReset} password reset, ${counts.emailVerification} email verification, ${counts.refresh} refresh.`,
      );
    }
    return counts;
  }

  private async purge(
    entity: EntityTarget<{ expiresAt: Date }>,
  ): Promise<number> {
    const result = await this.dataSource
      .getRepository(entity)
      .delete({ expiresAt: LessThan(new Date(Date.now() - GRACE_MS)) });
    return result.affected ?? 0;
  }
}
