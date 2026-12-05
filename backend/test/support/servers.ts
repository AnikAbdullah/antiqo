import { parse } from 'dotenv';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Where the e2e tests find PostgreSQL and Redis: the environment first (CI),
// else the developer's .env. Only these two values are taken from .env; the
// rest of the test environment is fixed in setup-env.ts.
function fromEnvFile(): Record<string, string> {
  const file = join(__dirname, '..', '..', '.env');
  return existsSync(file) ? parse(readFileSync(file)) : {};
}

export function databaseServerUrl(): string | undefined {
  return process.env.DATABASE_URL || fromEnvFile().DATABASE_URL;
}

export function redisUrl(): string {
  return (
    process.env.REDIS_URL || fromEnvFile().REDIS_URL || 'redis://localhost:6379'
  );
}
