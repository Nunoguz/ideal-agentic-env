# OpenTelemetry in a Node service

Tried on 2026-12-24 with Fastify 5.12, `@fastify/otel` 1.0, `@opentelemetry/sdk-node` 0.303 and `@opentelemetry/sdk-trace` 3.2 on Node 24: one trace per
request with the route pattern, and no query string in any attribute. Newer versions may differ: type-check, then look at a real trace.

```bash
npm install @fastify/otel @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/sdk-trace @opentelemetry/sdk-metrics @opentelemetry/resources @opentelemetry/semantic-conventions @opentelemetry/instrumentation-http @opentelemetry/exporter-trace-otlp-http @opentelemetry/exporter-metrics-otlp-http
```

`src/telemetry.ts`. It must load before Fastify and `node:http`. In an ES module an import from `server.ts` is too late, so preload it:
`node --import ./dist/telemetry.js ./dist/main.js`.

```ts
import { register } from "node:module";
import type { SpanProcessor } from "@opentelemetry/sdk-trace";

// Lets the instrumentations patch ES modules. Before everything else, so the rest is imported dynamically.
register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);

const { NodeSDK } = await import("@opentelemetry/sdk-node");
const { BatchSpanProcessor } = await import("@opentelemetry/sdk-trace");
const { PeriodicExportingMetricReader } = await import("@opentelemetry/sdk-metrics");
const { OTLPTraceExporter } = await import("@opentelemetry/exporter-trace-otlp-http");
const { OTLPMetricExporter } = await import("@opentelemetry/exporter-metrics-otlp-http");
const { resourceFromAttributes } = await import("@opentelemetry/resources");
const { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } = await import("@opentelemetry/semantic-conventions");
const { HttpInstrumentation } = await import("@opentelemetry/instrumentation-http");
const { FastifyOtelInstrumentation } = await import("@fastify/otel");

/** Query strings carry e-mail addresses and tokens. Both instrumentations record them, under old and new attribute names. */
const withoutQuery: SpanProcessor = {
  onStart(span) {
    for (const [key, value] of Object.entries(span.attributes)) {
      if (key === "url.query") span.setAttribute(key, "");
      else if (/^(http\.(url|target)|url\.(full|path))$/.test(key) && typeof value === "string") span.setAttribute(key, value.split("?")[0]!);
    }
  },
  onEnd() {},
  forceFlush: async () => {},
  shutdown: async () => {},
};

// OTEL_EXPORTER_OTLP_ENDPOINT names the collector, OTEL_SDK_DISABLED=true turns everything off (tests).
const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME ?? "api",
    [ATTR_SERVICE_VERSION]: process.env.SERVICE_VERSION ?? "unknown",
    "deployment.environment.name": process.env.DEPLOYMENT_ENVIRONMENT ?? "development",
  }),
  spanProcessors: [withoutQuery, new BatchSpanProcessor({ exporter: new OTLPTraceExporter() })],
  metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter(), exportIntervalMillis: 15_000 })],
  instrumentations: [
    new HttpInstrumentation({ ignoreIncomingRequestHook: (req) => /^\/health(\/|$)/.test(req.url ?? "") }),
    new FastifyOtelInstrumentation({ registerOnInitialization: true }),
  ],
});
sdk.start();

for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.once(signal, () => {
    void sdk.shutdown().catch((e: unknown) => console.error("telemetry shutdown failed", e)).finally(() => process.kill(process.pid, signal));
  });
```

- An application with its own graceful shutdown calls `sdk.shutdown()` at the end of that instead of the handler above; two handlers race.
- Database: add the driver's instrumentation (`@opentelemetry/instrumentation-pg`), and check that no value of a query lands in a span.
