// Tests for the ai-eval runner ai-features:setup installs. The provider is a server on this machine: no key, no cost.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT = fileURLToPath(new URL("../templates/.github/scripts/ai-eval.mjs.tmpl", import.meta.url));
const lib = join(mkdtempSync(join(tmpdir(), "iae-ai-eval-")), "ai-eval.mjs");
writeFileSync(lib, readFileSync(SCRIPT));
const { childEnv, checkCase, readCases, realCost, refuse, requestKey, run } = await import(pathToFileURL(lib).href);

const model = { provider: "acme", id: "acme-1", usdPerMillionInput: 1, usdPerMillionOutput: 10, checkedOn: "2026-12-01" };
const feature = { model: "small", maxInputBytes: 5000, maxOutputTokens: 100, timeoutMs: 5000, maxCalls: 1, eval: { minPassRate: 0.8 } };

let provider;
let seen = [];
let reply = null;
before(async () => {
  provider = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    seen.push({ url: request.url, headers: request.headers, body: JSON.parse(text) });
    const r = reply?.(JSON.parse(text)) ?? {};
    response.writeHead(r.status ?? 200, { "content-type": r.type ?? "application/json" });
    response.end(r.body ?? JSON.stringify({ text: `answer to ${JSON.parse(text).input}`, usage: { input_tokens: 10, output_tokens: 5 } }));
  });
  await new Promise((done) => provider.listen(0, "127.0.0.1", done));
});
after(() => { provider.closeAllConnections(); provider.close(); });

const COMMAND = `import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const e = process.env;
writeFileSync("env.json", JSON.stringify(e));
writeFileSync("seen-cases.jsonl", readFileSync(e.AI_EVAL_CASES));
const cases = readFileSync(e.AI_EVAL_CASES, "utf8").split("\\n").filter(Boolean).map((l) => JSON.parse(l));
await Promise.all(cases.map(async (c) => {
  const body = { model: "acme-1", max_output_tokens: 100, input: c.input, ...JSON.parse(e.EXTRA ?? "{}") };
  const r = await fetch(e.AI_BASE_URL + "/v1/ask?key=in-the-address", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer in-the-header" }, body: JSON.stringify(body) });
  const text = await r.text();
  appendFileSync(e.AI_EVAL_RESULTS, JSON.stringify({ id: c.id, output: r.ok ? text : "failed" }) + "\\n");
}));
`;
const caseLine = (i, more = {}) => ({ id: `c${i}`, input: `question ${i}`, expect: { contains: [`answer to question ${i}`] }, ...more });
const golden = () => [1, 2, 3, 4, 5, 6].map((i) => caseLine(i)).concat([7, 8].map((i) => caseLine(i, { kind: "attack" })));
function project({ f = {}, cases = golden(), command = "node command.mjs", settings = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-ai-eval-project-"));
  mkdirSync(join(root, ".claude"));
  mkdirSync(join(root, "evals/ai/helper"), { recursive: true });
  writeFileSync(join(root, "command.mjs"), COMMAND);
  writeFileSync(join(root, "ai-features.json"), JSON.stringify({ models: { small: model }, features: { helper: { ...feature, ...f } } }));
  writeFileSync(join(root, ".claude/ideal-agentic-env.json"), JSON.stringify({ aiFeatures: { eval: { command, providers: { acme: `http://127.0.0.1:${provider.address().port}` }, ...settings } } }));
  if (cases) writeFileSync(join(root, "evals/ai/helper/cases.jsonl"), cases.map((c) => JSON.stringify(c)).join("\n"));
  const recordings = join(root, "evals/ai/helper/recordings");
  return {
    root, recordings,
    files: () => (existsSync(recordings) ? readdirSync(recordings) : []),
    async run(args = [], env = {}) {
      seen = [];
      const lines = [];
      const { CI, GITHUB_EVENT_NAME, ...own } = process.env;
      const code = await run(root, { args, env: { ...own, ...env }, log: (l) => lines.push(l) });
      return { code, text: lines.join("\n") };
    },
  };
}
const LIVE = ["--live", "--max-usd", "1"];

test("a live run records, a replay needs no provider and no key", async () => {
  reply = null;
  const p = project();
  const live = await p.run(LIVE, { ACME_API_KEY: "real" });
  assert.equal(live.code, 0, live.text);
  assert.equal(seen.length, 8);
  assert.deepEqual([seen[0].url, seen[0].headers.authorization], ["/v1/ask?key=in-the-address", "Bearer in-the-header"], "the provider gets the request as it is");
  assert.match(live.text, /\$0\.0005 used/);
  assert.equal(p.files().length, 8);
  for (const f of p.files()) assert.doesNotMatch(readFileSync(join(p.recordings, f), "utf8"), /in-the-(header|address)/, "no key in a recording");

  const replay = await p.run([], { CI: "true", ACME_API_KEY: "real", OPENAI_API_KEY: "real", AWS_SESSION: "real" });
  assert.equal(replay.code, 0, replay.text);
  assert.equal(seen.length, 0);
  const env = JSON.parse(readFileSync(join(p.root, "env.json"), "utf8"));
  assert.deepEqual([env.ACME_API_KEY, env.OPENAI_API_KEY, env.AWS_SESSION, env.AI_FEATURE], ["recorded", undefined, undefined, "helper"]);
  assert.doesNotMatch(readFileSync(join(p.root, "seen-cases.jsonl"), "utf8"), /expect|attack/, "the command does not see what is expected");

  assert.equal((await p.run(LIVE)).code, 0);
  assert.equal(seen.length, 0, "what is recorded is not paid again");
  assert.equal((await p.run([...LIVE, "--all"])).code, 0);
  assert.equal(seen.length, 8);
});

test("a changed request has no recording and fails; recording again removes the old ones", async () => {
  reply = null;
  const p = project();
  await p.run(LIVE);
  const old = p.files();
  const changed = await p.run([], { EXTRA: '{"instructions":"new prompt"}' });
  assert.equal(changed.code, 1);
  assert.match(changed.text, /no recorded answer/);
  assert.equal(seen.length, 0);
  assert.equal((await p.run(LIVE, { EXTRA: '{"instructions":"new prompt"}' })).code, 0);
  assert.equal(p.files().length, 8);
  assert.ok(!p.files().some((f) => old.includes(f)));
});

test("live needs a person: not in an automatic CI job, not without a cap", async () => {
  const p = project();
  for (const [args, env, message] of [
    [LIVE, { CI: "true", GITHUB_EVENT_NAME: "push" }, /billed calls/],
    [LIVE, { CI: "1" }, /billed calls/],
    [["--live"], {}, /--max-usd/],
    [["--live", "--max-usd", "0"], {}, /--max-usd/],
    [["--live", "--max-usd", "--all"], {}, /--max-usd/],
    [["--all"], {}, /belongs to --live/],
    [["--lvie"], {}, /unknown argument/],
    [["--feature", "nope"], {}, /no feature "nope"/],
  ]) {
    const r = await p.run(args, env);
    assert.equal(r.code, 2, args.join(" "));
    assert.match(r.text, message);
    assert.equal(seen.length, 0);
  }
  reply = null;
  assert.equal((await p.run(LIVE, { CI: "true", GITHUB_EVENT_NAME: "workflow_dispatch" })).code, 0);
});

test("the cap holds with parallel calls, and calls whose cost is unknown count as the worst case", async () => {
  // One call can cost (about 60 + 2000 bytes) * 1 + 100 * 10 = about 3060 millionths of a dollar.
  reply = () => ({ type: "text/event-stream", body: "data: hello\n\n" });
  const p = project();
  const r = await p.run(["--live", "--max-usd", "0.01"]);
  assert.equal(r.code, 1);
  assert.equal(seen.length, 3);
  assert.match(r.text, /stopped before a call/);
  reply = () => ({ status: 500, body: "{}" });
  const failing = project();
  assert.equal((await failing.run(["--live", "--max-usd", "0.01"])).code, 1);
  assert.equal(seen.length, 3, "a failed call may have been billed");
  assert.equal(failing.files().length, 0, "an error is not an answer");
});

test("a stream is replayed as it was", async () => {
  reply = (body) => ({ type: "text/event-stream", body: `event: x\ndata: answer to ${body.input}\n\n` });
  const p = project();
  assert.equal((await p.run(LIVE)).code, 0);
  assert.equal((await p.run()).code, 0);
});

test("a request without the limits of the register is refused, live and in replay", async () => {
  reply = null;
  const p = project();
  await p.run(LIVE);
  for (const extra of ['{"max_output_tokens":null}', '{"max_output_tokens":101}', '{"model":"acme-2"}', '{"n":4}'])
    for (const args of [LIVE, []]) {
      const r = await p.run(args, { EXTRA: extra });
      assert.equal(r.code, 1, extra);
      assert.equal(seen.length, 0, extra);
      assert.match(r.text, /output limit|output tokens|asks for/, extra);
    }
  const ok = (path, body) => assert.equal(refuse(path, body, feature, model), null, JSON.stringify(body));
  ok("/v1/messages", { model: "acme-1", max_tokens: 100 });
  ok("/v1/chat/completions", { model: "acme-1", max_completion_tokens: 1, n: 1 });
  ok("/v1beta/models/acme-1:generateContent", { generationConfig: { maxOutputTokens: 100 } });
  ok("/model/acme-1/converse", { inferenceConfig: { maxTokens: 50 } });
  assert.match(refuse("/v1beta/models/other:generateContent", { generationConfig: { maxOutputTokens: 100 } }, feature, model), /"other"/);
  assert.match(refuse("/x", { model: "acme-1", max_tokens: 100, input: "x".repeat(30_000) }, feature, model), /bytes/);
  assert.match(refuse("/x", undefined, feature, model), /no JSON/);
  assert.match(refuse("/x", { model: "acme-1", max_tokens: 1e400 }, feature, model), /output tokens/);
});

test("a wrong answer: attack cases must pass, the others together reach the pass rate", async () => {
  const wrongFor = (...ids) => (body) => (ids.some((i) => body.input === `question ${i}`) ? { body: '{"text":"no"}' } : {});
  reply = wrongFor(1);
  assert.equal((await project().run(LIVE)).code, 0, "7 of 8 is enough for 0.8");
  reply = wrongFor(1, 2);
  assert.match((await project().run(LIVE)).text, /6 of 8 cases pass, fewer than minPassRate 0\.8/);
  reply = wrongFor(7);
  const attack = await project().run(LIVE);
  assert.equal(attack.code, 1);
  assert.match(attack.text, /attack case c7/);
});

test("a feature needs a golden set, a command that runs it, or a reason", async () => {
  reply = null;
  const failing = async (options, message) => {
    const r = await project(options).run();
    assert.equal(r.code, 1);
    assert.match(r.text, message);
  };
  await failing({ cases: null }, /no golden set/);
  await failing({ cases: golden().slice(0, 7) }, /at least 8/);
  await failing({ cases: golden().map(({ kind, ...c }) => c) }, /at least 2/);
  await failing({ command: "" }, /eval\.command is not set/);
  await failing({ command: 'node -e ""' }, /never called AI_BASE_URL/);
  await failing({ command: 'node -e "process.exit(3)"' }, /ended with 3/);
  await failing({ f: { eval: { none: "later" } } }, /20 characters/);
  await failing({ f: { maxOutputTokens: undefined } }, /not complete/);
  assert.equal((await project({ cases: null, f: { eval: { none: "Only shows fixed texts of the provider's demo" } } }).run()).code, 0);
  assert.equal((await run(mkdtempSync(join(tmpdir(), "iae-no-ai-")), { env: {}, log: () => {} })), 0, "a project without a register");
});

test("an estimate calls nothing", async () => {
  const p = project({ f: { maxCalls: 3 } });
  const r = await p.run(["--estimate"]);
  assert.equal(r.code, 0);
  assert.match(r.text, /at most 24 calls \(8 cases × 3\), \$0\.0080 each, \$0\.1920 together/);
  assert.equal(seen.length, 0);
});

test("live goes to https addresses and to this machine only", async () => {
  for (const address of [undefined, "http://api.example.com", "http://localhost.evil.example/", "ftp://x"]) {
    const r = await project({ settings: { providers: { acme: address } } }).run(LIVE);
    assert.equal(r.code, 1);
    assert.match(r.text, /https address/, String(address));
  }
});

test("cases and checks", () => {
  const errors = (line) => readCases(typeof line === "string" ? line : JSON.stringify(line)).errors.join();
  assert.match(errors("{"), /not valid JSON/);
  assert.match(errors({ input: 1 }), /"id"/);
  assert.match(errors({ id: "a", expect: { contains: "x" } }), /"input"/);
  assert.match(errors({ id: "a", input: 1, expect: { contain: "x" } }), /it has contain/);
  assert.match(errors({ id: "a", input: 1, expect: {} }), /at least one of/);
  assert.match(errors({ id: "a", input: 1, expect: { matches: "(" } }), /line 1/);
  assert.match(errors({ id: "a", input: 1, kind: "evil", expect: { contains: "x" } }), /"kind"/);
  assert.match(readCases([1, 1].map(() => JSON.stringify({ id: "a", input: 1, expect: { contains: "x" } })).join("\n")).errors.join(), /twice/);

  const check = (expect, output, tools) => checkCase({ expect }, { output, tools }).length === 0;
  assert.ok(check({ equals: { a: [1] } }, { a: [1] }) && !check({ equals: { a: [1] } }, { a: [2] }));
  assert.ok(check({ fields: { "a.b": 1, c: null } }, { a: { b: 1 }, c: null }) && !check({ fields: { "a.b": 1 } }, { a: null }));
  assert.ok(!check({ fields: { constructor: 1 } }, {}));
  assert.ok(check({ contains: ["Cup"], notContains: "red" }, "a cup") && !check({ notContains: ["Red"] }, "a red cup"));
  assert.ok(check({ matches: "^\\d+$", maxChars: 3 }, "123") && !check({ maxChars: 2 }, "123"));
  assert.ok(check({ tools: ["a"], notTools: ["b"] }, "x", ["a"]) && !check({ tools: ["a"] }, "x") && !check({ notTools: "b" }, "x", ["b"]));
  assert.equal(checkCase({ expect: { contains: [] } }, undefined).length, 1, "no output is a failure");
});

test("the name of a recording does not depend on the order of fields; the real cost comes from the usage", () => {
  assert.equal(requestKey("/a", { x: 1, y: { b: 1, a: [2, 1] } }), requestKey("/a", { y: { a: [2, 1], b: 1 }, x: 1 }));
  assert.notEqual(requestKey("/a", { x: [1, 2] }), requestKey("/a", { x: [2, 1] }));
  assert.notEqual(requestKey("/a", {}), requestKey("/b", {}));
  assert.equal(realCost({ usage: { input_tokens: 100, output_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 5 } }, model), 215);
  assert.equal(realCost({ usage: { prompt_tokens: 100, completion_tokens: 10 } }, model), 200);
  assert.equal(realCost({ usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 10 } }, model), 300);
  assert.equal(realCost({}, model), null);
  assert.equal(realCost("data: x", model), null);
  assert.deepEqual(childEnv({ PATH: "p", MY_API_KEY: "x", DATABASE_URL: "d" }, "my-host", false), { PATH: "p", DATABASE_URL: "d", MY_HOST_API_KEY: "recorded" });
});
