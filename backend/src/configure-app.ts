import {
  BadRequestException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { API_VERSION } from './common/api-version';
import { coded } from './common/errors/error-codes';
import { fieldErrors } from './common/errors/validation-errors';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { accessLog } from './common/middleware/access-log.middleware';
import { requestId } from './common/middleware/request-id.middleware';
import { SocketIoAdapter } from './realtime/socket-io.adapter';

const DEFAULT_CORS_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];
const BODY_LIMIT = '100kb';

export function corsOrigins(raw: string | undefined) {
  const list = (raw ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_CORS_ORIGINS;
}

export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService);

  // /v1/... for every route; / and /health stay unversioned.
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
  });
  app.use(requestId);
  app.use(accessLog);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  const origins = corsOrigins(config.get<string>('CORS_ORIGINS'));
  app.enableCors({
    origin: origins,
    credentials: true,
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
  });
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: BODY_LIMIT, extended: true });
  // Nest would otherwise echo the raw JSON parser error back to the client.
  app.use(
    (error: unknown, _req: Request, _res: Response, next: NextFunction) => {
      const type = (error as { type?: string } | null)?.type;
      next(
        type === 'entity.parse.failed'
          ? new BadRequestException(
              coded('INVALID_JSON', 'The request body is not valid JSON.'),
            )
          : error,
      );
    },
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      // 400 with code VALIDATION_FAILED, every message in `message` (as
      // before) and the same grouped by field in `errors`.
      exceptionFactory: (errors) => {
        const byField = fieldErrors(errors);
        return new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: byField.flatMap((e) => e.messages),
          errors: byField,
        });
      },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useWebSocketAdapter(new SocketIoAdapter(app, origins));
}
