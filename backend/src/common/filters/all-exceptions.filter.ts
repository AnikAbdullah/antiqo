import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Something went wrong.';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (
        typeof body === 'object' &&
        body !== null &&
        'message' in body
      ) {
        const bodyMessage = (body as { message?: string | string[] }).message;
        if (bodyMessage !== undefined) {
          message = bodyMessage;
        }
      }
    } else if (isClientHttpError(exception)) {
      status = exception.status;
      message =
        exception.type === 'entity.too.large'
          ? 'The request body is too large.'
          : exception.message;
    } else if (exception instanceof QueryFailedError) {
      const code = (exception.driverError as { code?: string }).code;
      if (code === '23505') {
        status = HttpStatus.CONFLICT;
        message = 'That value is already taken.';
      } else if (code === '23503') {
        status = HttpStatus.CONFLICT;
        message =
          'This record is still used by other data and cannot be removed.';
      }
    }

    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(exception);
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}

interface ClientHttpError {
  status: number;
  expose: boolean;
  type?: string;
  message: string;
}

function isClientHttpError(value: unknown): value is ClientHttpError {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Partial<ClientHttpError>;
  return (
    candidate.expose === true &&
    typeof candidate.status === 'number' &&
    candidate.status >= 400 &&
    candidate.status < 500
  );
}
