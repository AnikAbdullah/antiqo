import 'reflect-metadata';
import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Expose, Type } from 'class-transformer';
import { ApiData } from './api-response.decorators';
import { ExposeJson } from './expose';
import { toResponse } from './to-response';

class Owner {
  @Expose() id: number;
  @Expose() name: string;
}

class Thing {
  @Expose() id: number;
  @Expose() title: string | null;
  @Expose() createdAt: Date;
  @Expose() tags: string[];
  @Expose() @Type(() => Owner) owner: Owner | null;
  @Expose() @Type(() => Owner) helpers: Owner[];
  @ExposeJson() data: Record<string, unknown> | null;
  @Expose() optional?: string;
}

const entity = {
  id: 7,
  title: null,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  tags: ['oak', 'brass'],
  owner: { id: 1, name: 'Sophie', passwordHash: 'secret' },
  helpers: [{ id: 2, name: 'Ben', email: 'ben@example.com' }],
  data: { orderId: 5, nested: { a: 1 } },
  searchVector: "'teak':1",
};

describe('toResponse', () => {
  it('keeps only exposed fields, nested ones included', () => {
    const out: unknown = JSON.parse(JSON.stringify(toResponse(Thing, entity)));
    expect(out).toEqual({
      id: 7,
      title: null,
      createdAt: '2026-12-01T10:00:00.000Z',
      tags: ['oak', 'brass'],
      owner: { id: 1, name: 'Sophie' },
      helpers: [{ id: 2, name: 'Ben' }],
      data: { orderId: 5, nested: { a: 1 } },
    });
  });

  it('keeps a missing nested object null and leaves out unset fields', () => {
    const out = JSON.parse(
      JSON.stringify(toResponse(Thing, { ...entity, owner: null })),
    ) as Record<string, unknown>;
    expect(out.owner).toBeNull();
    expect(out).not.toHaveProperty('optional');
  });

  it('maps arrays, pages and cursor pages item by item', () => {
    const list = toResponse(Thing, [entity]) as Thing[];
    expect(list[0]).not.toHaveProperty('searchVector');

    const page = toResponse(
      Thing,
      { items: [entity], total: 1, page: 1, limit: 20 },
      'page',
    ) as { items: Thing[]; total: number };
    expect(page.total).toBe(1);
    expect(page.items[0]).not.toHaveProperty('searchVector');

    const feed = toResponse(
      Thing,
      { items: [entity], nextBefore: 3 },
      'cursor',
    ) as { items: Thing[]; nextBefore: number };
    expect(feed.nextBefore).toBe(3);
    expect(feed.items[0].owner).toEqual({ id: 1, name: 'Sophie' });
  });

  it('passes null through', () => {
    expect(toResponse(Thing, null)).toBeNull();
  });
});

describe('ApiData', () => {
  it('documents 201 for a POST and the @HttpCode status when set', () => {
    @Controller()
    class Demo {
      @ApiData(Thing)
      @Post('a')
      create() {}

      @ApiData([Thing])
      @HttpCode(200)
      @Post('b')
      search() {}

      @ApiData(Thing)
      @Get('c')
      read() {}
    }
    const statuses = (name: keyof Demo) => {
      const handler = Object.getOwnPropertyDescriptor(Demo.prototype, name)
        ?.value as object;
      return Object.keys(
        Reflect.getMetadata('swagger/apiResponse', handler) as object,
      );
    };
    expect(statuses('create')).toEqual(['201']);
    expect(statuses('search')).toEqual(['200']);
    expect(statuses('read')).toEqual(['200']);
  });

  it('refuses to sit below the route decorator', () => {
    expect(() => {
      @Controller()
      class Misplaced {
        @Get()
        @ApiData(Thing)
        read() {}
      }
      return Misplaced;
    }).toThrow('put the response decorator above the route decorator');
  });
});
