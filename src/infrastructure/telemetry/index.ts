import { NodeSDK } from '@opentelemetry/sdk-node';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { trace, context, Span, Tracer, SpanStatusCode, Attributes } from '@opentelemetry/api';
import { config } from '../config';

export class Telemetry {
  private readonly serviceName = config.SERVICE_NAME;
  private readonly sdk: NodeSDK | null;

  constructor() {
    // Tests exercise business logic without exporting spans to a collector.
    if (config.NODE_ENV === 'test') {
      this.sdk = null;
      return;
    }

    this.sdk = new NodeSDK({
      resource: resourceFromAttributes({
        [ATTR_SERVICE_NAME]: this.serviceName,
        [ATTR_SERVICE_VERSION]: '1.0.0',
      }),
      traceExporter: new OTLPTraceExporter({
        url: config.OTEL_EXPORTER_OTLP_ENDPOINT,
      }),
      // Only instrument what this API actually uses — avoids pulling AWS/GCP/etc. deps.
      instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation()],
    });

    this.sdk.start();
  }

  async shutdown(): Promise<void> {
    if (!this.sdk) return;
    await this.sdk.shutdown();
  }

  // -------- Core Tracing --------

  startSpan(name: string): { tracer: Tracer; span: Span } {
    const tracer = trace.getTracer(this.serviceName);
    const span = tracer.startSpan(name, {}, context.active());
    return { tracer, span };
  }

  startChildSpan(parentSpan: Span, name: string): { tracer: Tracer; span: Span } {
    const tracer = trace.getTracer(this.serviceName);
    const ctx = trace.setSpan(context.active(), parentSpan);
    const span = tracer.startSpan(name, {}, ctx);
    return { tracer, span };
  }

  // -------- Logging Helpers --------

  setLogObject(span: Span, name: string, events: unknown) {
    span.addEvent(this.serviceName, {
      [name]: JSON.stringify(events),
    });
  }

  setLogRequest(span: Span, request: unknown) {
    span.addEvent(this.serviceName, {
      request: JSON.stringify(request),
    });
  }

  setLogResponse(span: Span, response: unknown) {
    span.addEvent(this.serviceName, {
      response: JSON.stringify(response),
    });
  }

  setLogError(span: Span, error: Error | unknown) {
    const message =
      error instanceof Error ? error.message : typeof error === 'string' ? error : String(error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message,
    });
    span.addEvent(this.serviceName, {
      error: JSON.stringify(error),
    });
  }

  // -------- Exception + Status --------

  setRecordException(span: Span, error: Error | unknown) {
    const message =
      error instanceof Error ? error.message : typeof error === 'string' ? error : String(error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message,
    });
    span.recordException(error instanceof Error ? error : new Error(message));
  }

  /** Records a fatal process-level error as its own span (uncaughtException / unhandledRejection). */
  recordProcessError(kind: 'uncaughtException' | 'unhandledRejection', error: Error) {
    const { span } = this.startSpan(`process.${kind}`);
    try {
      this.setAttributes(span, { 'process.error.kind': kind });
      this.setRecordException(span, error);
    } finally {
      span.end();
    }
  }

  // -------- Attributes --------

  setAttributes(span: Span, attributes: Attributes) {
    span.setAttributes(attributes);
  }
}

export default new Telemetry();
