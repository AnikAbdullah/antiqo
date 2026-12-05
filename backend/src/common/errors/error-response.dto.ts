import { ApiProperty } from '@nestjs/swagger';
import { ERROR_CODES } from './error-codes';

export class FieldErrorResponse {
  /** Dotted path for nested fields, e.g. items.0.quantity. */
  field: string;
  messages: string[];
}

// The body of every error, REST and socket acknowledgements alike.
export class ErrorResponse {
  @ApiProperty({ example: false })
  success: false;

  @ApiProperty({ example: 409 })
  statusCode: number;

  @ApiProperty({
    enum: Object.keys(ERROR_CODES),
    example: 'STOCK_INSUFFICIENT',
    description: 'Stable, machine-readable; see the code table above.',
  })
  code: string;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Only 2 left in stock.',
    description: 'For people. A list for validation errors.',
  })
  message: string | string[];

  @ApiProperty({
    type: [FieldErrorResponse],
    required: false,
    description: 'VALIDATION_FAILED only: the problems, by field.',
  })
  errors?: FieldErrorResponse[];

  @ApiProperty({ example: '/v1/cart' })
  path: string;

  @ApiProperty({
    example: '3f2b8c1e-2a4d-4e8f-9b1a-7c6d5e4f3a2b',
    description: 'Also in the X-Request-Id header and the server logs.',
  })
  requestId: string;

  @ApiProperty({ example: '2026-12-05T10:00:00.000Z' })
  timestamp: string;
}
