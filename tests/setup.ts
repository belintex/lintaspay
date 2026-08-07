import { beforeEach, vi } from 'vitest';
import { testSpan } from './helpers/span';

vi.mock('../src/infrastructure/telemetry', () => ({
  __esModule: true,
  default: {
    startSpan: vi.fn(() => ({ tracer: {}, span: testSpan })),
    startChildSpan: vi.fn(() => ({ tracer: {}, span: testSpan })),
    setLogObject: vi.fn(),
    setLogRequest: vi.fn(),
    setLogResponse: vi.fn(),
    setLogError: vi.fn(),
    setRecordException: vi.fn(),
    recordProcessError: vi.fn(),
    setAttributes: vi.fn(),
    shutdown: vi.fn(async () => undefined),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});
