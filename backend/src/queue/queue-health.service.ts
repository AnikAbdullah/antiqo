import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { withTimeout } from './with-timeout';
import { MAIL_QUEUE } from './queues';

@Injectable()
export class QueueHealthService {
  constructor(@InjectQueue(MAIL_QUEUE) private readonly mail: Queue) {}

  // True when Redis answers within a second.
  async isUp(): Promise<boolean> {
    try {
      await withTimeout(this.mail.getJobCounts('waiting'), 1000);
      return true;
    } catch {
      return false;
    }
  }
}
