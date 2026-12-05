import {
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { IdempotencyKey } from './idempotency-key.entity';
import { coded } from '../common/errors/error-codes';

const KEEP_MS = 24 * 60 * 60 * 1000;

export type IdempotencyStart =
  { kind: 'new'; id: number } | { kind: 'replay'; body: unknown };

@Injectable()
export class IdempotencyService {
  constructor(
    @InjectRepository(IdempotencyKey)
    private readonly keys: Repository<IdempotencyKey>,
  ) {}

  async begin(
    userId: number,
    key: string,
    requestHash: string,
  ): Promise<IdempotencyStart> {
    const existing = await this.keys.findOne({ where: { userId, key } });
    if (existing && existing.createdAt.getTime() < Date.now() - KEEP_MS) {
      await this.keys.delete({ id: existing.id });
    } else if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new UnprocessableEntityException(
          coded(
            'IDEMPOTENCY_KEY_REUSED',
            'This Idempotency-Key was already used for a different request.',
          ),
        );
      }
      if (existing.statusCode === null) {
        throw new ConflictException(
          coded(
            'IDEMPOTENCY_IN_PROGRESS',
            'A request with this Idempotency-Key is still being processed.',
          ),
        );
      }
      return { kind: 'replay', body: existing.responseBody };
    }

    try {
      const row = await this.keys.save(
        this.keys.create({ userId, key, requestHash }),
      );
      return { kind: 'new', id: row.id };
    } catch {
      // Lost a race with an identical request that started a moment earlier.
      throw new ConflictException(
        coded(
          'IDEMPOTENCY_IN_PROGRESS',
          'A request with this Idempotency-Key is still being processed.',
        ),
      );
    }
  }

  async complete(id: number, statusCode: number, body: unknown) {
    await this.keys.update(id, {
      statusCode,
      responseBody: body as object,
    });
  }

  // A failed request is not remembered, so the client can retry it.
  async release(id: number) {
    await this.keys.delete({ id });
  }

  @Cron(CronExpression.EVERY_HOUR, {
    name: 'purge-idempotency-keys',
    waitForCompletion: true,
  })
  async purgeOld() {
    await this.keys.delete({
      createdAt: LessThan(new Date(Date.now() - KEEP_MS)),
    });
  }
}
