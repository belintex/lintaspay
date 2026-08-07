import { Span } from '@opentelemetry/api';

/** Minimal non-recording span for unit tests that exercise instrumented ports. */
export const testSpan = {
  end: () => undefined,
  addEvent: () => undefined,
  setStatus: () => undefined,
  recordException: () => undefined,
  setAttributes: () => undefined,
  setAttribute: () => undefined,
  isRecording: () => false,
  spanContext: () => ({
    traceId: '0'.repeat(32),
    spanId: '0'.repeat(16),
    traceFlags: 0,
  }),
  updateName: () => undefined,
} as unknown as Span;
