// The monitoring files as text. scripts/monitoring-check.mjs runs the containers in CI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(HERE, f), "utf8").replaceAll("\r\n", "\n");
const compose = read("assets/monitoring/compose.yaml");
const rules = read("assets/monitoring/prometheus/rules.yaml");
const names = [...rules.matchAll(/- alert: (\w+)/g)].map((m) => m[1]);

test("every image is pinned by digest, and only Grafana is published, on this machine only", () => {
  const images = [...compose.matchAll(/^\s+image: (\S+)/gm)].map((m) => m[1]);
  assert.equal(images.length, 6);
  for (const i of images) assert.match(i, /:[\w.-]+@sha256:[0-9a-f]{64}$/);
  assert.deepEqual([...compose.matchAll(/^\s+ports: (.*)$/gm)].map((m) => m[1]), ['["127.0.0.1:${GRAFANA_PORT:-3300}:3000"]']);
  assert.equal(compose.split("<<: *hardened").length - 1, 6);
});

test("every alert has a section in the runbook, a link to it, and all but the heartbeat a test", () => {
  const runbook = read("references/runbook.template.md");
  const tests = read("assets/monitoring/prometheus/rules.test.yaml");
  assert.ok(names.length >= 8);
  for (const name of names) {
    assert.ok(runbook.includes(`\n## ${name}\n`), `${name} is in the runbook`);
    if (name === "Heartbeat") continue;
    assert.ok(rules.includes(`docs/runbooks/monitoring.md#${name.toLowerCase()}`), `${name} links there`);
    assert.match(tests, new RegExp(`alertname: ${name}\\n\\s+exp_alerts:\\n`), `${name} is seen firing in a test`); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- names from our own rules file
  }
});

test("no secret in the files, and no calls home", () => {
  assert.doesNotMatch(read("assets/monitoring/.env.example"), /^\w*(?:PASSWORD|WEBHOOK|TOKEN)/m);
  assert.match(read("assets/monitoring/secrets/.gitignore"), /^\*$/m);
  assert.doesNotMatch(compose, /environment: [A-Z_]+ \}/, "Compose refuses a secret from the environment in a read-only container");
  assert.match(read("assets/monitoring/loki.yaml") + read("assets/monitoring/tempo.yaml"), /reporting_enabled: false[\s\S]*reporting_enabled: false/);
  assert.match(compose, /GF_ANALYTICS_REPORTING_ENABLED: "false"/);
});
