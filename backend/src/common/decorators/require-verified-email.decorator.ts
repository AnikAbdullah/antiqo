import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';

export const REQUIRE_VERIFIED_EMAIL_KEY = 'requireVerifiedEmail';

// Shown in the docs as well (see buildSwaggerDocument).
export const VERIFIED_EMAIL_EXTENSION = 'x-verified-email';

export const RequireVerifiedEmail = () =>
  applyDecorators(
    SetMetadata(REQUIRE_VERIFIED_EMAIL_KEY, true),
    ApiExtension(VERIFIED_EMAIL_EXTENSION, true),
  );
