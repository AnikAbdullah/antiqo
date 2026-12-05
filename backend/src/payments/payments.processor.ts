import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { runWithRequestId } from '../common/logging/request-context';
import { PAYMENTS_QUEUE } from '../queue/queues';
import {
  EXPIRE_ORDER_JOB,
  ExpiryOutcome,
  PaymentsService,
} from './payments.service';

@Processor(PAYMENTS_QUEUE)
export class PaymentsProcessor extends WorkerHost {
  constructor(private readonly payments: PaymentsService) {
    super();
  }

  // The job carries the id of the checkout request that scheduled it.
  process(
    job: Job<{ orderId: number; requestId?: string }>,
  ): Promise<ExpiryOutcome> {
    return job.data.requestId
      ? runWithRequestId(job.data.requestId, () => this.expire(job))
      : this.expire(job);
  }

  private async expire(
    job: Job<{ orderId: number; requestId?: string }>,
  ): Promise<ExpiryOutcome> {
    if (job.name !== EXPIRE_ORDER_JOB) {
      throw new Error(`Unknown job ${job.name}`);
    }
    const outcome = await this.payments.expireOrder(job.data.orderId);
    if (outcome === 'retry') {
      // Thrown so BullMQ runs it again later (see queues.ts).
      throw new Error('The gateway could not be reached; trying again later.');
    }
    return outcome;
  }
}
