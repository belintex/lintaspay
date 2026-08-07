import telemetry from './infrastructure/telemetry';
import { log } from './infrastructure/logger';
import { startServer } from './infrastructure/server';

function toError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  if (typeof reason === 'string') return new Error(reason);
  try {
    return new Error(JSON.stringify(reason));
  } catch {
    return new Error(String(reason));
  }
}

// An uncaught exception leaves the process in an unknown state, so it exits and
// lets the supervisor restart it. A rejected promise is logged but survivable.
process.on('uncaughtException', (err) => {
  telemetry.recordProcessError('uncaughtException', err);
  log.fatal({ err, kind: 'uncaughtException' }, err.message);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  const err = toError(reason);
  telemetry.recordProcessError('unhandledRejection', err);
  log.error({ err, kind: 'unhandledRejection' }, err.message);
});

startServer().catch((err) => {
  log.fatal({ err }, 'failed to start server');
  process.exit(1);
});
