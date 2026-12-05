import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { currentRequestId } from '../common/logging/request-context';
import { MAIL_QUEUE } from '../queue/queues';
import { withTimeout } from '../queue/with-timeout';
import { MailJob } from './mail-jobs';

// How long a request waits for Redis to accept an email before moving on.
const ENQUEUE_TIMEOUT_MS = 2000;

// Emails are not sent during the request: each one is put on the mail queue
// and sent by MailProcessor, which retries if the mail server is down.
// Callers only wait for the job to be stored. If Redis cannot take it, the
// error is logged and the request carries on, as a failed send did before.
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(@InjectQueue(MAIL_QUEUE) private readonly queue: Queue) {}

  sendVerificationEmail(to: string, token: string) {
    return this.enqueue({ kind: 'verify-email', to, token });
  }

  sendPasswordResetEmail(to: string, token: string) {
    return this.enqueue({ kind: 'password-reset', to, token });
  }

  sendWelcomeEmail(to: string, name: string) {
    return this.enqueue({ kind: 'welcome', to, name });
  }

  sendOrderConfirmation(to: string, orderId: number, total: string) {
    return this.enqueue({ kind: 'order-confirmation', to, orderId, total });
  }

  sendReturnUpdate(to: string, returnId: number, status: string) {
    return this.enqueue({ kind: 'return-update', to, returnId, status });
  }

  private async enqueue(job: MailJob): Promise<void> {
    try {
      await withTimeout(
        this.queue.add(job.kind, { ...job, requestId: currentRequestId() }),
        ENQUEUE_TIMEOUT_MS,
      );
    } catch (error) {
      this.logger.error(
        `Could not queue the ${job.kind} email to ${job.to}: ${(error as Error).message}`,
      );
    }
  }
}
