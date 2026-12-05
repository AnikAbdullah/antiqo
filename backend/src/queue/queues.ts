import { RegisterQueueOptions } from '@nestjs/bullmq';

export const MAIL_QUEUE = 'mail';
export const PAYMENTS_QUEUE = 'payments';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// Retry rules live with the queue, so every job added to it gets them.
export const QUEUES: RegisterQueueOptions[] = [
  {
    // Emails: retried 5 times over about 5 minutes if the mail server is
    // down. A sent email is removed at once (it may carry a reset token);
    // a failed one is kept for a day so it can be looked at.
    name: MAIL_QUEUE,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 10_000 },
      removeOnComplete: true,
      removeOnFail: { age: DAY / 1000 },
    },
  },
  {
    // Unpaid-order expiry: runs when the payment deadline passes. If the
    // gateway cannot be asked whether the order was paid, it tries again
    // every 5 minutes; after an hour the order is expired anyway.
    name: PAYMENTS_QUEUE,
    defaultJobOptions: {
      attempts: 14,
      backoff: { type: 'fixed', delay: 5 * MINUTE },
      removeOnComplete: true,
      removeOnFail: { age: (7 * DAY) / 1000 },
    },
  },
];
