# Runbook: monitoring alerts

> Copy to `docs/runbooks/monitoring.md`. Owner: <role>. Last tried: YYYY-MM-DD.
> One section per alert, under the alert's name: the message links here. Written for somebody who is tired and does not know the
> service. Commands that change something are marked, and need the yes of <role>.

**First, always:** Grafana, dashboard "Services" (`ssh -L 3300:127.0.0.1:3300 <server>`, then http://localhost:3300). What changed? The last
deployment (`<where the change record is>`) is the cause more often than anything else. Tell people: <channel, status page>.

## ManyRequestsFail

- **People notice:** errors on pages that worked before.
- **Look:** which route and status (`sum by (http_route, http_response_status_code) (rate(http_server_request_duration_seconds_count{job="<service>"}[5m]))`), then the errors in the
  logs and one trace of a failed request.
- **Usual causes:** the last deployment; the database (connections, disk); a service we call.
- **Do:** started with a deployment: roll back (`deploy` skill, step 3; *changes the target*). Otherwise <service-specific steps>.
- **Done when:** the share is below 1% for 10 minutes. Then the incident note, with the time from alert to fix.

## RequestsAreSlow

- **People notice:** waiting.
- **Look:** which route; one slow trace shows where the time goes (our code, the database, another service).
- **Usual causes:** a query without an index, a full connection pool, a backup at the same time, more visitors.
- **Do:** <service-specific steps>; `data-sql`'s `query-review` for a query.

## ServiceIsSilent

- **Means:** the service sends nothing: it is down, or only its telemetry is.
- **Look:** `docker compose ps` and `docker compose logs --tail 100 <service>` on the server; does the site answer?
- **Do:** <how to start it again; *changes the target*>. Taken out of service on purpose: it stops firing after a day.

## SiteIsDown

- **People notice:** the site does not open.
- **Look:** from your own computer: `curl -I <address>`. Then the proxy (`docker compose logs --tail 100 proxy`), DNS, the server itself (`ssh`, disk, memory).
- **Do:** <who can restart the server, where is the login, what does the provider's status page say>.

## CertificateEndsSoon

- **Means:** Caddy renews a month before the end, so it has been failing for two weeks.
- **Look:** `docker compose logs proxy | grep -i -E "acme|certificate"`. Usual causes: port 80 closed, DNS changed, a full disk.

## MonitoringDown

- **Look:** `docker compose ps` in the monitoring folder; the logs of the part in the message. Often memory or disk: `docker stats --no-stream`, `df -h`.

## TelemetryIsLost

- **Means:** the collector cannot deliver. What it cannot keep in memory is gone.
- **Look:** the logs of `otel-collector` and of the part named in the message.

## Heartbeat

- **The outside service calls because this alert stopped arriving.** The server, Prometheus or Alertmanager is down: start with SiteIsDown.
