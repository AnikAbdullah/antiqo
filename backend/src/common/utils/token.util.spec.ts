import { createToken, hashToken } from './token.util';

describe('token util', () => {
  it('creates 64 hex character tokens that differ each time', () => {
    const a = createToken();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(createToken()).not.toBe(a);
  });

  it('hashes deterministically and never returns the raw token', () => {
    const raw = createToken();
    expect(hashToken(raw)).toBe(hashToken(raw));
    expect(hashToken(raw)).not.toBe(raw);
    expect(hashToken(raw)).toHaveLength(64);
  });
});
