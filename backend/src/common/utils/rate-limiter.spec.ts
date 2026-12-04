import { RateLimiter } from './rate-limiter';

describe('RateLimiter', () => {
  it('allows the limit, then asks to wait until the window resets', () => {
    const limiter = new RateLimiter(2, 10_000);
    expect(limiter.take('u1', 0)).toBe(0);
    expect(limiter.take('u1', 1_000)).toBe(0);
    expect(limiter.take('u1', 2_000)).toBe(8);
    expect(limiter.take('u2', 2_000)).toBe(0);
    expect(limiter.take('u1', 10_000)).toBe(0);
  });
});
