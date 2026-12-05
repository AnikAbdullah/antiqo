import { HttpException, HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { defaultCode, ErrorCode, isErrorCode } from './error-codes';
import { FieldError } from './validation-errors';

export interface ErrorDescription {
  status: number;
  code: ErrorCode;
  message: string | string[];
  errors?: FieldError[];
}

// Turns anything thrown while handling a request (or a socket event) into
// the status, code and message the client sees. Unknown errors become a
// plain 500 without details.
export function describeError(exception: unknown): ErrorDescription {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    if (typeof body === 'string') {
      return { status, code: defaultCode(status), message: body };
    }
    const { code, message, errors } = body as {
      code?: unknown;
      message?: string | string[];
      errors?: FieldError[];
    };
    return {
      status,
      code: isErrorCode(code) ? code : defaultCode(status),
      message: message ?? exception.message,
      ...(errors ? { errors } : {}),
    };
  }
  if (isClientHttpError(exception)) {
    const tooLarge = exception.type === 'entity.too.large';
    return {
      status: exception.status,
      code: tooLarge ? 'PAYLOAD_TOO_LARGE' : defaultCode(exception.status),
      message: tooLarge ? 'The request body is too large.' : exception.message,
    };
  }
  if (exception instanceof QueryFailedError) {
    const code = (exception.driverError as { code?: string }).code;
    if (code === '23505') {
      return {
        status: HttpStatus.CONFLICT,
        code: 'DUPLICATE_VALUE',
        message: 'That value is already taken.',
      };
    }
    // 23503 foreign key violation, 23001 restrict violation.
    if (code === '23503' || code === '23001') {
      return {
        status: HttpStatus.CONFLICT,
        code: 'STILL_REFERENCED',
        message:
          'This record is still used by other data and cannot be removed.',
      };
    }
  }
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong.',
  };
}

// Errors raised by Express body parsing (too large, bad encoding...).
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
