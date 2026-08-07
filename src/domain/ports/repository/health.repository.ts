import { Span } from '@opentelemetry/api';

export interface HealthRepositoryDatabase {
  /** Returns the round-trip latency in ms, or throws when the database is unreachable. */
  Ping(span: Span): Promise<number>;
}

export interface HealthRepositoryCache {
  /** Returns the round-trip latency in ms, or throws when Redis is unreachable. */
  Ping(span: Span): Promise<number>;
}
