import {
  applyDecorators,
  HttpStatus,
  RequestMethod,
  UseInterceptors,
} from '@nestjs/common';
import { HTTP_CODE_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import {
  ApiExtraModels,
  ApiResponse,
  getSchemaPath,
  type ReferenceObject,
  type SchemaObject,
} from '@nestjs/swagger';
import { ClassConstructor } from 'class-transformer';
import { ResponseKind } from './to-response';
import { SerializeInterceptor } from './serialize.interceptor';

// Every success body is { success, message, data, meta } (see
// EnvelopeInterceptor). These decorators serialise the handler's result
// through a response class and document that envelope in Swagger.
//
// Put them above the route decorator (@Get, @Post, @HttpCode): they read
// the method and status code that those set.

function envelope(
  data: SchemaObject | ReferenceObject,
  meta: SchemaObject,
): SchemaObject {
  return {
    type: 'object',
    required: ['success', 'message', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', example: true },
      message: { type: 'string', example: 'OK' },
      data,
      meta,
    },
  };
}

const NO_META: SchemaObject = { type: 'object', nullable: true, example: null };
const PAGE_META: SchemaObject = {
  type: 'object',
  required: ['total', 'page', 'limit'],
  properties: {
    total: { type: 'integer', example: 42 },
    page: { type: 'integer', example: 1 },
    limit: { type: 'integer', example: 20 },
  },
};
const CURSOR_META: SchemaObject = {
  type: 'object',
  required: ['nextBefore'],
  properties: {
    nextBefore: {
      type: 'integer',
      nullable: true,
      example: 120,
      description:
        'Pass as `before` for the next (older) page; null at the end.',
    },
  },
};

function documented(
  schema: SchemaObject,
  description?: string,
): MethodDecorator {
  return (target, key, descriptor) => {
    const handler = descriptor.value as object;
    const method = Reflect.getMetadata(METHOD_METADATA, handler) as
      RequestMethod | undefined;
    if (method === undefined) {
      throw new Error(
        `${target.constructor.name}.${String(key)}: put the response decorator above the route decorator.`,
      );
    }
    const status =
      (Reflect.getMetadata(HTTP_CODE_METADATA, handler) as
        number | undefined) ??
      (method === RequestMethod.POST ? HttpStatus.CREATED : HttpStatus.OK);
    ApiResponse({ status, description: description ?? '', schema })(
      target,
      key,
      descriptor,
    );
  };
}

function respond(
  type: ClassConstructor<unknown>,
  kind: ResponseKind,
  data: SchemaObject | ReferenceObject,
  meta: SchemaObject,
  description?: string,
) {
  return applyDecorators(
    documented(envelope(data, meta), description),
    ApiExtraModels(type),
    UseInterceptors(new SerializeInterceptor(type, kind)),
  );
}

// One object, or an array when the class is given in brackets: [Type].
export function ApiData(
  type: ClassConstructor<unknown> | [ClassConstructor<unknown>],
  description?: string,
) {
  const model = Array.isArray(type) ? type[0] : type;
  const ref = { $ref: getSchemaPath(model) };
  return respond(
    model,
    'object',
    Array.isArray(type) ? { type: 'array', items: ref } : ref,
    NO_META,
    description,
  );
}

// A page-numbered list: data is the page, meta has total, page and limit.
export function ApiPage(type: ClassConstructor<unknown>, description?: string) {
  return respond(
    type,
    'page',
    { type: 'array', items: { $ref: getSchemaPath(type) } },
    PAGE_META,
    description,
  );
}

// A cursor feed: data is the page, meta has nextBefore.
export function ApiCursor(
  type: ClassConstructor<unknown>,
  description?: string,
) {
  return respond(
    type,
    'cursor',
    { type: 'array', items: { $ref: getSchemaPath(type) } },
    CURSOR_META,
    description,
  );
}
