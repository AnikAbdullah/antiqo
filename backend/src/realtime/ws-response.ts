import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

// Socket acknowledgements mirror the REST envelope:
//   { success: true, data }  or  { success: false, statusCode, message }
export type WsAck<T> =
  | { success: true; data: T }
  | { success: false; statusCode: number; message: string | string[] };

const logger = new Logger('Socket');

export async function wsHandle<T>(work: () => Promise<T>): Promise<WsAck<T>> {
  try {
    return { success: true, data: await work() };
  } catch (error) {
    if (error instanceof HttpException) {
      const body = error.getResponse();
      const message =
        typeof body === 'object' && body !== null && 'message' in body
          ? (body as { message: string | string[] }).message
          : error.message;
      return { success: false, statusCode: error.getStatus(), message };
    }
    logger.error(error);
    return {
      success: false,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Something went wrong.',
    };
  }
}

// Socket payloads get the same validation rules as REST bodies.
export async function parsePayload<T extends object>(
  dto: new () => T,
  payload: unknown,
): Promise<T> {
  if (typeof payload !== 'object' || payload === null) {
    throw new HttpException('The event payload must be an object.', 400);
  }
  const instance = plainToInstance(dto, payload);
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) {
    throw new HttpException(
      {
        message: errors.flatMap((e) => Object.values(e.constraints ?? {})),
      },
      400,
    );
  }
  return instance;
}
