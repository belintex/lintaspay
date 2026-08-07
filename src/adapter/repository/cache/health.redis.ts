import { Span } from '@opentelemetry/api';
import { HealthRepositoryCache } from '../../../domain/ports/repository/health.repository';
import { getRedisClient } from '../../../infrastructure/cache/redis';
import telemetry from '../../../infrastructure/telemetry';

export class HealthRedis implements HealthRepositoryCache {
  async Ping(sp: Span): Promise<number> {
    const { span } = telemetry.startChildSpan(sp, 'HealthRedis.Ping');
    try {
      const startedAt = process.hrtime.bigint();
      const reply = await getRedisClient().ping();
      if (reply !== 'PONG') {
        throw new Error(`unexpected redis PING reply: ${String(reply)}`);
      }
      const latency = Math.round(Number(process.hrtime.bigint() - startedAt) / 1_000_000);
      telemetry.setLogResponse(span, { latency_ms: latency });
      return latency;
    } catch (err) {
      telemetry.setRecordException(span, err);
      throw err;
    } finally {
      span.end();
    }
  }
}

export default HealthRedis;
