import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { AiRequest } from './entities/ai-request.entity';
import { coded } from '../common/errors/error-codes';

const DAY_MS = 24 * 60 * 60 * 1000;

// A per-user limit on AI calls over a rolling 24 hours, shared by the
// assistant and the listing helper. Kept in the database so it survives
// restarts.
@Injectable()
export class AiUsageService {
  readonly dailyLimit: number;

  constructor(
    @InjectRepository(AiRequest)
    private readonly requests: Repository<AiRequest>,
    config: ConfigService,
  ) {
    this.dailyLimit = Number(config.get<string>('AI_DAILY_LIMIT') ?? 50);
  }

  async take(userId: number, feature: 'assistant' | 'listing') {
    const used = await this.requests.count({
      where: { userId, createdAt: MoreThan(new Date(Date.now() - DAY_MS)) },
    });
    if (used >= this.dailyLimit) {
      throw new HttpException(
        coded(
          'AI_DAILY_LIMIT',
          `You have used all ${this.dailyLimit} AI requests for today. Please try again tomorrow.`,
        ),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return this.requests.save(this.requests.create({ userId, feature }));
  }

  // A request that failed on our side or the model's should not count.
  async refund(request: AiRequest) {
    await this.requests.delete(request.id);
  }
}
