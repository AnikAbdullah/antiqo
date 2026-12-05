import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import {
  createDatabase,
  dropDatabase,
  E2E_PREFIX,
  isStale,
  listE2eDatabases,
  newRunId,
  serverUrl,
  urlFor,
  withServer,
} from './database';

const BACKEND = join(__dirname, '..', '..');

// Runs once before all e2e files: migrates a template database with the
// real migrations (the same command as `npm run migration:run`). Each file
// then copies it, which takes a fraction of a second.
export default async function globalSetup() {
  const server = serverUrl();
  const runId = newRunId();
  const template = `${E2E_PREFIX}${runId}_template`;

  await withServer(async (db) => {
    // Leftovers of runs that crashed more than a day ago.
    for (const name of await listE2eDatabases(db)) {
      if (isStale(name)) {
        await dropDatabase(db, name);
      }
    }
    await createDatabase(db, template);
  });

  const migrate = spawnSync(
    process.execPath,
    [
      require.resolve('typeorm/cli-ts-node-commonjs'),
      'migration:run',
      '-d',
      'src/database/data-source.ts',
    ],
    {
      cwd: BACKEND,
      env: { ...process.env, DATABASE_URL: urlFor(template, server) },
      encoding: 'utf8',
    },
  );
  if (migrate.status !== 0) {
    await withServer((db) => dropDatabase(db, template));
    throw new Error(
      `Migrating the e2e template failed:\n${migrate.stdout}\n${migrate.stderr}`,
    );
  }

  // Read by the test files (workers start after this and inherit it).
  process.env.E2E_SERVER_URL = server;
  process.env.E2E_RUN_ID = runId;
  process.env.E2E_TEMPLATE_DB = template;
}
