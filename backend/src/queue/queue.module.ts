import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueueHealthService } from './queue-health.service';
import { QUEUES } from './queues';

export const DEFAULT_REDIS_URL = 'redis://localhost:6379';

// BullMQ on Redis: every queue is registered here (see queues.ts) and
// available app-wide. Job keys are prefixed so the app can share a Redis
// server with other projects.
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          url: config.get<string>('REDIS_URL') || DEFAULT_REDIS_URL,
        },
        prefix: 'antiqo',
      }),
    }),
    BullModule.registerQueue(...QUEUES),
  ],
  providers: [QueueHealthService],
  exports: [BullModule, QueueHealthService],
})
export class QueueModule {}
