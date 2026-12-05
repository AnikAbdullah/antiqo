import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContext {
  requestId: string;
  // Set once the access token is checked; absent for public routes.
  userId?: number;
}

// Carries the request id (and, once known, the user) through everything a
// request (or a queued job started by one) does, so any log line can name
// them without passing them around.
const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestId<T>(requestId: string, fn: () => T): T {
  return storage.run({ requestId }, fn);
}

// Runs fn inside a context taken earlier with currentContext(), for
// callbacks that fire outside the request (a response's 'finish' event).
export function runInContext<T>(
  context: RequestContext | undefined,
  fn: () => T,
): T {
  return context ? storage.run(context, fn) : fn();
}

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}

export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}

// Called by the JWT strategy, so the rest of the request logs who it is for.
export function setCurrentUser(userId: number) {
  const context = storage.getStore();
  if (context) {
    context.userId = userId;
  }
}
