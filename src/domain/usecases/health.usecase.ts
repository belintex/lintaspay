import { Span } from '@opentelemetry/api';
import { config } from '../../infrastructure/config';
import telemetry from '../../infrastructure/telemetry';
import { DependencyHealth, HealthPort, HealthReport } from '../ports/health.port';
import {
  HealthRepositoryCache,
  HealthRepositoryDatabase,
} from '../ports/repository/health.repository';

async function probe(
  ping: (span: Span) => Promise<number>,
  span: Span,
): Promise<DependencyHealth> {
  try {
    const latency = await ping(span);
    return { status: 'up', latency_ms: latency };
  } catch (err) {
    return {
      status: 'down',
      latency_ms: null,
      error: err instanceof Error ? err.message : 'unknown error',
    };
  }
}

export class HealthUseCase implements HealthPort {
  constructor(
    private readonly db: HealthRepositoryDatabase,
    private readonly cache: HealthRepositoryCache,
  ) {}

  async Check(sp: Span): Promise<HealthReport> {
    const { span } = telemetry.startChildSpan(sp, 'HealthUseCase.Check');
    try {
      const [database, redis] = await Promise.all([
        probe((child) => this.db.Ping(child), span),
        probe((child) => this.cache.Ping(child), span),
      ]);

      const report: HealthReport = {
        status: database.status === 'up' && redis.status === 'up' ? 'ok' : 'degraded',
        service: config.SERVICE_NAME,
        uptime_seconds: Math.round(process.uptime()),
        database,
        redis,
      };

      if (report.status === 'ok') {
        telemetry.setLogResponse(span, report);
      } else {
        telemetry.setLogObject(span, 'degraded', report);
      }
      return report;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default HealthUseCase;
