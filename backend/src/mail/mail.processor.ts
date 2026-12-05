import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { createTransport, Transporter } from 'nodemailer';
import { runWithRequestId } from '../common/logging/request-context';
import { MAIL_QUEUE } from '../queue/queues';
import { MailJob } from './mail-jobs';
import { MailTemplates } from './mail-templates';

// Sends the emails on the mail queue, five at a time. A failed send throws,
// so BullMQ tries again later (see queues.ts for how often).
@Processor(MAIL_QUEUE, { concurrency: 5 })
export class MailProcessor extends WorkerHost {
  private readonly logger = new Logger(MailProcessor.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly templates: MailTemplates;

  constructor(config: ConfigService) {
    super();
    const user = config.get<string>('MAIL_USER') || '';
    const pass = config.get<string>('MAIL_PASS') || '';
    this.from =
      config.get<string>('MAIL_FROM') || user || 'no-reply@antiqo.local';
    this.templates = new MailTemplates(
      (config.get<string>('APP_URL') || 'http://localhost:3000').replace(
        /\/+$/,
        '',
      ),
    );

    if (user && pass) {
      this.transporter = createTransport({
        host: config.get<string>('MAIL_HOST') || 'smtp.gmail.com',
        port: Number(config.get('MAIL_PORT') ?? 587),
        secure: config.get('MAIL_SECURE') === 'true',
        auth: { user, pass },
      });
    } else {
      this.transporter = null;
      this.logger.warn(
        'Mail is not configured (MAIL_USER/MAIL_PASS missing); emails will be skipped.',
      );
    }
  }

  process(job: Job<MailJob>): Promise<'sent' | 'skipped'> {
    return job.data.requestId
      ? runWithRequestId(job.data.requestId, () => this.send(job))
      : this.send(job);
  }

  private async send(job: Job<MailJob>): Promise<'sent' | 'skipped'> {
    const { subject, html } = this.templates.render(job.data);
    if (!this.transporter) {
      this.logger.warn(
        `Skipped email to ${job.data.to} ("${subject}") — mailer not configured.`,
      );
      return 'skipped';
    }
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: job.data.to,
        subject,
        html,
      });
    } catch (error) {
      // Thrown again with a readable reason: a refused connection arrives
      // as an AggregateError with an empty message and only a code.
      throw new Error(`Could not send: ${describe(error)}`);
    }
    this.logger.log(`Email sent to ${job.data.to}: ${subject}`);
    return 'sent';
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<MailJob> | undefined, error: Error) {
    if (!job) {
      return;
    }
    const attempts = job.opts.attempts ?? 1;
    const final = job.attemptsMade >= attempts;
    this.logger[final ? 'error' : 'warn'](
      `Email to ${job.data.to} (${job.name}) failed, attempt ${job.attemptsMade} of ${attempts}: ${error.message}` +
        (final ? ' — giving up.' : ' — will retry.'),
    );
  }
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  const inner =
    error instanceof AggregateError && error.errors[0] instanceof Error
      ? error.errors[0].message
      : '';
  const code = (error as NodeJS.ErrnoException).code;
  return [code, error.message || inner].filter(Boolean).join(' ') || error.name;
}
