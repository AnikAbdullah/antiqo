import { Job } from 'bullmq';
import { PaymentsProcessor } from './payments.processor';
import { ExpiryOutcome, PaymentsService } from './payments.service';

function run(outcome: ExpiryOutcome, name = 'expire-order') {
  const expireOrder = jest.fn(() => Promise.resolve(outcome));
  const worker = new PaymentsProcessor({
    expireOrder,
  } as unknown as PaymentsService);
  const job = { name, data: { orderId: 42 } } as Job<{ orderId: number }>;
  return { result: worker.process(job), expireOrder };
}

describe('PaymentsProcessor', () => {
  it('expires the order named in the job', async () => {
    const { result, expireOrder } = run('expired');
    await expect(result).resolves.toBe('expired');
    expect(expireOrder).toHaveBeenCalledWith(42);
  });

  it('fails the job when the gateway could not be asked, so it runs again', async () => {
    await expect(run('retry').result).rejects.toThrow(/trying again later/);
  });

  it('refuses a job it does not know', async () => {
    await expect(run('expired', 'something-else').result).rejects.toThrow(
      /Unknown job/,
    );
  });
});
