import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MailModule } from '../mail/mail.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { LoginCode } from './entities/login-code.entity';
import { UserIdentity } from './entities/user-identity.entity';
import { SocialAuthController } from './social/social-auth.controller';
import { SocialAuthService } from './social/social-auth.service';
import { SocialProvider } from './social/social-provider.enum';
import { SOCIAL_SETTINGS, socialSettingsFrom } from './social/social-settings';
import type { SocialSettings } from './social/social-settings';
import { GitHubStrategy, GoogleStrategy } from './social/social.strategies';
import { JwtStrategy } from './strategies/jwt.strategy';
import { TokenCleanupService } from './token-cleanup.service';

// A strategy registers itself with Passport when it is built, so only the
// providers that have a client id and secret get one.
function strategyFor<T>(
  provider: SocialProvider,
  Strategy: new (...args: ConstructorParameters<typeof GoogleStrategy>) => T,
) {
  return {
    provide: Strategy,
    inject: [SOCIAL_SETTINGS],
    useFactory: (settings: SocialSettings) => {
      const oauth = settings.providers[provider];
      return oauth ? new Strategy(oauth, settings.secureCookies) : null;
    },
  };
}

@Module({
  imports: [
    UsersModule,
    PassportModule,
    MailModule,
    TypeOrmModule.forFeature([
      PasswordResetToken,
      RefreshToken,
      UserIdentity,
      LoginCode,
    ]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: (config.get<string>('JWT_EXPIRES_IN') ??
            '15m') as `${number}m`,
        },
      }),
    }),
  ],
  controllers: [AuthController, SocialAuthController],
  providers: [
    AuthService,
    JwtStrategy,
    TokenCleanupService,
    SocialAuthService,
    {
      provide: SOCIAL_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        socialSettingsFrom((key) => config.get<string>(key)),
    },
    strategyFor(SocialProvider.GOOGLE, GoogleStrategy),
    strategyFor(SocialProvider.GITHUB, GitHubStrategy),
  ],
})
export class AuthModule {}
