import { createHash, randomBytes } from 'crypto';

export function createToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

// One-time and refresh tokens are stored as a sha256 digest, so a leaked
// database row cannot be replayed as a working link or session.
export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}
