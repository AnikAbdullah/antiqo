import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthThrottle } from '../common/decorators/auth-throttle.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { RequestPasswordResetDto } from './dto/request-password-reset.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { SocialAuthService } from './social/social-auth.service';
import { ApiData } from '../common/serialization/api-response.decorators';
import {
  AuthTokensResponse,
  CurrentUserResponse,
  LoggedOutResponse,
  PasswordResetResponse,
} from './dto/auth-responses.dto';
import { MessageResponse } from '../common/dto/common-responses.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly social: SocialAuthService,
  ) {}

  @Public()
  @AuthThrottle()
  @ApiData(AuthTokensResponse)
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @AuthThrottle()
  @ApiData(AuthTokensResponse)
  @HttpCode(HttpStatus.OK)
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @AuthThrottle()
  @ApiData(AuthTokensResponse)
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Public()
  @ApiData(LoggedOutResponse)
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @ApiData(LoggedOutResponse)
  @HttpCode(HttpStatus.OK)
  @Post('logout-all')
  logoutEverywhere(@CurrentUser() current: AuthUser) {
    return this.authService.logoutEverywhere(current.userId);
  }

  @Public()
  @AuthThrottle()
  @ApiData(MessageResponse)
  @HttpCode(HttpStatus.OK)
  @Post('password-reset/request')
  requestPasswordReset(@Body() dto: RequestPasswordResetDto) {
    return this.authService.requestPasswordReset(dto);
  }

  @Public()
  @AuthThrottle()
  @ApiData(PasswordResetResponse)
  @HttpCode(HttpStatus.OK)
  @Post('password-reset/confirm')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @ApiData(CurrentUserResponse)
  @Get('me')
  async me(@CurrentUser() current: AuthUser) {
    const [user, providers] = await Promise.all([
      this.usersService.findById(current.userId),
      this.social.linkedProviders(current.userId),
    ]);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      emailVerified: user.emailVerified,
      hasPassword: user.passwordHash !== null,
      providers,
    };
  }
}
