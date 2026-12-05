import { HttpException, Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describeError } from '../common/errors/describe-error';
import { coded, ErrorCode } from '../common/errors/error-codes';
import { FieldError, fieldErrors } from '../common/errors/validation-errors';

// Socket acknowledgements mirror the REST envelope:
//   { success: true, data }
//   { success: false, statusCode, code, message, errors? }
export type WsAck<T> =
  | { success: true; data: T }
  | {
      success: false;
      statusCode: number;
      code: ErrorCode;
      message: string | string[];
      errors?: FieldError[];
    };

const logger = new Logger('Socket');

export async function wsHandle<T>(work: () => Promise<T>): Promise<WsAck<T>> {
  try {
    return { success: true, data: await work() };
  } catch (error) {
    const { status, ...rest } = describeError(error);
    if (rest.code === 'INTERNAL_ERROR') {
      logger.error(error);
    }
    return { success: false, statusCode: status, ...rest };
  }
}

// Socket payloads get the same validation rules as REST bodies.
export async function parsePayload<T extends object>(
  dto: new () => T,
  payload: unknown,
): Promise<T> {
  if (typeof payload !== 'object' || payload === null) {
    throw new HttpException(
      coded('VALIDATION_FAILED', 'The event payload must be an object.'),
      400,
    );
  }
  const instance = plainToInstance(dto, payload);
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) {
    const byField = fieldErrors(errors);
    throw new HttpException(
      {
        code: 'VALIDATION_FAILED',
        message: byField.flatMap((e) => e.messages),
        errors: byField,
      },
      400,
    );
  }
  return instance;
}
