import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserStatus } from '../../common/enums/user-status.enum';
import { AuthUser } from '../../common/interfaces/authenticated-request.interface';
import { JwtPayload } from '../../common/interfaces/jwt-payload.interface';
import { UsersService } from '../../users/users.service';
import { coded } from '../../common/errors/error-codes';
import { setCurrentUser } from '../../common/logging/request-context';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET') as string,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.usersService.findOptionalById(payload.sub);
    if (!user || user.deletedAt) {
      throw new UnauthorizedException(
        coded('ACCOUNT_DELETED', 'This account no longer exists.'),
      );
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new UnauthorizedException(
        coded('ACCOUNT_SUSPENDED', 'This account is suspended.'),
      );
    }
    if (payload.tv !== user.tokenVersion) {
      throw new UnauthorizedException(
        coded(
          'SESSION_EXPIRED',
          'Your session has ended. Please log in again.',
        ),
      );
    }
    // From here on, this request's log lines name the user.
    setCurrentUser(user.id);
    return {
      userId: user.id,
      role: user.role,
      emailVerified: user.emailVerified,
    };
  }
}
