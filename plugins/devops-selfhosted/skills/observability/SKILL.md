---
name: observability
description: Add or review observability for a self-hosted service - OpenTelemetry traces and metrics (.NET and Node), structured JSON logs without personal data, health and readiness endpoints, an OpenTelemetry Collector, and alerts tied to user-visible symptoms. Use when instrumenting a service, adding logging or metrics, setting up monitoring or alerts, or debugging production behaviour.
---

# Observability

## Instrument the service

- **Traces and metrics:** OpenTelemetry SDK with the framework's auto-instrumentation (.NET: `OpenTelemetry.Extensions.Hosting` with ASP.NET Core, HttpClient and EF Core; Node: `@opentelemetry/sdk-node` with HTTP, Fastify and pg). Export OTLP to a Collector, never straight to a vendor from the app. For Node start from `references/node-telemetry.md`.
- **Package versions come from the registry, never from memory:** these packages change names, constructors and versions often. Add them with the package manager. Without a shell, list the packages for the user and leave the manifest alone.
- **Service identity:** `service.name`, `service.version` (the commit) and `deployment.environment` on every signal.
- **Logs:** structured JSON to stdout, with the trace id. Levels mean something: `Error` needs action, `Warning` might.
- **Health:** `/health/live` (the process) and `/health/ready` (dependencies). Both anonymous and without details.

## Personal data

- No personal data, tokens or full request bodies in logs, spans or metric labels. Identify a person by an internal id, never by name, email or phone.
- **URLs carry query strings,** and with them e-mail addresses and tokens. The instrumentations record them. Remove them in the application; the collector is the second line.
- High-cardinality values (user ids, URLs with ids) never go into metric labels.
- Log retention follows `docs/compliance/retention-policy.md` (governance).

## Collector, storage and alerts

`assets/monitoring/` in this skill's directory is a complete stack for one server: OpenTelemetry Collector, Prometheus, Loki, Tempo, Alertmanager and
Grafana, pinned by digest, about 1.5 GB of memory under light load.

1. **Agree first:** does it run on the application's server (simple, and blind when that server dies) or on another one? Who gets alerts, by
   which channel, at night too? How long may logs be kept (`docs/compliance/retention-policy.md`)? A small project may need only the site check
   and one alert.
2. Copy the folder into the project (`ops/monitoring/`), `.env.example` to `.env`. The user writes the password and the webhook address into the two
   files of `secrets/` (the top of `compose.yaml` says how); never ask for them in the chat. The webhook takes Alertmanager's JSON by POST: ntfy, a
   chat's bridge, an endpoint of your own.
3. The application joins the network `monitoring` and sends OTLP to `http://otel-collector:4318`. Set the retention in `loki.yaml`, `tempo.yaml` and
   `compose.yaml`.
4. **Alerts** are in `prometheus/rules.yaml`: failing and slow requests, a silent service, the site as a visitor sees it, the end of the
   certificate, and monitoring that is blind. Adjust the limits to what this service promises, and the tests in `rules.test.yaml` with them. An alert
   nobody would act on is deleted, not muted.
5. **Runbook:** `references/runbook.template.md` becomes `docs/runbooks/monitoring.md`. Fill in every section with the user; an alert without one is not
   finished.
6. **Heartbeat:** connect that alert to a service outside this server that calls when it stops. Until then nobody is told that the server is
   gone; say so.
7. Grafana is reachable on 127.0.0.1 only. Use an SSH tunnel. Behind the proxy it needs a sign-in of its own there as well.

The collector masks e-mail addresses, tokens and card numbers and drops query strings. That is the second line: names in a sentence
pass through it.

## Prove it

Run the service with the stack and confirm, not from memory but by looking: a request shows up as one trace across services, its log line links to it, the
metric appears on the dashboard, and no personal data is in any of them. Then make one alert fire (stop the service for a quarter of an hour, or
lower a limit) and see it arrive where a person reads it. After a change of the rules: `docker run --rm -v "$PWD/prometheus:/r" -w /r --entrypoint promtool <the
prometheus image of compose.yaml> test rules rules.test.yaml`.
