import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueueHealthService } from './queue-health.service';
import { QUEUES } from './queues';

export const DEFAULT_REDIS_URL = 'redis://localhost:6379';
export const DEFAULT_QUEUE_PREFIX = 'antiqo';

// BullMQ on Redis: every queue is registered here (see queues.ts) and
// available app-wide. Job keys are prefixed (QUEUE_PREFIX) so the app can
// share a Redis server with other projects, and each e2e test file gets
// queues of its own.
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          url: config.get<string>('REDIS_URL') || DEFAULT_REDIS_URL,
        },
        prefix: config.get<string>('QUEUE_PREFIX') || DEFAULT_QUEUE_PREFIX,
      }),
    }),
    BullModule.registerQueue(...QUEUES),
  ],
  providers: [QueueHealthService],
  exports: [BullModule, QueueHealthService],
})
export class QueueModule {}
