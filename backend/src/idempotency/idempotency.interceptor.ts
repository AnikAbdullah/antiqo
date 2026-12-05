import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';
import { createHash } from 'crypto';
import type { Response } from 'express';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import type { AuthenticatedRequest } from '../common/interfaces/authenticated-request.interface';
import { IdempotencyService } from './idempotency.service';
import { coded } from '../common/errors/error-codes';

const VALID_KEY = /^[A-Za-z0-9_-]{8,128}$/;

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly idempotency: IdempotencyService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();
    const key = request.header('idempotency-key');
    if (!key || !request.user) {
      return next.handle();
    }
    if (!VALID_KEY.test(key)) {
      throw new BadRequestException(
        coded(
          'IDEMPOTENCY_KEY_INVALID',
          'Idempotency-Key must be 8-128 letters, digits, dashes or underscores.',
        ),
      );
    }
    const requestHash = createHash('sha256')
      .update(
        `${request.method} ${request.originalUrl} ${JSON.stringify(request.body ?? {})}`,
      )
      .digest('hex');

    return from(
      this.idempotency.begin(request.user.userId, key, requestHash),
    ).pipe(
      mergeMap((start) => {
        if (start.kind === 'replay') {
          response.setHeader('Idempotent-Replayed', 'true');
          return of(start.body);
        }
        return next.handle().pipe(
          mergeMap(async (body: unknown) => {
            const plain: unknown = JSON.parse(
              JSON.stringify(instanceToPlain(body)),
            );
            await this.idempotency.complete(
              start.id,
              response.statusCode,
              plain,
            );
            return body;
          }),
          catchError((error: unknown) =>
            from(this.idempotency.release(start.id)).pipe(
              mergeMap(() => throwError(() => error)),
            ),
          ),
        );
      }),
    );
  }
}
