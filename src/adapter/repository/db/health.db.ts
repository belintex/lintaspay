import { Span } from '@opentelemetry/api';
import { sql } from 'drizzle-orm';
import { HealthRepositoryDatabase } from '../../../domain/ports/repository/health.repository';
import { db as defaultDb, Database } from '../../../infrastructure/database/client';
import telemetry from '../../../infrastructure/telemetry';

export class HealthDB implements HealthRepositoryDatabase {
  constructor(private readonly db: Database = defaultDb) {}

  async Ping(sp: Span): Promise<number> {
    const { span } = telemetry.startChildSpan(sp, 'HealthDB.Ping');
    try {
      const startedAt = process.hrtime.bigint();
      await this.db.execute(sql`select 1`);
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

export default HealthDB;
