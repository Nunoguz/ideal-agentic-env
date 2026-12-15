// ui-audit/config.json: ${ENV} interpolation, the JSON Schema, defaults and the combinations a run covers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const { resolveConfig, interpolate, webCombos, CONFIG_DRAFT, ConfigError } = await load("core/config.mjs");
const { CONFIG_SCHEMA, SUPPORTED_KEYWORDS, validate } = await load("core/schema.mjs");
const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const base = (extra = {}) => ({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "home", route: "/" }], ...extra });

test("the config draft setup writes is valid and equals the CLI's draft", () => {
  const template = JSON.parse(readFileSync(join(TEMPLATES, "ui-audit", "config.json.tmpl"), "utf8"));
  assert.deepEqual(template, CONFIG_DRAFT);
  assert.deepEqual(validate(CONFIG_DRAFT), []);
  const { config } = resolveConfig(CONFIG_DRAFT, {});
  assert.equal(config.targets.web.baseUrl, "http://localhost:3000");
  assert.equal(config.safety.blockWrites, true);
});

test("the shipped schema uses only keywords the validator understands", () => {
  const walk = (s) => {
    for (const [k, v] of Object.entries(s)) {
      assert.ok(SUPPORTED_KEYWORDS.has(k), `unsupported schema keyword ${k}`);
      if (k === "properties") for (const child of Object.values(v)) walk(child);
      else if ((k === "items" || k === "additionalProperties") && typeof v === "object") walk(v);
    }
  };
  walk(CONFIG_SCHEMA);
});

test("${ENV} and ${ENV:-default} are interpolated; an unset variable is listed with its path", () => {
  const { value, missing } = interpolate({ a: "${HOST}/x", b: ["${NOPE}"], c: "${NOPE2:-http://localhost}", d: 3 }, { HOST: "http://127.0.0.1" });
  assert.deepEqual(value, { a: "http://127.0.0.1/x", b: [null], c: "http://localhost", d: 3 });
  assert.deepEqual(missing, [{ path: "b[0]", name: "NOPE" }]);
});

test("schema problems are reported together, with paths", () => {
  assert.throws(
    () => resolveConfig({ targets: { web: {} }, screens: [{ route: "/" }], extra: 1, matrix: { web: [{ size: 1440 }] } }),
    (e) => e instanceof ConfigError && /targets.web: baseUrl is required/.test(e.message) && /screens\[0\]: key is required/.test(e.message) && /unknown key extra/.test(e.message) && /size: must be string/.test(e.message),
  );
});

test("screens need a unique key and a route or discover block; sizes are WIDTHxHEIGHT", () => {
  assert.throws(() => resolveConfig(base({ screens: [{ key: "a", route: "/" }, { key: "a", route: "/b" }] })), /duplicate key a/);
  assert.throws(() => resolveConfig(base({ screens: [{ key: "a" }] })), /route or discover/);
  assert.throws(() => resolveConfig(base({ matrix: { web: [{ size: "wide" }] } })), /WIDTHxHEIGHT/);
});

test("defaults fill what the config leaves out", () => {
  const { config } = resolveConfig(base());
  assert.deepEqual(config.safety.allowHosts, ["localhost", "127.0.0.1"]);
  assert.equal(config.output.dir, "ui-audit/out");
  assert.equal(webCombos(config).length, 3);
});

test("combinations: one per size and theme, with a size class that ignores the theme", () => {
  const { config } = resolveConfig(base({ matrix: { web: [{ size: "1440x900", theme: ["light", "dark"] }, { size: "390x844" }] }, app: { locale: "tr-TR" } }));
  const combos = webCombos(config);
  assert.deepEqual(combos.map((c) => c.id), ["web-1440x900-light", "web-1440x900-dark", "web-390x844-light"]);
  assert.equal(combos[0].cls, combos[1].cls);
  assert.equal(combos[2].cls, "web:compact");
  assert.equal(combos[0].locale, "tr-TR");
});
