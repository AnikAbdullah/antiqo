import Redis from 'ioredis';
import { E2E_PREFIX } from './database';
import { redisUrl } from './servers';

// Each test file's job queues live in Redis under a prefix named after its
// database, so the two are cleaned up together.
const QUEUE_KEY_PREFIX = 'e2e-';

export function queuePrefixFor(database: string): string {
  return `${QUEUE_KEY_PREFIX}${database}`;
}

// Removes one file's queue keys (startApp's close does this).
export function removeQueueKeys(prefix: string) {
  return deleteMatching(`${prefix}:*`, () => true);
}

// Removes queue keys whose database is gone, which happens when a test file
// is killed before it can close its app.
export function removeOrphanQueueKeys(liveDatabases: string[]) {
  const live = new Set(liveDatabases);
  return deleteMatching(`${QUEUE_KEY_PREFIX}${E2E_PREFIX}*`, (key) => {
    const database = key.slice(QUEUE_KEY_PREFIX.length, key.indexOf(':'));
    return !live.has(database);
  });
}

async function deleteMatching(
  pattern: string,
  shouldDelete: (key: string) => boolean,
) {
  const redis = new Redis(process.env.REDIS_URL || redisUrl(), {
    maxRetriesPerRequest: 1,
  });
  try {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        500,
      );
      const doomed = keys.filter(shouldDelete);
      if (doomed.length > 0) {
        await redis.del(...doomed);
      }
      cursor = next;
    } while (cursor !== '0');
  } finally {
    redis.disconnect();
  }
}
