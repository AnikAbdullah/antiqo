import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { Response } from 'express';
import { describeError } from '../errors/describe-error';
import { RequestWithId } from '../middleware/request-id.middleware';

// Every error response has the same shape:
//   { success: false, statusCode, code, message, errors?, path, requestId,
//     timestamp }
// `code` is stable (see error-codes.ts); `errors` lists invalid fields.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();
    const { status, code, message, errors } = describeError(exception);

    if (code === 'INTERNAL_ERROR') {
      this.logger.error(exception);
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      code,
      message,
      ...(errors ? { errors } : {}),
      path: request.url,
      requestId: request.requestId ?? null,
      timestamp: new Date().toISOString(),
    });
  }
}
