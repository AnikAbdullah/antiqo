import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';

export const IS_PUBLIC_KEY = 'isPublic';

// Marks the route for the docs too: buildSwaggerDocument shows routes with
// this extension without the bearer lock.
export const PUBLIC_EXTENSION = 'x-public';

export const Public = () =>
  applyDecorators(
    SetMetadata(IS_PUBLIC_KEY, true),
    ApiExtension(PUBLIC_EXTENSION, true),
  );
