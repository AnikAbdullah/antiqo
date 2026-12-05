import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { MailJob } from './mail-jobs';
import { MailProcessor } from './mail.processor';

const sendMail = jest.fn();
jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail }),
}));

const job = {
  name: 'welcome',
  data: { kind: 'welcome', to: 'new@antiqo.test', name: 'Nusrat' },
} as Job<MailJob>;

function processor(env: Record<string, string>) {
  return new MailProcessor(new ConfigService(env));
}

describe('MailProcessor', () => {
  beforeEach(() => {
    sendMail.mockReset();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('renders and sends the email', async () => {
    sendMail.mockResolvedValue({});
    const worker = processor({ MAIL_USER: 'u', MAIL_PASS: 'p' });
    await expect(worker.process(job)).resolves.toBe('sent');
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'new@antiqo.test',
        subject: 'Welcome to Antiqo',
      }),
    );
  });

  it('throws when sending fails, so the job is retried', async () => {
    const refused = Object.assign(
      new AggregateError(
        [new Error('connect ECONNREFUSED 127.0.0.1:1025')],
        '',
      ),
      { code: 'ESOCKET' },
    );
    sendMail.mockRejectedValue(refused);
    const worker = processor({ MAIL_USER: 'u', MAIL_PASS: 'p' });
    await expect(worker.process(job)).rejects.toThrow(
      'Could not send: ESOCKET connect ECONNREFUSED 127.0.0.1:1025',
    );
  });

  it('skips the email when no mail server is set up', async () => {
    const worker = processor({});
    await expect(worker.process(job)).resolves.toBe('skipped');
    expect(sendMail).not.toHaveBeenCalled();
  });
});
