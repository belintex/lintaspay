import { Span } from '@opentelemetry/api';

export type DependencyHealth = {
  status: 'up' | 'down';
  latency_ms: number | null;
  error?: string;
};

export type HealthReport = {
  status: 'ok' | 'degraded';
  service: string;
  uptime_seconds: number;
  database: DependencyHealth;
  redis: DependencyHealth;
};

export interface HealthPort {
  Check(span: Span): Promise<HealthReport>;
}
