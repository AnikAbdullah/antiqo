import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Param,
  ParseEnumPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiExcludeEndpoint,
  ApiFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthThrottle } from '../../common/decorators/auth-throttle.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { describeError } from '../../common/errors/describe-error';
import type { AuthUser } from '../../common/interfaces/authenticated-request.interface';
import { ApiData } from '../../common/serialization/api-response.decorators';
import { AuthTokensResponse } from '../dto/auth-responses.dto';
import {
  ExchangeLoginCodeDto,
  SocialProvidersResponse,
  UnlinkedProviderResponse,
} from '../dto/social.dto';
import { SocialAuthGuard } from './social-auth.guard';
import type { SocialRequest } from './social-auth.guard';
import { SocialAuthService } from './social-auth.service';
import { PROVIDER_NAMES, SocialProvider } from './social-provider.enum';
import { SOCIAL_SETTINGS } from './social-settings';
import type { SocialSettings } from './social-settings';
import { socialResultPage } from './social-result-page';

const START =
  "Opens the provider's sign-in page (302). Afterwards the browser comes back to the callback, which creates or links the account and hands over a one-time code: to `OAUTH_REDIRECT_URL?code=…` (or `?error=CODE`) when set, otherwise on a small page. Swap the code at `POST /v1/auth/oauth/exchange`. 503 `SOCIAL_LOGIN_DISABLED` when the provider is not set up.";

// Sign-in with Google or GitHub (the authorization code flow, run by the
// API). Open the start route in a browser, not with fetch: it redirects.
@ApiTags('Auth')
@Controller('auth')
export class SocialAuthController {
  private readonly logger = new Logger('SocialAuth');

  constructor(
    private readonly social: SocialAuthService,
    @Inject(SOCIAL_SETTINGS) private readonly settings: SocialSettings,
  ) {}

  @Public()
  @ApiOperation({ summary: 'Which social sign-ins are set up' })
  @ApiData(SocialProvidersResponse)
  @Get('providers')
  providers() {
    return {
      google: Boolean(this.settings.providers.google),
      github: Boolean(this.settings.providers.github),
    };
  }

  @Public()
  @AuthThrottle()
  @ApiOperation({
    summary: 'Sign in with Google (browser redirect)',
    description: START,
  })
  @ApiFoundResponse({ description: 'Redirect to Google.' })
  @UseGuards(SocialAuthGuard(SocialProvider.GOOGLE))
  @Get('google')
  google() {
    // The guard has already redirected to Google.
  }

  @Public()
  @AuthThrottle()
  @ApiExcludeEndpoint()
  @UseGuards(SocialAuthGuard(SocialProvider.GOOGLE))
  @Get('google/callback')
  googleCallback(@Req() req: SocialRequest, @Res() res: Response) {
    return this.finish(SocialProvider.GOOGLE, req, res);
  }

  @Public()
  @AuthThrottle()
  @ApiOperation({
    summary: 'Sign in with GitHub (browser redirect)',
    description: START,
  })
  @ApiFoundResponse({ description: 'Redirect to GitHub.' })
  @UseGuards(SocialAuthGuard(SocialProvider.GITHUB))
  @Get('github')
  github() {
    // The guard has already redirected to GitHub.
  }

  @Public()
  @AuthThrottle()
  @ApiExcludeEndpoint()
  @UseGuards(SocialAuthGuard(SocialProvider.GITHUB))
  @Get('github/callback')
  githubCallback(@Req() req: SocialRequest, @Res() res: Response) {
    return this.finish(SocialProvider.GITHUB, req, res);
  }

  @Public()
  @AuthThrottle()
  @ApiOperation({
    summary: 'Swap a social sign-in code for tokens',
    description:
      'The same tokens as login. 401 `LOGIN_CODE_INVALID` for a wrong, used or expired code.',
  })
  @ApiData(AuthTokensResponse)
  @HttpCode(HttpStatus.OK)
  @Post('oauth/exchange')
  exchange(@Body() dto: ExchangeLoginCodeDto) {
    return this.social.exchange(dto.code);
  }

  @ApiOperation({
    summary: 'Unlink Google or GitHub from your account',
    description:
      '409 `LAST_SIGN_IN_METHOD` when it is the only way in (no password and no other provider).',
  })
  @ApiData(UnlinkedProviderResponse)
  @Delete('providers/:provider')
  unlink(
    @CurrentUser() current: AuthUser,
    @Param('provider', new ParseEnumPipe(SocialProvider))
    provider: SocialProvider,
  ) {
    return this.social.unlink(current.userId, provider);
  }

  private async finish(
    provider: SocialProvider,
    req: SocialRequest,
    res: Response,
  ) {
    let result:
      | { code: string; name: string }
      | { error: string; message: string; status: number };
    if (!req.user) {
      this.logger.warn(
        `${PROVIDER_NAMES[provider]} sign-in refused: ${req.socialFailure ?? 'unknown'}`,
      );
      result = {
        error: 'SOCIAL_LOGIN_FAILED',
        message: `${PROVIDER_NAMES[provider]} did not confirm the sign-in. It may have been cancelled or taken too long; please try again.`,
        status: HttpStatus.UNAUTHORIZED,
      };
    } else {
      try {
        const user = await this.social.signIn(req.user);
        result = {
          code: await this.social.issueLoginCode(user.id),
          name: user.name,
        };
      } catch (error) {
        const { status, code, message } = describeError(error);
        if (code === 'INTERNAL_ERROR') {
          this.logger.error(error);
        }
        result = {
          error: code,
          message: Array.isArray(message) ? message.join(' ') : message,
          status,
        };
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    if (this.settings.redirectUrl) {
      const target = new URL(this.settings.redirectUrl);
      if ('code' in result) {
        target.searchParams.set('code', result.code);
      } else {
        target.searchParams.set('error', result.error);
      }
      target.searchParams.set('provider', provider);
      return res.redirect(HttpStatus.SEE_OTHER, target.toString());
    }
    return res
      .status('code' in result ? HttpStatus.OK : result.status)
      .type('html')
      .send(socialResultPage(result));
  }
}
