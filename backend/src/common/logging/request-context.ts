import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContext {
  requestId: string;
}

// Carries the request id through everything a request (or a queued job
// started by one) does, so any log line can name it without passing it
// around.
const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestId<T>(requestId: string, fn: () => T): T {
  return storage.run({ requestId }, fn);
}

export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}
