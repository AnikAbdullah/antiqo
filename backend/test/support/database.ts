import { DataSource } from 'typeorm';
import { databaseServerUrl } from './servers';

// Every e2e run gets throwaway PostgreSQL databases on the server named by
// DATABASE_URL (from .env locally, the service container in CI):
// global-setup migrates a template once, and each test file starts from a
// copy of it, so files never see each other's data and the developer's own
// database is never touched.

export const E2E_PREFIX = 'antiqo_e2e_';
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function serverUrl(): string {
  const url = process.env.E2E_SERVER_URL || databaseServerUrl();
  if (!url) {
    throw new Error(
      'The e2e tests need DATABASE_URL (a PostgreSQL server where they may create databases).',
    );
  }
  return url;
}

export function urlFor(database: string, base = serverUrl()): string {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
}

// The run id is a base-36 timestamp, so leftovers of a crashed run can be
// recognised by age.
export function newRunId(): string {
  return Date.now().toString(36);
}

export type Server = Pick<DataSource, 'query'>;

export async function withServer<T>(
  work: (server: Server) => Promise<T>,
  base = serverUrl(),
): Promise<T> {
  // Connected to the maintenance database, never to one being copied or
  // dropped.
  const server = new DataSource({
    type: 'postgres',
    url: urlFor('postgres', base),
    poolSize: 1,
  });
  await server.initialize();
  try {
    return await work(server);
  } finally {
    await server.destroy();
  }
}

const ident = (name: string) => {
  if (!/^[a-z0-9_]+$/.test(name)) {
    throw new Error(`Unsafe database name: ${name}`);
  }
  return `"${name}"`;
};

export async function createDatabase(
  server: Server,
  name: string,
  template?: string,
) {
  await server.query(
    `CREATE DATABASE ${ident(name)}${template ? ` TEMPLATE ${ident(template)}` : ''}`,
  );
}

export async function dropDatabase(server: Server, name: string) {
  await server.query(`DROP DATABASE IF EXISTS ${ident(name)} WITH (FORCE)`);
}

export async function listE2eDatabases(server: Server): Promise<string[]> {
  const rows: Array<{ datname: string }> = await server.query(
    'SELECT datname FROM pg_database WHERE starts_with(datname, $1)',
    [E2E_PREFIX],
  );
  return rows.map((row) => row.datname);
}

export function isStale(name: string, now = Date.now()): boolean {
  const runId = name.slice(E2E_PREFIX.length).split('_')[0];
  const started = parseInt(runId, 36);
  return Number.isFinite(started) && now - started > STALE_AFTER_MS;
}
