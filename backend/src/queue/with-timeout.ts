// Rejects if the promise has not settled in time. Used around Redis calls
// made during a request: while Redis is unreachable its client keeps
// commands waiting for a reconnect, which would otherwise hang the request.
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
