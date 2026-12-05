import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import {
  IsInt,
  IsString,
  Min,
  ValidateNested,
  validate,
} from 'class-validator';
import { Type, plainToInstance } from 'class-transformer';
import { QueryFailedError } from 'typeorm';
import { describeError } from './describe-error';
import { coded, defaultCode, ERROR_CODES } from './error-codes';
import { fieldErrors } from './validation-errors';

describe('describeError', () => {
  it('keeps a specific code and the message', () => {
    expect(
      describeError(
        new BadRequestException(
          coded('CART_SINGLE_SHOP', 'Your cart can only hold one shop.'),
        ),
      ),
    ).toEqual({
      status: 400,
      code: 'CART_SINGLE_SHOP',
      message: 'Your cart can only hold one shop.',
    });
  });

  it('falls back to the general code for the status', () => {
    expect(describeError(new NotFoundException('Order not found.'))).toEqual({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Order not found.',
    });
    expect(describeError(new ForbiddenException()).code).toBe('FORBIDDEN');
    expect(
      describeError(
        new HttpException('Slow down.', HttpStatus.TOO_MANY_REQUESTS),
      ).code,
    ).toBe('RATE_LIMITED');
  });

  it('ignores a code that is not in the catalogue', () => {
    expect(
      describeError(new ConflictException({ code: 'MADE_UP', message: 'x' }))
        .code,
    ).toBe('CONFLICT');
  });

  it('maps database constraint errors and hides anything unexpected', () => {
    const unique = new QueryFailedError('insert', [], {
      code: '23505',
    } as never);
    const restrict = new QueryFailedError('delete', [], {
      code: '23001',
    } as never);
    expect(describeError(unique)).toMatchObject({
      status: 409,
      code: 'DUPLICATE_VALUE',
    });
    expect(describeError(restrict)).toMatchObject({
      status: 409,
      code: 'STILL_REFERENCED',
    });
    expect(describeError(new Error('db password is hunter2'))).toEqual({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong.',
    });
  });

  it('reports a too-large body from the body parser', () => {
    const parserError = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: true,
      type: 'entity.too.large',
    });
    expect(describeError(parserError)).toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
  });

  it('has a description for every code it can return', () => {
    for (const status of [
      400, 401, 403, 404, 409, 413, 422, 429, 500, 502, 503,
    ]) {
      expect(ERROR_CODES[defaultCode(status)]).toBeTruthy();
    }
  });
});

class Line {
  @IsInt()
  @Min(1)
  quantity: number;
}

class Body {
  @IsString()
  name: string;

  @ValidateNested({ each: true })
  @Type(() => Line)
  items: Line[];
}

describe('fieldErrors', () => {
  it('lists messages by field, with dotted paths for nested ones', async () => {
    const body = plainToInstance(Body, {
      name: 5,
      items: [{ quantity: 2 }, { quantity: 0 }],
    });
    expect(fieldErrors(await validate(body))).toEqual([
      { field: 'name', messages: ['name must be a string'] },
      {
        field: 'items.1.quantity',
        messages: ['quantity must not be less than 1'],
      },
    ]);
  });
});
