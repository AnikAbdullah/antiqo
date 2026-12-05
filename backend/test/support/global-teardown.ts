import {
  dropDatabase,
  E2E_PREFIX,
  listE2eDatabases,
  withServer,
} from './database';
import { removeOrphanQueueKeys } from './queue-keys';

// Drops this run's template and any copy a crashed file left behind, then
// the job queue keys of databases that no longer exist.
export default async function globalTeardown() {
  const runId = process.env.E2E_RUN_ID;
  const server = process.env.E2E_SERVER_URL;
  if (!runId || !server) {
    return;
  }
  const remaining = await withServer(async (db) => {
    for (const name of await listE2eDatabases(db)) {
      if (name.startsWith(`${E2E_PREFIX}${runId}_`)) {
        await dropDatabase(db, name);
      }
    }
    return listE2eDatabases(db);
  }, server);
  await removeOrphanQueueKeys(remaining);
}
