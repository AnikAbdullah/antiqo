// A small in-memory fixed-window limiter for things the HTTP throttler cannot
// see, such as socket events. Shared by the REST and socket paths of a feature
// so both count against the same budget. Single-process only.
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  // Returns the seconds to wait when over the limit, otherwise 0.
  take(key: string, now = Date.now()): number {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      this.sweep(now);
      return 0;
    }
    if (entry.count >= this.limit) {
      return Math.ceil((entry.resetAt - now) / 1000);
    }
    entry.count++;
    return 0;
  }

  private sweep(now: number) {
    if (this.hits.size < 1000) {
      return;
    }
    for (const [key, entry] of this.hits) {
      if (entry.resetAt <= now) {
        this.hits.delete(key);
      }
    }
  }
}
