// shared/contract-check.mjs.tmpl, the API contract check that stack-node, stack-dotnet and stack-java-spring install.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const copy = join(mkdtempSync(join(tmpdir(), "iae-contract-")), "contract-check.mjs");
copyFileSync(join(REPO, "shared/contract-check.mjs.tmpl"), copy);
const { compareDocuments, run } = await import(pathToFileURL(copy).href);

const json = (schema) => ({ content: { "application/json": { schema } } });
const LOAN = { type: "object", required: ["id"], properties: { id: { type: "string" }, note: { type: "string" }, state: { type: "string", enum: ["open", "closed"] } } };
const NEW_LOAN = { type: "object", required: ["item"], properties: { item: { type: "string", maxLength: 50 }, kind: { type: "string", enum: ["a", "b"] } } };
const doc = () =>
  structuredClone({
    openapi: "3.1.0",
    info: { title: "t", version: "1" },
    paths: {
      "/loans/{id}": { get: { parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }, { name: "limit", in: "query", schema: { type: "integer", maximum: 100 } }], responses: { 200: json({ $ref: "#/components/schemas/Loan" }), 404: {} } } },
      "/loans": { post: { requestBody: json({ $ref: "#/components/schemas/NewLoan" }), responses: { 201: json({ $ref: "#/components/schemas/Loan" }) } } },
    },
    components: { schemas: { Loan: LOAN, NewLoan: NEW_LOAN } },
  });
/** Ids of the breaking changes after `edit` changes a copy of the document (and `from` the old one). */
const breaks = (edit, from = () => {}, opts) => {
  const base = doc();
  from(base);
  const next = structuredClone(base);
  edit(next);
  return compareDocuments(base, next, opts).breaking.map((b) => b.id);
};
const loan = (d) => d.components.schemas.Loan;
const newLoan = (d) => d.components.schemas.NewLoan;
const get = (d) => d.paths["/loans/{id}"].get;
const post = (d) => d.paths["/loans"].post;

test("compatible changes pass", () => {
  assert.deepEqual(breaks(() => {}), []);
  assert.deepEqual(breaks((d) => (loan(d).properties.extra = { type: "string" })), [], "a new response property");
  assert.deepEqual(breaks((d) => (newLoan(d).properties.extra = { type: "string" })), [], "a new optional request property");
  assert.deepEqual(breaks((d) => (newLoan(d).required = [])), [], "a request property became optional");
  assert.deepEqual(breaks((d) => loan(d).required.push("note")), [], "a response property became required");
  assert.deepEqual(breaks((d) => newLoan(d).properties.kind.enum.push("c")), []);
  assert.deepEqual(breaks((d) => (newLoan(d).properties.item.maxLength = 80)), []);
  assert.deepEqual(breaks((d) => (d.paths["/items"] = { get: { responses: { 200: {} } } })), []);
  assert.deepEqual(breaks((d) => get(d).parameters.push({ name: "q", in: "query", schema: { type: "string" } })), []);
  assert.deepEqual(breaks((d) => { d.paths["/loans/{loanId}"] = d.paths["/loans/{id}"]; delete d.paths["/loans/{id}"]; get2(d).parameters[0].name = "loanId"; }), [], "a path parameter's name is not part of the URL");
  function get2(d) { return d.paths["/loans/{loanId}"].get; }
});

test("removed operations, statuses and media types break; a sunset operation may go", () => {
  assert.deepEqual(breaks((d) => delete d.paths["/loans"]), ["operation-removed POST /loans"]);
  assert.deepEqual(breaks((d) => delete post(d).responses[201]), ["response-removed POST /loans 201"]);
  assert.deepEqual(breaks((d) => delete get(d).responses[404]), []);
  assert.deepEqual(breaks((d) => (get(d).responses[200].content = { "text/plain": {} })), ["media-type-removed GET /loans/{id} 200 application/json"]);
  const today = new Date("2027-01-10");
  const sunset = (date) => (d) => Object.assign(post(d), { deprecated: true, "x-sunset": date });
  assert.deepEqual(breaks((d) => delete d.paths["/loans"], sunset("2027-01-01"), { today }), []);
  assert.deepEqual(breaks((d) => delete d.paths["/loans"], sunset("2027-02-01"), { today }).length, 1);
  assert.deepEqual(breaks((d) => delete d.paths["/loans"], (d) => (post(d).deprecated = true), { today }).length, 1, "deprecated without a date");
});

test("responses: a client must still find what it reads", () => {
  assert.deepEqual(breaks((d) => delete loan(d).properties.note), ["property-removed GET /loans/{id} 200.note", "property-removed POST /loans 201.note"]);
  assert.deepEqual(breaks((d) => (loan(d).required = [])).length, 2);
  assert.deepEqual(breaks((d) => (loan(d).properties.id.type = "integer")).map((x) => x.split(" ")[0]), ["type-changed", "type-changed"]);
  assert.deepEqual(breaks((d) => (loan(d).properties.note.type = ["string", "null"])).length, 2, "it may be null now");
  assert.deepEqual(breaks((d) => (loan(d).properties.note = { anyOf: [{ type: "string" }, { type: "null" }] })).length, 2, "null through anyOf");
  assert.deepEqual(breaks((d) => (loan(d).properties.note.nullable = true)).length, 2, "null as in OpenAPI 3.0");
  assert.deepEqual(breaks((d) => (loan(d).properties.note = { type: "string" }), (d) => (loan(d).properties.note = { type: ["string", "null"] })), [], "never null any more");
  const { breaking, notes } = (() => { const n = doc(); loan(n).properties.state.enum.push("lost"); return compareDocuments(doc(), n); })();
  assert.deepEqual(breaking, []);
  assert.match(notes.join(), /default case/);
});

test("requests: what a client sends today must still be accepted", () => {
  const at = "POST /loans request";
  assert.deepEqual(breaks((d) => newLoan(d).required.push("kind")), [`property-required ${at}.kind`]);
  assert.deepEqual(breaks((d) => { newLoan(d).properties.due = { type: "string" }; newLoan(d).required.push("due"); }), [`property-required ${at}.due`]);
  assert.deepEqual(breaks((d) => { newLoan(d).properties.due = { type: "string", default: "x" }; newLoan(d).required.push("due"); }), []);
  assert.deepEqual(breaks((d) => (newLoan(d).properties.kind.enum = ["a"])), [`enum-value-removed ${at}.kind "b"`]);
  assert.deepEqual(breaks((d) => (newLoan(d).properties.item.enum = ["x"])), [`enum-added ${at}.item`]);
  assert.deepEqual(breaks((d) => (newLoan(d).properties.item.maxLength = 20)), [`limit-tightened ${at}.item maxLength`]);
  assert.deepEqual(breaks((d) => (newLoan(d).properties.item.minLength = 1)), [`limit-tightened ${at}.item minLength`]);
  assert.deepEqual(breaks((d) => (newLoan(d).properties.item.pattern = "^a")), [`pattern-changed ${at}.item`]);
  assert.deepEqual(breaks((d) => delete newLoan(d).properties.kind), []);
  assert.deepEqual(breaks((d) => { delete newLoan(d).properties.kind; newLoan(d).additionalProperties = false; }), [`property-removed ${at}.kind`]);
  assert.deepEqual(breaks((d) => (post(d).requestBody.required = true)), [`body-required ${at}`]);
  assert.deepEqual(breaks((d) => (get(d).parameters[1].required = true)), ["parameter-required GET /loans/{id} query limit"]);
  assert.deepEqual(breaks((d) => (get(d).parameters[1].schema.maximum = 50)), ["limit-tightened GET /loans/{id} query limit maximum"]);
  assert.deepEqual(breaks((d) => (get(d).parameters[1].schema.type = "number")), [], "an integer is a number");
});

test("sign-in: new demands break, more ways to sign in do not", () => {
  const secure = (...alts) => (d) => (d.security = alts);
  assert.deepEqual(breaks(secure({ bearer: [] })).length, 2);
  assert.deepEqual(breaks(secure({ bearer: [] }, { key: [] }), secure({ bearer: [] })), []);
  assert.deepEqual(breaks(secure({ key: [] }), secure({ bearer: [] })).length, 2);
  assert.deepEqual(breaks(secure({ bearer: ["admin"] }), secure({ bearer: ["read"] })).length, 2);
  assert.deepEqual(breaks((d) => (d.security = []), secure({ bearer: [] })), []);
});

test("allOf, variants and recursive schemas", () => {
  const split = (d) => (d.components.schemas.Loan = { allOf: [{ type: "object", required: ["id"], properties: { id: { type: "string" } } }, { properties: { note: { type: "string" }, state: LOAN.properties.state } }] });
  assert.deepEqual(breaks(split), [], "the same shape written with allOf");
  const ref = (n) => ({ $ref: `#/components/schemas/${n}` });
  const either = (d) => { d.components.schemas.Gift = { type: "object", properties: { from: { type: "string" } } }; };
  const answer = (schema) => (d) => { either(d); get(d).responses[200] = json(schema); };
  const send = (schema) => (d) => { either(d); post(d).requestBody = json(schema); };
  assert.deepEqual(breaks(answer({ oneOf: [ref("Loan"), ref("Gift")] }), either), ["variant-changed GET /loans/{id} 200 #/components/schemas/Gift"]);
  assert.deepEqual(breaks(send({ oneOf: [ref("NewLoan"), ref("Gift")] }), either), []);
  assert.deepEqual(breaks(send(ref("NewLoan")), send({ oneOf: [ref("NewLoan"), ref("Gift")] })), ["variant-changed POST /loans request #/components/schemas/Gift"]);
  const tree = (d) => (loan(d).properties.parent = ref("Loan"));
  assert.deepEqual(breaks((d) => delete loan(d).properties.note, tree).length, 2, "recursion ends");
});

// ---------- run() in a repository ----------

const GIT = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
const git = (cwd, ...a) => { const r = spawnSync("git", [...GIT, ...a], { cwd, encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr); };
const put = (root, rel, v) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), typeof v === "string" ? v : `${JSON.stringify(v, null, 2)}\n`); };
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-contract-repo-"));
  git(root, "init", "-q", "-b", "main");
  for (const [rel, v] of Object.entries(files)) put(root, rel, v);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "base");
  git(root, "switch", "-q", "-c", "feat/x");
  return root;
}
const LOCAL = { ...process.env, GITHUB_ACTIONS: "", GITHUB_BASE_REF: "", GITHUB_EVENT_NAME: "" };
const settings = (apiContract) => ({ apiContract });
const out = (r) => r.lines.join("\n");

test("run: a break fails with an id, and an acceptance with a reason passes until it expires", () => {
  const root = repo({ "apps/api/openapi.json": doc() });
  assert.equal(run(root, { env: LOCAL }).code, 0);
  const next = doc();
  delete next.paths["/loans"];
  put(root, "apps/api/openapi.json", next);
  const r = run(root, { env: LOCAL });
  assert.equal(r.code, 1);
  assert.match(out(r), /\[operation-removed POST \/loans\]/);
  const accept = [{ change: "operation-removed POST /loans", reason: "never released", until: "2027-01-31" }];
  put(root, ".claude/ideal-agentic-env.json", settings({ accept }));
  assert.equal(run(root, { env: LOCAL, today: new Date("2027-01-01") }).code, 0);
  assert.equal(run(root, { env: LOCAL, today: new Date("2027-03-01") }).code, 1);
  put(root, ".claude/ideal-agentic-env.json", settings({ accept: [{ change: accept[0].change }] }));
  assert.equal(run(root, { env: LOCAL }).code, 1, "an acceptance needs a reason");
});

test("run: a deleted, invalid, Swagger 2.0 or missing listed document fails; no document at all is said loudly", () => {
  const root = repo({ "openapi.json": doc() });
  rmSync(join(root, "openapi.json"));
  assert.match(out(run(root, { env: LOCAL })), /error .*the contract is gone/);
  put(root, "openapi.json", "{");
  assert.match(out(run(root, { env: LOCAL })), /not valid JSON/);
  put(root, "openapi.json", { swagger: "2.0" });
  assert.match(out(run(root, { env: LOCAL })), /Swagger 2\.0/);
  const none = repo({ "a.txt": "a" });
  assert.deepEqual([run(none, { env: LOCAL }).code, /NOTHING CHECKED/.test(out(run(none, { env: LOCAL })))], [0, true]);
  put(none, ".claude/ideal-agentic-env.json", settings({ documents: ["api/contract.json"] }));
  assert.equal(run(none, { env: LOCAL }).code, 1);
});

test("run: generate refreshes the document and fails when it was out of date; without it CI compares with the commit", () => {
  const root = repo({ "openapi.json": doc(), "new.json": { ...doc(), info: { title: "t", version: "2" } }, "gen.mjs": 'import { copyFileSync } from "node:fs"; copyFileSync("new.json", "openapi.json");', ".claude/ideal-agentic-env.json": settings({ generate: "node gen.mjs" }) });
  assert.match(out(run(root, { env: LOCAL })), /was out of date/);
  assert.equal(run(root, { env: LOCAL }).code, 0, "the second run finds it up to date");
  put(root, ".claude/ideal-agentic-env.json", settings({ generate: "node missing.mjs" }));
  assert.match(out(run(root, { env: LOCAL })), /generate failed/);
  put(root, ".claude/ideal-agentic-env.json", settings({}));
  assert.equal(run(root, { env: LOCAL }).code, 0, "locally an uncommitted document is work in progress");
  const ci = run(root, { env: { ...LOCAL, GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push" } });
  assert.equal(ci.code, 1);
  assert.match(out(ci), /different document/);
});

// What the generators of the stacks really write (committed fixture documents), not only the hand-written one above.
for (const [fixture, path, name] of [
  ["spring-postgres", "/api/reservations", "springdoc"],
  ["dotnet-sqlserver", null, "ASP.NET Core"],
])
  test(`documents written by ${name} are compared, and a real break in them is found`, () => {
    const base = JSON.parse(readFileSync(join(REPO, "fixtures", fixture, "openapi.json"), "utf8"));
    assert.deepEqual(compareDocuments(base, structuredClone(base)).breaking, []);
    // The first operation that answers with an object loses one of its fields.
    const next = structuredClone(base);
    const [at, operations] = Object.entries(next.paths).find(([p, o]) => (path ? p === path : true) && Object.values(o).some((op) => op.requestBody));
    const [method, operation] = Object.entries(operations).find(([, op]) => op.requestBody);
    const schemaOf = (media) => { const s = Object.values(media.content)[0].schema; return s.$ref ? next.components.schemas[s.$ref.split("/").pop()] : s; };
    const request = schemaOf(operation.requestBody);
    request.required = [...(request.required ?? []), "added"];
    request.properties.added = { type: "string" };
    const [status, answer] = Object.entries(operation.responses).find(([s, r]) => s.startsWith("2") && r.content);
    delete schemaOf(answer).properties.id;
    const ids = compareDocuments(base, next).breaking.map((b) => b.id);
    const operationId = `${method.toUpperCase()} ${at}`;
    assert.ok(ids.some((i) => i.includes(operationId) && i.includes("added")), ids.join("\n"));
    assert.ok(ids.some((i) => i.includes(`${operationId} ${status}`) && /\bid\b/.test(i)), ids.join("\n"));
  });
