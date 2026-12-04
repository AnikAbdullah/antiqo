import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { RequestWithId } from '../common/middleware/request-id.middleware';
import { AuditService, redact } from './audit.service';

const TRACKED_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

type AuditedRequest = RequestWithId & { user?: AuthUser };

// Writes every state-changing request (who, what, which record, outcome) to
// the audit_logs table. Bodies are stored with secrets masked.
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }
    const request = context.switchToHttp().getRequest<AuditedRequest>();
    if (!TRACKED_METHODS.has(request.method)) {
      return next.handle();
    }

    const write = (statusCode: number) => {
      const routePath =
        (request.route as { path?: string } | undefined)?.path ?? request.path;
      const targetId = request.params?.id;
      void this.audit.record({
        actorId: request.user?.userId ?? null,
        actorRole: request.user?.role ?? null,
        action: `${request.method} ${routePath}`.slice(0, 160),
        path: request.originalUrl.slice(0, 255),
        targetId: targetId ? String(targetId).slice(0, 64) : null,
        statusCode,
        success: statusCode < 400,
        changes: isPlainBody(request.body)
          ? (redact(request.body) as Record<string, unknown>)
          : null,
        requestId: request.requestId ?? null,
        ip: request.ip?.slice(0, 64) ?? null,
        userAgent: request.header('user-agent')?.slice(0, 255) ?? null,
      });
    };

    return next.handle().pipe(
      tap(() => {
        write(context.switchToHttp().getResponse<Response>().statusCode);
      }),
      catchError((error: unknown) => {
        write(error instanceof HttpException ? error.getStatus() : 500);
        return throwError(() => error);
      }),
    );
  }
}

function isPlainBody(body: unknown): body is Record<string, unknown> {
  return (
    !!body &&
    typeof body === 'object' &&
    !Buffer.isBuffer(body) &&
    Object.keys(body).length > 0
  );
}
