// OpenTelemetry for the Edge Functions: logs, traces and metrics over
// OTLP/HTTP to Instatus. Deno has no Instatus distro, so this wires the
// official OpenTelemetry JS SDK directly.
//
// Usage in a function:
//   import { captureException, instrument, setEndUser } from '../_shared/telemetry.ts';
//   Deno.serve(instrument('my-function', async (req) => { ... }));
//
// Everything here is a no-op when INSTATUS_API_KEY is not set, so a function
// never fails because telemetry is unconfigured or the collector is down.
import {
  context, diag, DiagConsoleLogger, DiagLogLevel, logs, metrics, propagation,
  SeverityNumber, SpanKind, SpanStatusCode, trace,
  type Attributes, type Span,
} from 'npm:@opentelemetry/api@1.10.0';
import { AsyncLocalStorageContextManager } from 'npm:@opentelemetry/context-async-hooks@3.2.0';
import { suppressTracing, W3CTraceContextPropagator } from 'npm:@opentelemetry/core@3.2.0';
import { OTLPLogExporter } from 'npm:@opentelemetry/exporter-logs-otlp-http@0.303.0';
import { OTLPMetricExporter } from 'npm:@opentelemetry/exporter-metrics-otlp-http@0.303.0';
import { OTLPTraceExporter } from 'npm:@opentelemetry/exporter-trace-otlp-http@0.303.0';
import { resourceFromAttributes } from 'npm:@opentelemetry/resources@3.2.0';
import { BatchLogRecordProcessor, LoggerProvider } from 'npm:@opentelemetry/sdk-logs@3.2.0';
import { MeterProvider, PeriodicExportingMetricReader } from 'npm:@opentelemetry/sdk-metrics@3.2.0';
import { BasicTracerProvider, BatchSpanProcessor } from 'npm:@opentelemetry/sdk-trace@3.2.0';

const SERVICE_NAME = 'visual-astro';
const SITE_ID = 'cms68up4q03zy0rpfyn8btg23';
// Overridable only so tests can point at a local collector.
const ENDPOINT = (Deno.env.get('INSTATUS_OTLP_ENDPOINT') ?? 'https://otel.instatus.com').replace(/\/+$/, '');
const API_KEY = Deno.env.get('INSTATUS_API_KEY') ?? '';
// Commit the functions were deployed from, when the deploy sets it.
const VERSION = Deno.env.get('GIT_SHA') ?? Deno.env.get('GITHUB_SHA') ?? '';

export const telemetryEnabled = API_KEY.length > 0;

type Flushable = { forceFlush(): Promise<void>; shutdown(): Promise<void> };
const providers: Flushable[] = [];
const nativeFetch = globalThis.fetch.bind(globalThis);
const nativeConsole = {
  log: console.log.bind(console), info: console.info.bind(console),
  warn: console.warn.bind(console), error: console.error.bind(console),
};
let inTelemetry = false;

function setup() {
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);
  const headers = { Authorization: `Bearer ${API_KEY}`, 'X-Instatus-Site-Id': SITE_ID };
  const resource = resourceFromAttributes({
    'service.name': SERVICE_NAME,
    ...(VERSION ? { 'service.version': VERSION } : {}),
    'cloud.region': Deno.env.get('SB_REGION') ?? undefined,
  });

  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());

  const tracerProvider = new BasicTracerProvider({
    resource,
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: `${ENDPOINT}/v1/traces`, headers }))],
  });
  trace.setGlobalTracerProvider(tracerProvider);

  const loggerProvider = new LoggerProvider({
    resource,
    processors: [new BatchLogRecordProcessor(new OTLPLogExporter({ url: `${ENDPOINT}/v1/logs`, headers }))],
  });
  logs.setGlobalLoggerProvider(loggerProvider);

  const meterProvider = new MeterProvider({
    resource,
    readers: [new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({ url: `${ENDPOINT}/v1/metrics`, headers }),
      exportIntervalMillis: 60_000,
    })],
  });
  metrics.setGlobalMeterProvider(meterProvider);

  providers.push(tracerProvider, loggerProvider, meterProvider);
  patchFetch();
  bridgeConsole();

  // Uncaught errors never reach a handler's own try/catch.
  addEventListener('error', (ev) => { captureException((ev as ErrorEvent).error ?? (ev as ErrorEvent).message); flush(); });
  addEventListener('unhandledrejection', (ev) => {
    captureException((ev as PromiseRejectionEvent).reason); flush();
  });
  // The worker is about to be recycled: send whatever is still batched.
  addEventListener('beforeunload', () => { void shutdown(); });
}

if (telemetryEnabled) {
  try { setup(); } catch (e) { nativeConsole.error('telemetry setup failed:', (e as Error).message); }
}

const tracer = trace.getTracer('visual-astro-edge');
const logger = logs.getLogger('visual-astro-edge');
const meter = metrics.getMeter('visual-astro-edge');
const requestDuration = meter.createHistogram('http.server.request.duration', {
  unit: 's', description: 'Duration of Edge Function requests',
});
const clientDuration = meter.createHistogram('http.client.request.duration', {
  unit: 's', description: 'Duration of outgoing HTTP requests',
});
const exceptionCount = meter.createCounter('exceptions', { description: 'Exceptions recorded' });
meter.createObservableGauge('process.memory.usage', { unit: 'By', description: 'Resident memory of the worker' })
  .addCallback((r) => { try { r.observe(Deno.memoryUsage().rss); } catch { /* not available */ } });

function errorAttributes(error: unknown): Attributes {
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error));
  return {
    'exception.type': e.name || 'Error',
    'exception.message': e.message,
    'exception.stacktrace': e.stack ?? '',
  };
}

/** Record an error the function caught itself: on the active span (with an
 *  error status) and as an error log, so it shows up under Errors. */
export function captureException(error: unknown, attributes: Attributes = {}): void {
  if (!telemetryEnabled) return;
  try {
    const span = trace.getActiveSpan();
    const attrs = { ...errorAttributes(error), ...attributes };
    if (span) {
      span.recordException(error instanceof Error ? error : new Error(String(attrs['exception.message'])));
      span.setStatus({ code: SpanStatusCode.ERROR, message: String(attrs['exception.message']) });
    }
    const endUser = endUserOf(span);
    logger.emit({
      severityNumber: SeverityNumber.ERROR, severityText: 'ERROR',
      body: String(attrs['exception.message']),
      attributes: { ...attrs, ...(endUser ? { 'enduser.id': endUser } : {}) },
    });
    exceptionCount.add(1, { 'exception.type': String(attrs['exception.type']) });
  } catch { /* telemetry must never break the request */ }
}

const endUsers = new WeakMap<Span, string>();
const endUserOf = (span: Span | undefined) => (span ? endUsers.get(span) : undefined);

/** Tag the current request with the signed-in user it belongs to. */
export function setEndUser(userId: string | null | undefined): void {
  if (!telemetryEnabled || !userId) return;
  const span = trace.getActiveSpan();
  if (!span) return;
  span.setAttribute('enduser.id', userId);
  endUsers.set(span, userId);
}

/** Send everything batched so far. Safe to call at any time. */
export async function flush(): Promise<void> {
  if (!telemetryEnabled) return;
  await Promise.allSettled(providers.map((p) => p.forceFlush()));
}

export async function shutdown(): Promise<void> {
  if (!telemetryEnabled) return;
  await Promise.allSettled(providers.map((p) => p.shutdown()));
}

function flushInBackground() {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?(p: Promise<unknown>): void } }).EdgeRuntime;
  const p = flush();
  if (rt?.waitUntil) rt.waitUntil(p);
}

/** Wrap a Deno.serve handler: one server span per request (continuing the
 *  caller's trace when it sent a traceparent header), a duration metric, an
 *  access log, and anything it throws recorded as an exception. */
export function instrument(
  name: string,
  handler: (req: Request) => Response | Promise<Response>,
): (req: Request) => Promise<Response> {
  if (!telemetryEnabled) return async (req) => await handler(req);
  return async (req) => {
    if (req.method === 'OPTIONS') return await handler(req);
    const parent = propagation.extract(context.active(), req.headers, {
      get: (h, k) => h.get(k) ?? undefined,
      keys: (h) => [...h.keys()],
    });
    const url = new URL(req.url);
    const span = tracer.startSpan(`${req.method} ${name}`, {
      kind: SpanKind.SERVER,
      attributes: {
        'http.request.method': req.method, 'http.route': `/${name}`,
        'url.path': url.pathname, 'url.scheme': url.protocol.replace(':', ''),
        'server.address': url.hostname, 'faas.name': name,
        'user_agent.original': req.headers.get('user-agent') ?? undefined,
      },
    }, parent);
    const started = performance.now();
    return await context.with(trace.setSpan(parent, span), async () => {
      let status = 500;
      try {
        const res = await handler(req);
        status = res.status;
        return res;
      } catch (e) {
        captureException(e);
        throw e;
      } finally {
        span.setAttribute('http.response.status_code', status);
        if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
        const seconds = (performance.now() - started) / 1000;
        const endUser = endUserOf(span);
        logger.emit({
          severityNumber: status >= 500 ? SeverityNumber.ERROR : status >= 400 ? SeverityNumber.WARN : SeverityNumber.INFO,
          severityText: status >= 500 ? 'ERROR' : status >= 400 ? 'WARN' : 'INFO',
          body: `${req.method} /${name} ${status}`,
          attributes: {
            'http.request.method': req.method, 'http.route': `/${name}`,
            'http.response.status_code': status, 'faas.name': name,
            ...(endUser ? { 'enduser.id': endUser } : {}),
          },
        });
        span.end();
        requestDuration.record(seconds, {
          'http.request.method': req.method, 'http.route': `/${name}`, 'http.response.status_code': status,
        });
        flushInBackground();
      }
    });
  };
}

// Outgoing HTTP (the database API and the AI gateway both go through fetch):
// a client span per call, W3C traceparent on the request, failures recorded.
function patchFetch() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    // Never trace the exporters' own requests, or every export would create more spans.
    if (raw.startsWith(ENDPOINT)) return await context.with(suppressTracing(context.active()), () => nativeFetch(input, init));
    let url: URL | undefined;
    try { url = new URL(raw); } catch { /* relative or invalid */ }
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const span = tracer.startSpan(method, {
      kind: SpanKind.CLIENT,
      attributes: {
        'http.request.method': method,
        // Path only: query strings can carry row filters and keys.
        'url.full': url ? `${url.origin}${url.pathname}` : undefined,
        'server.address': url?.hostname,
      },
    });
    const ctx = trace.setSpan(context.active(), span);
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((v, k) => headers.set(k, v));
    propagation.inject(ctx, headers, { set: (h, k, v) => h.set(k, v) });
    const started = performance.now();
    let status = 0;
    try {
      const res = await context.with(ctx, () => nativeFetch(input, { ...init, headers }));
      status = res.status;
      span.setAttribute('http.response.status_code', status);
      if (status >= 400) span.setStatus({ code: SpanStatusCode.ERROR });
      return res;
    } catch (e) {
      span.recordException(e as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (e as Error).message });
      span.setAttribute('error.type', (e as Error).name);
      throw e;
    } finally {
      span.end();
      clientDuration.record((performance.now() - started) / 1000, {
        'http.request.method': method, 'server.address': url?.hostname ?? '',
        ...(status ? { 'http.response.status_code': status } : {}),
      });
    }
  }) as typeof fetch;
}

// The functions log with console.*; mirror those lines into OpenTelemetry
// logs (they still print to the function logs as before).
function bridgeConsole() {
  const levels = [
    ['log', SeverityNumber.INFO, 'INFO'], ['info', SeverityNumber.INFO, 'INFO'],
    ['warn', SeverityNumber.WARN, 'WARN'], ['error', SeverityNumber.ERROR, 'ERROR'],
  ] as const;
  for (const [method, severityNumber, severityText] of levels) {
    console[method] = (...args: unknown[]) => {
      nativeConsole[method](...args);
      if (inTelemetry) return; // the SDK's own diagnostics print through console too
      inTelemetry = true;
      try {
        const body = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(' ');
        logger.emit({ severityNumber, severityText, body: body.slice(0, 4000) });
      } catch { /* ignore */ } finally { inTelemetry = false; }
    };
  }
}
