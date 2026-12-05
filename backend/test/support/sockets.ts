import { io, Socket } from 'socket.io-client';
import type { TestApp } from './test-app';

export interface Ack<T = unknown> {
  success: boolean;
  data?: T;
  statusCode?: number;
  code?: string;
  message?: string | string[];
  errors?: { field: string; messages: string[] }[];
}

const open: Socket[] = [];

function socket(t: TestApp, namespace: string, token?: string) {
  const s = io(`${t.url}${namespace}`, {
    auth: token ? { token } : {},
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  open.push(s);
  return s;
}

// A signed-in client, once the server has accepted it.
export function connect(
  t: TestApp,
  namespace: string,
  token: string,
): Promise<Socket> {
  const s = socket(t, namespace, token);
  return new Promise((resolve, reject) => {
    s.once('connect', () => resolve(s));
    s.once('error', (error: unknown) =>
      reject(new Error(`Refused: ${JSON.stringify(error)}`)),
    );
    s.once('connect_error', reject);
  });
}

// Connects and waits for an event the server sends on connect (the
// listener is in place before the connection opens, so it cannot be missed).
export async function connectFor<T = unknown>(
  t: TestApp,
  namespace: string,
  token: string,
  event: string,
): Promise<[Socket, T]> {
  const s = socket(t, namespace, token);
  const first = next<T>(s, event);
  await new Promise<void>((resolve, reject) => {
    s.once('connect', resolve);
    s.once('connect_error', reject);
  });
  return [s, await first];
}

// The error a refused client is sent before it is disconnected.
export function refusal(
  t: TestApp,
  namespace: string,
  token?: string,
): Promise<{ statusCode: number; code: string }> {
  const s = socket(t, namespace, token);
  return new Promise((resolve, reject) => {
    s.once('error', resolve);
    setTimeout(() => reject(new Error('The server did not refuse.')), 5000);
  });
}

export function emit<T = unknown>(
  s: Socket,
  event: string,
  payload: unknown,
): Promise<Ack<T>> {
  return new Promise((resolve) => s.emit(event, payload, resolve));
}

export function next<T = unknown>(
  s: Socket,
  event: string,
  timeoutMs = 5000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`No ${event} event arrived.`)),
      timeoutMs,
    );
    s.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

// Resolves if the event does NOT arrive within the wait.
export function silence(s: Socket, event: string, waitMs = 300) {
  return new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error(`Unexpected ${event} event.`));
    s.once(event, fail);
    setTimeout(() => {
      s.off(event, fail);
      resolve();
    }, waitMs);
  });
}

export function closeSockets() {
  for (const s of open.splice(0)) {
    s.close();
  }
}
