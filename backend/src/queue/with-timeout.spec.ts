import { withTimeout } from './with-timeout';

describe('withTimeout', () => {
  it('passes the result through when it arrives in time', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 50)).resolves.toBe('ok');
  });

  it('rejects when the promise takes too long', async () => {
    const never = new Promise<never>(() => undefined);
    await expect(withTimeout(never, 10)).rejects.toThrow(
      'Timed out after 10 ms',
    );
  });
});
