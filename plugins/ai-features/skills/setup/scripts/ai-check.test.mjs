// Tests for the ai-check script ai-features:setup installs, rendered as setup renders it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { apply } from "./scaffold-lib.mjs";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
const planFor = (root) => buildStackPlan(PLUGIN_ROOT, plugin, contract, root).actions;
function project(files = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-ai-check-"));
  const write = (rel, body) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof body === "string" ? body : JSON.stringify(body, null, 2));
  };
  for (const [rel, body] of Object.entries({ ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] } }, ...files })) write(rel, body);
  assert.equal(spawnSync("git", ["init", "-q", root]).status, 0);
  return { root, write };
}
const installed = project();
apply(installed.root, planFor(installed.root));
const { checkRegister, checkSource, checkWorkflow, keysInCi, run } = await import(pathToFileURL(join(installed.root, ".github/scripts/ai-check.mjs")).href);

const today = new Date("2026-12-23T12:00:00Z");
const model = { provider: "acme", id: "acme-small-1", usdPerMillionInput: 1, usdPerMillionOutput: 5, checkedOn: "2026-12-01", source: "https://acme.example/pricing" };
const feature = { purpose: "Summarises a ticket.", model: "small", maxInputBytes: 20_000, maxOutputTokens: 1000, timeoutMs: 20_000, maxCalls: 1, dailyUsd: 10, dailyUsdPerUser: 0.5, personalData: [] };
const register = (f = {}, m = {}) => ({ models: { small: { ...model, ...m } }, features: { "ticket-summary": { ...feature, ...f } } });
const rules = (found) => found.map((f) => f.rule);
const check = (r, options = {}) => checkRegister(r, { today, inventory: "| Recipients | Acme Inc. (USA) |", ...options });

test("setup installs the rule, the register and the check once, in a project that has no AI code yet", () => {
  const again = planFor(installed.root);
  assert.deepEqual(again.filter((a) => a.action !== "skip").map((a) => a.rel), []);
  const config = JSON.parse(readFileSync(join(installed.root, ".claude/ideal-agentic-env.json"), "utf8"));
  assert.deepEqual(config.verify.fast, [{ name: "ai features", run: "node .github/scripts/ai-check.mjs" }]);
  assert.deepEqual(config.verify.full, [{ name: "ai evals", run: "node .github/scripts/ai-eval.mjs" }]);
  assert.equal(config.aiFeatures.register, "ai-features.json");
  assert.deepEqual([config.aiFeatures.eval.dir, config.aiFeatures.eval.command], ["evals/ai", ""]);
  assert.equal(spawnSync(process.execPath, [".github/scripts/ai-eval.mjs"], { cwd: installed.root }).status, 0, "nothing to test yet");
  assert.match(readFileSync(join(installed.root, ".claude/rules/ai-features/ai-features.md"), "utf8"), /- "\*\*\/ai\/\*\*"/);
  assert.deepEqual(run(installed.root, { env: {}, today }).code, 0);
});

test("Claude asks before a live run, not before a replay or an estimate", () => {
  const { guardedCommands } = JSON.parse(readFileSync(join(installed.root, ".claude/ideal-agentic-env.json"), "utf8"));
  const asks = (command) => guardedCommands.some((g) => g.decision === "ask" && new RegExp(g.pattern, "i").test(command)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- the pattern of this plugin's own stack.json
  for (const live of ["node .github/scripts/ai-eval.mjs --live --max-usd 1", "node ./.github/scripts/ai-eval.mjs --feature x --max-usd 1 --live"]) assert.ok(asks(live), live);
  for (const free of ["node .github/scripts/ai-eval.mjs", "node .github/scripts/ai-eval.mjs --estimate"]) assert.ok(!asks(free), free);
});

test("a project with 0.1.0 gets the eval settings, and keeps its own", () => {
  const { root } = project({ ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] }, aiFeatures: { register: "x.json", eval: { command: "npm run evals" } } } });
  apply(root, planFor(root));
  const { aiFeatures } = JSON.parse(readFileSync(join(root, ".claude/ideal-agentic-env.json"), "utf8"));
  assert.deepEqual([aiFeatures.register, aiFeatures.eval.command, aiFeatures.eval.dir], ["x.json", "npm run evals", "evals/ai"]);
});

test("a complete register passes", () => {
  assert.deepEqual(check(register()), []);
  assert.deepEqual(check(register({ personalData: ["contact"], maxCalls: 4, tools: { find: { effect: "read" }, cancel: { effect: "write", approval: "user" } } })), []);
  assert.deepEqual(check({ models: {}, features: {} }), []);
  assert.deepEqual(check(register({}, { usdPerMillionInput: 0, usdPerMillionOutput: 0 })), [], "a model the project hosts");
});

test("every limit is needed, and must be possible", () => {
  for (const key of ["maxInputBytes", "maxOutputTokens", "timeoutMs", "maxCalls", "dailyUsd", "dailyUsdPerUser"])
    for (const bad of [undefined, 0, -1, "100", null, Infinity]) assert.ok(rules(check(register({ [key]: bad }))).includes("limit"), `${key} ${bad}`);
  assert.deepEqual(rules(check(register({ dailyUsdPerUser: 11 }))), ["limit"], "more than everybody together");
  assert.deepEqual(rules(check(register({ maxOutputTokens: 200_000 }))), ["limit"], "one call costs more than a user's day");
});

test("a model has an exact id, a price and the page it was read on", () => {
  for (const bad of [{ id: "<exact id>" }, { id: "" }, { provider: "" }, { usdPerMillionInput: undefined }, { usdPerMillionOutput: -1 }, { source: "the website" }, { checkedOn: "yesterday" }, { checkedOn: "2027-01-05" }]) assert.deepEqual(rules(check(register({}, bad))), ["model"], JSON.stringify(bad));
  assert.deepEqual(rules(check(register({ model: "large" }))), ["model"]);
  assert.deepEqual(check(register({}, { checkedOn: "2026-09-01" })).map((f) => [f.rule, f.level]), [["stale-price", "warning"]]);
});

test("a tool with an effect needs the user, or a reason", () => {
  const tool = (t) => rules(check(register({ tools: { cancel: t } })));
  for (const bad of [{ effect: "write" }, { effect: "write", approval: "model" }, { effect: "write", approval: "none" }, { effect: "write", approval: "none", reason: "it is fine" }, { effect: "delete", approval: "user" }, "write", {}]) assert.deepEqual(tool(bad), ["tool"], JSON.stringify(bad));
  assert.deepEqual(tool({ effect: "write", approval: "none", reason: "Adds a label that the user can remove; at most ten a day" }), []);
  assert.deepEqual(rules(check(register({ tools: ["cancel"] }))), ["tool"]);
});

test("personal data goes only to a provider of the data inventory", () => {
  assert.deepEqual(rules(check(register({ personalData: undefined }))), ["personal-data"]);
  assert.deepEqual(rules(check(register({ personalData: ["contact"] }), { inventory: null })), ["personal-data"]);
  assert.deepEqual(rules(check(register({ personalData: ["contact"] }), { inventory: "| Recipients | hosting |" })), ["personal-data"]);
  assert.deepEqual(check(register(), { inventory: null }), []);
});

const LIMITS = "\nconst options = { max_tokens: limits.maxOutputTokens, timeout: limits.timeoutMs };";
test("provider code is found in every language, and allowed only in its folder with both limits", () => {
  const calls = [
    'import Anthropic from "@anthropic-ai/sdk";',
    'import OpenAI from "openai";',
    'import { generateText } from "ai";',
    'import { openai } from "@ai-sdk/openai";',
    'const { GoogleGenAI } = require("@google/genai");',
    'const sdk = await import("openai/client");',
    '} from "@langchain/core/messages";',
    "using OpenAI.Chat;",
    "global using Microsoft.Extensions.AI;",
    "import com.anthropic.client.AnthropicClient;",
    "import org.springframework.ai.chat.client.ChatClient;",
    "from openai import OpenAI",
    "import anthropic",
    'await fetch("https://api.openai.com/v1/responses", { method: "POST" });',
  ];
  for (const line of calls) {
    assert.deepEqual(rules(checkSource(line)), ["outside-provider"], line);
    assert.deepEqual(rules(checkSource(line + LIMITS, { provider: true })), [], line);
    assert.deepEqual(rules(checkSource(line, { provider: true })), ["no-output-limit", "no-time-limit"], line);
  }
  for (const line of ['import { x } from "./ai";', 'import { chat } from "../openai/panel";', 'import type { Message } from "@anthropic-ai/sdk";', 'import type {\n  Message,\n  Tool,\n} from "openai";', "using OpenAIre;", "// import OpenAI from \"openai\";", 'import { ai } from "main";', "const aim = 1;"]) assert.deepEqual(checkSource(line), [], line);
  assert.deepEqual(rules(checkSource('import {\n  Message,\n} from "openai";')), ["outside-provider"]);
  assert.deepEqual(rules(checkSource('import OpenAI from "openai";\n// TODO: max_tokens and timeout', { provider: true })), ["no-output-limit", "no-time-limit"], "a comment is not a limit");
});

test("an answer does not become code, HTML or SQL in the AI folders", () => {
  for (const line of ["eval(answer.text)", "const f = new Function(answer)", 'import { spawn } from "node:child_process";', "Process.Start(answer);", "return <div dangerouslySetInnerHTML={{ __html: answer }} />;", "box.innerHTML = answer;", '<p v-html="answer"></p>', "{@html answer}", "@Html.Raw(answer)", "await prisma.$queryRawUnsafe(answer);", "db.Orders.FromSqlRaw(answer)", "import subprocess"]) {
    assert.deepEqual(rules(checkSource(line, { ai: true })), ["answer-sink"], line);
    assert.deepEqual(checkSource(line), [], `${line} outside the AI folders`);
  }
  for (const line of ["const m = /x/.exec(text);", "retrieval(x)", "if (box.innerHTML === x) {}", "await db.query('select 1', [id]);"]) assert.deepEqual(checkSource(line, { ai: true }), [], line);
});

test("keys for a browser are found; model ids outside the register are a warning", () => {
  for (const line of ["NEXT_PUBLIC_OPENAI_API_KEY=", "import.meta.env.VITE_ANTHROPIC_API_KEY", "process.env.EXPO_PUBLIC_AI_KEY", "new OpenAI({ dangerouslyAllowBrowser: true })"]) assert.deepEqual(rules(checkSource(line)), ["key-in-browser"], line);
  for (const line of ["NEXT_PUBLIC_API_URL=", "OPENAI_API_KEY=", "VITE_MAIL_KEY", "NEXT_PUBLIC_AI_ENABLED", "VITE_AIRTABLE_API_KEY"]) assert.deepEqual(checkSource(line), [], line);
  for (const id of ["claude-sonnet-9-9", "gpt-9.1-mini", "gemini-9-flash", "us.anthropic.claude-opus-9-9"]) assert.deepEqual(checkSource(`model: "${id}"`).map((f) => [f.rule, f.level]), [["model-id", "warning"]], id);
  assert.deepEqual(checkSource('const name = "claude-code"; const t = "gpt-partition";'), []);
});

test("a finding is accepted with its rule and a reason, on the line or above it", () => {
  const line = 'import OpenAI from "openai";';
  assert.deepEqual(checkSource(`${line} // ai-check: allow outside-provider one-off import script, run by hand`), []);
  assert.deepEqual(checkSource(`// ai-check: allow outside-provider one-off import script, run by hand\n${line}`), []);
  for (const comment of ["ai-check: allow outside-provider", "ai-check: allow outside-provider ok", "ai-check: allow answer-sink one-off import script, run by hand"]) assert.deepEqual(rules(checkSource(`// ${comment}\n${line}`)), ["outside-provider"], comment);
});

const workflow = (on, step) => `name: ci\n${on}\n\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n${step}\n`;
const env = (line) => `      - run: npm test\n        env:\n          ${line}`;
test("a workflow that starts by itself holds no provider key", () => {
  const key = env("ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}");
  for (const on of ["on:\n  pull_request:\n  push:\n    branches: [main]", "on: [push]", '"on":\n  schedule:\n    - cron: "0 0 * * *"', "on:\n  workflow_call:"]) assert.deepEqual(rules(checkWorkflow(workflow(on, key))), ["key-in-ci"], on);
  assert.deepEqual(checkWorkflow(workflow("on:\n  workflow_dispatch: # not on push", key)), []);
  const auto = "on:\n  pull_request:";
  for (const bad of [env("AI_KEY: ${{ secrets.OPENAI_KEY }}"), '      - run: OPENAI_API_KEY="${{ secrets.OPENAI_API_KEY }}" npm test']) assert.deepEqual(rules(checkWorkflow(workflow(auto, bad))), ["key-in-ci"], bad);
  for (const good of [env("OPENAI_API_KEY: test"), env("DATABASE_URL: ${{ secrets.DATABASE_URL }}"), "      - uses: acme/review-action@v1\n        with:\n          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}", env("# ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}")]) assert.deepEqual(checkWorkflow(workflow(auto, good)), [], good);
});

test("a CI job that holds a key is stopped, a person's machine and a manual run are not", () => {
  const key = "k".repeat(40);
  assert.deepEqual(keysInCi({ CI: "true", OPENAI_API_KEY: key }), ["OPENAI_API_KEY"]);
  assert.deepEqual(keysInCi({ CI: "true", OPENAI_API_KEY: "test" }), []);
  assert.deepEqual(keysInCi({ OPENAI_API_KEY: key }), []);
  assert.deepEqual(keysInCi({ CI: "true", GITHUB_EVENT_NAME: "workflow_dispatch", OPENAI_API_KEY: key }), []);
});

test("the whole project: files git ignores and packages are left out, the settings are used", () => {
  const caller = `import OpenAI from "openai";${LIMITS}`;
  const { root, write } = project({ ".gitignore": "ignored/\n", "ignored/a.ts": caller, "node_modules/x/a.js": caller, "docs/a.md": caller, "src/ai/provider/openai.ts": caller });
  let result = run(root, { env: {}, today });
  assert.equal(result.code, 1);
  assert.match(result.lines[0], /ai-features\.json: \[register\] 1 file\(s\) call a model provider/);
  write("ai-features.json", register());
  assert.equal(run(root, { env: {}, today }).code, 0);
  write("src/orders/total.ts", 'import OpenAI from "openai";');
  result = run(root, { env: {}, today });
  assert.deepEqual([result.code, result.lines[0].split(" [")[0]], [1, "error   src/orders/total.ts:1:"]);
  write(".claude/ideal-agentic-env.json", { aiFeatures: { register: ["ai-features.json", "worker/ai-features.json"], providerPaths: ["src/**"] } });
  write("worker/ai-features.json", "{");
  result = run(root, { env: {}, today });
  assert.match(result.lines.join("\n"), /worker\/ai-features\.json: \[register\] not valid JSON/);
  assert.match(result.lines.join("\n"), /total\.ts:1: \[no-output-limit\]/);
  assert.equal(run(mkdtempSync(join(tmpdir(), "iae-no-git-")), { env: {} }).code, 2);
});
