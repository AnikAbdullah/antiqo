import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { MailService } from './mail.service';

describe('MailService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('puts the email on the queue instead of sending it', async () => {
    const add = jest.fn(() => Promise.resolve({}));
    const mail = new MailService({ add } as unknown as Queue);
    await mail.sendOrderConfirmation('buyer@antiqo.test', 12, '4500.00');
    expect(add).toHaveBeenCalledWith('order-confirmation', {
      kind: 'order-confirmation',
      to: 'buyer@antiqo.test',
      orderId: 12,
      total: '4500.00',
    });
  });

  it('logs and carries on when Redis cannot take the job', async () => {
    const error = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const add = jest.fn(() =>
      Promise.reject(new Error('Connection is closed.')),
    );
    const mail = new MailService({ add } as unknown as Queue);
    await expect(
      mail.sendWelcomeEmail('new@antiqo.test', 'Nusrat'),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('Could not queue the welcome email'),
    );
  });
});
