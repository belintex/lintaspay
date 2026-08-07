import { AsyncLocalStorage } from 'async_hooks';

export interface LogContext {
  request_id: string;
  user?: string;
  user_id?: string;
  role?: string;
  method?: string;
  path?: string;
}

const storage = new AsyncLocalStorage<LogContext>();

/** Runs `fn` with `context` attached to every log emitted downstream. */
export function runWithLogContext<T>(context: LogContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function getLogContext(): LogContext | undefined {
  return storage.getStore();
}

/**
 * Mutates the context of the current request. Used once authentication resolves
 * the actor, so logs emitted before and after auth share the same request_id.
 */
export function enrichLogContext(patch: Partial<LogContext>): void {
  const current = storage.getStore();
  if (!current) return;
  Object.assign(current, patch);
}

export function getRequestId(): string | undefined {
  return storage.getStore()?.request_id;
}
