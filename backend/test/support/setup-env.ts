import { randomBytes } from 'node:crypto';
import { urlFor } from './database';
import { queuePrefixFor } from './queue-keys';
import { redisUrl } from './servers';

// The environment every e2e app runs with, set before any test file loads.
// NODE_ENV=test makes the app skip .env (see AppModule), so a developer's own
// settings (gateway keys, an AI key, low rate limits) never change what the
// tests see.
Object.assign(process.env, {
  NODE_ENV: 'test',
  REDIS_URL: redisUrl(),
  JWT_SECRET: 'e2e-only-secret-not-for-production',
  APP_URL: 'http://localhost:3000',
  API_URL: 'http://localhost:3000',
  REQUIRE_VERIFIED_EMAIL: 'true',
  // High enough that no test trips a limiter by accident; the limits
  // themselves are unit tested.
  THROTTLE_LIMIT: '100000',
  AUTH_THROTTLE_LIMIT: '100000',
  CHAT_MESSAGE_LIMIT: '100000',
  COMMENT_THROTTLE_LIMIT: '100000',
  AI_THROTTLE_LIMIT: '100000',
  AI_DAILY_LIMIT: '1000',
  DELIVERY_FEE: '60',
  RETURN_WINDOW_DAYS: '7',
  PAYMENT_EXPIRY_MINUTES: '30',
  COMMISSION_PERCENT: '10',
});

// Each test file gets its own database (a copy of the migrated template,
// made by startApp) and its own job queues. The app reads DATABASE_URL as
// soon as AppModule is imported, so the name is chosen here.
const template = process.env.E2E_TEMPLATE_DB;
if (template) {
  const database = `${template.replace(/_template$/, '')}_${randomBytes(4).toString('hex')}`;
  Object.assign(process.env, {
    E2E_DATABASE: database,
    DATABASE_URL: urlFor(database, process.env.E2E_SERVER_URL),
    QUEUE_PREFIX: queuePrefixFor(database),
  });
}
