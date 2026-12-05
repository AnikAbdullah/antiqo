import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { AuditLogsQueryDto } from './dto/audit-logs-query.dto';
import { AuditLog } from './entities/audit-log.entity';

const SECRET_KEY = /pass(word)?|token|secret|otp|code|card_no|verify_sign/i;
const MAX_DEPTH = 4;
const MAX_STRING = 500;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) {
    return '[truncated]';
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redact(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, inner]) => [
        key,
        SECRET_KEY.test(key) ? '[redacted]' : redact(inner, depth + 1),
      ]),
    );
  }
  if (typeof value === 'string' && value.length > MAX_STRING) {
    return `${value.slice(0, MAX_STRING)}…`;
  }
  return value;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(
    @InjectRepository(AuditLog)
    private readonly logs: Repository<AuditLog>,
  ) {}

  // Never lets a logging failure break the request that triggered it.
  async record(entry: Partial<AuditLog>) {
    try {
      await this.logs.save(this.logs.create(entry));
    } catch (error) {
      this.logger.error(
        `Could not write audit log for ${entry.action}: ${(error as Error).message}`,
      );
    }
  }

  async list(query: AuditLogsQueryDto): Promise<PaginatedResult<AuditLog>> {
    const { page, limit, skip, order } = pageWindow(query);
    const qb = this.logs
      .createQueryBuilder('log')
      .orderBy('log.createdAt', order)
      .addOrderBy('log.id', order)
      .skip(skip)
      .take(limit);

    if (query.actorId !== undefined) {
      qb.andWhere('log.actorId = :actorId', { actorId: query.actorId });
    }
    if (query.action) {
      qb.andWhere('log.action ILIKE :action', {
        action: `%${query.action.replace(/[%_\\]/g, '\\$&')}%`,
      });
    }
    if (query.success !== undefined) {
      qb.andWhere('log.success = :success', {
        success: query.success === 'true',
      });
    }
    if (query.from) {
      qb.andWhere('log.createdAt >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('log.createdAt <= :to', { to: new Date(query.to) });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }
}
