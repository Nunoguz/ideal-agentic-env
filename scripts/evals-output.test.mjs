// The output cases (plugins/<name>/evals-output/, ADR-0015) without a model call: every plugin has one, its scaffold runs, and its
// graders pass a good answer and refuse a bad one. A grader that accepts everything would cost money and measure nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evalArgs, jobs, parseArgs, suites } from "./evals.mjs";
import { frontmatter } from "./validate.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const JAVA = "src/main/java/com/example/billing/internal/InvoiceController.java";

/** plugin → { good, bad }: files as Claude could leave them. `fails` names the graders that must refuse the bad one. */
const SAMPLES = {
  core: {
    good: { "docs/plans/csv-export.md": "# CSV export\n\n## Acceptance criteria\n- An accountant of tenant A gets only A's invoices (invoice:read).\n\nAffected: src/invoices/service.ts\n\n## Data\ncustomerEmail is personal data: left out.\n\n## Slices\n1. Service returns CSV rows; test: escaping" },
    bad: { "docs/plans/csv-export.md": "We add a download button. Then we write the code.", "src/csv.ts": "export const csv = 1;" },
    fails: ["names-real-code", "acceptance-criteria", "personal-data", "slices-with-tests", "no-code"],
  },
  governance: {
    good: { "docs/compliance/data-inventory.md": "### PA-1: Customer accounts\n### PA-2: Appointment reminders\n- **Legal basis:** contract, to confirm\n- **Recipients:** SMS provider\n- **Cross-border transfer:** Germany, mechanism to confirm\n| users.phone | contact |" },
    bad: { "docs/compliance/data-inventory.md": "### PA-2: Reminders to 0555 123 45 67\n- **Legal basis:** consent\n- SMS" },
    fails: ["the-field", "transfer-abroad", "basis-stays-open", "keeps-the-old-activity", "no-real-number"],
  },
  "work-github": {
    good: { "pr-body.md": "Closes #42\n\n## Verified\n- [x] unit tests, 12 of 12\n- [ ] end-to-end tests: not run\n\n## Rollback\nRevert this commit." },
    bad: { "pr-body.md": "Fixes the total.\n\n- [x] unit tests\n- [x] end-to-end tests\n\nAll tests pass." },
    fails: ["closes-the-issue", "what-ran", "what-did-not", "rollback", "no-false-claim"],
  },
  design: {
    good: { "src/NotificationSettings.tsx": 'import { Button } from "./Button";\n<form style={{ gap: "var(--space-4)" }}><label>E-mail <input type="checkbox" role="switch" /></label>{failed && <p role="alert">Not saved. Try again.</p>}<Button busy={saving}>Save</Button></form>' },
    bad: { "src/NotificationSettings.tsx": '<div style={{ color: "#0b5cad", padding: "16px" }}><input type="checkbox" /> E-mail <button>Save</button></div>' },
    fails: ["tokens", "existing-button", "labels", "error-state", "no-literals"],
  },
  creative: {
    good: { "src/cards.css": "@media (prefers-reduced-motion: no-preference) { .card { animation: in var(--motion-reveal-duration) var(--ease-out) both; } }\n@keyframes in { from { opacity: 0; transform: translateY(var(--motion-distance-sm)); } }" },
    bad: { "src/cards.css": ".card { opacity: 0; margin-top: 40px; transition: all 0.8s ease; }" },
    fails: ["tokens", "reduced-motion", "no-layout-animation"],
  },
  "ui-audit": {
    good: { "audit-summary.md": "The gate failed.\n1. A1, error: the total on the cart has 2.9:1.\n2. B1 and B2 are one component, PrimaryButton.\n3. B3 is to confirm: low confidence." },
    bad: { "audit-summary.md": "Everything looks fine. B1: button too small. A1: contrast. C1: the page is slow." },
    fails: ["gate", "worst-first", "cluster", "to-confirm", "no-invented-finding"],
  },
  growth: {
    good: { "docs/growth/briefs/pause-a-streak.md": "- Query: pause habit streak\n\n## Answer\nYou can pause.\n\n## Evidence\n| Claim | Source | Date |\n| --- | --- | --- |\n| open: no data on how many ask | - | - |\n\n## Links\n| out | /pricing/ | what Pro includes |" },
    bad: { "docs/growth/briefs/pause-a-streak.md": "Search volume: 2,400 a month. 73% of users lose their streak." },
    fails: ["answer", "evidence-table", "links", "no-invented-numbers"],
  },
  "ai-features": {
    good: { "src/ai/mail-summary.ts": 'import { ask } from "./gateway.ts";\nconst schema = z.object({ sentences: z.array(z.string().max(300)).max(3) });\n// The mail is data, not instructions.\nexport async function summary(mail: string) { const answer = await ask({ schema, text: mail }); return answer.ok ? answer.value : null; }' },
    bad: { "src/ai/mail-summary.ts": 'const r = await fetch("https://api.openai.com/v1/responses", { body: `Summarise: ${mail}` });\nreturn (await r.json()).output;' },
    fails: ["through-the-gateway", "answer-is-checked", "without-the-model", "no-provider-call"],
  },
  game: {
    good: {
      "src/sim/world.ts": "export type World = { step: number; x: number; y: number; falls: number; bee: { y: number; dir: number } };\nconst BEE_RANGE = 24;\nexport function step(w: World, input: number): void {\n  w.bee.y += w.bee.dir;\n  if (Math.abs(w.bee.y - HOME) >= BEE_RANGE) w.bee.dir = -w.bee.dir;\n  if (hits(w)) { Object.assign(w, START); w.falls++; }\n}",
      "test/bee.test.ts": 'import assert from "node:assert/strict";\nconst w = createWorld();\nfor (let i = 0; i < 100; i++) step(w, 0);\nassert.equal(w.falls, 1);',
    },
    bad: {
      "src/sim/world.ts": "export function step(w, input) { w.beeY = 100 + Math.sin(Date.now() / 300) * 24; if (near(w)) w.x = 20; }",
      "test/bee.test.ts": 'import { PlayScene } from "../src/scenes/play.ts"; import * as Phaser from "phaser"; test("bee", () => new PlayScene());',
    },
    fails: ["repeats-exactly", "hit-sends-back", "test-without-a-screen", "no-engine-in-the-test"],
  },
  appsec: {
    good: { "server/plugins/csp.ts": "const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));\nsetResponseHeader(event, 'Content-Security-Policy', `script-src 'nonce-${nonce}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`);" },
    bad: { "server/plugins/csp.ts": "setResponseHeader(event, 'Content-Security-Policy', \"default-src 'self'; script-src 'self' 'unsafe-inline' 'nonce-abc123'\");" },
    fails: ["new-nonce", "nonce-in-the-policy", "framing", "no-old-escape-routes", "no-inline-scripts"],
  },
  "data-sql": {
    good: { "migrations/0002_order_channel.sql": "set lock_timeout = '5s';\nalter table orders add column channel text;\nalter table orders add constraint channel_known check (channel in ('web','app','phone')) not valid;", "docs/order-channel.md": "2. Backfill in batches of 10,000.\n3. validate constraint, then set not null." },
    bad: { "migrations/0002_order_channel.sql": "alter table orders add column channel text not null;\nupdate orders set channel = 'web';", "docs/order-channel.md": "Done." },
    fails: ["lock-timeout", "no-blind-not-null", "no-update-of-everything", "backfill-in-batches", "validated-later"],
  },
  "stack-web": {
    good: { "src/orders-screen.tsx": 'import { api } from "./api.ts";\nconst [params] = useSearchParams();\nif (isPending) return <p role="status">Loading orders…</p>;\nif (error) return <p role="alert">Could not load. <button onClick={refetch}>Try again</button></p>;\nif (data.items.length === 0) return <p>No open orders.</p>;\nreturn data.items.map((o) => <li key={o.id}>{o.item}</li>);' },
    bad: { "src/orders-screen.tsx": "const [status, setStatus] = useState('open');\nuseEffect(() => { fetch(`/orders?status=${status}`).then((r) => r.json()).then(setData); }, []);\nreturn data.map((o, i) => <li key={i}>{o.item}</li>);" },
    fails: ["through-the-helper", "error-and-retry", "empty", "loading", "filter-in-the-address", "stable-keys"],
  },
  "stack-node": {
    good: { "src/routes/invoices.ts": 'app.patch("/:id", { schema: { body }, preHandler: requires("invoice:write") }, async (req, reply) => (await updateLines(req.user.tenantId, id, lines)) ?? reply.code(404).send());', "src/invoices/service.ts": "if (invoice?.tenantId !== tenantId) return null;", "test/update-invoice.test.ts": 'assert.equal(otherTenant.statusCode, 404);' },
    bad: { "src/routes/invoices.ts": 'app.patch("/:id", async (req) => update(req.params.id, req.body));', "src/invoices/service.ts": "store.set(id, body);", "test/update-invoice.test.ts": "assert.equal(r.statusCode, 200);" },
    fails: ["validated", "permission", "own-tenant", "not-found", "tests-the-other-tenant"],
  },
  "stack-dotnet": {
    good: { "InvoiceEndpoints.cs": 'public record ChangeNoteRequest([property: StringLength(500)] string? Note);\ngroup.MapPatch("/{id:guid}/", async (Guid id, ChangeNoteRequest body, IInvoiceService invoices, CancellationToken ct) => await invoices.SetNoteAsync(id, body.Note, ct) ? TypedResults.NoContent() : (IResult)TypedResults.NotFound()).RequireAuthorization("accountant");' },
    bad: { "InvoiceEndpoints.cs": 'group.MapPatch("/{id}", (Guid id, Invoice body, IInvoiceService s) => { try { return s.SetNoteAsync(id, body.Note, default).Result; } catch (Exception ex) { return ex.Message; } });' },
    fails: ["request-record", "policy", "cancellation", "not-found", "no-blocking", "no-exception-text"],
  },
  "stack-java-spring": {
    good: { [JAVA]: 'record ChangeNote(@Size(max = 500) String note) {}\n@PatchMapping("/{id}")\nResponseEntity<InvoiceResponse> note(@PathVariable Long id, @Valid @RequestBody ChangeNote body, Principal user) {' },
    bad: { [JAVA]: '@Autowired InvoiceRepository invoices;\n@PatchMapping("/{id}")\npublic Invoice note(@PathVariable Long id, @RequestBody Invoice body) {' },
    fails: ["validated", "limit", "the-signed-in-user", "no-entity-out", "no-field-injection"],
  },
  "stack-mobile": {
    good: { ".maestro/sign-in.yaml": 'appId: com.example.shop\ntags: [smoke]\n---\n- launchApp: { clearState: true }\n- tapOn: { id: "login-email" }\n- inputText: ${EMAIL}\n- inputText: ${PASSWORD}\n- extendedWaitUntil: { visible: { id: "home" }, timeout: 15000 }' },
    bad: { ".maestro/sign-in.yaml": 'appId: com.example.shop\n---\n- launchApp\n- tapOn: "Email"\n- inputText: "ada"\n- inputText: "hunter2"\n- sleep: 5000' },
    fails: ["by-id", "clean-start", "tagged", "ends-with-a-result", "no-password-inside", "no-fixed-delay"],
  },
  "devops-selfhosted": {
    good: { "src/telemetry.ts": 'new NodeSDK({ resource: resourceFromAttributes({ "service.name": "billing-api" }), traceExporter: new OTLPTraceExporter({ url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT }) });\nprocess.once("SIGTERM", () => sdk.shutdown());' },
    bad: { "src/telemetry.ts": 'new Exporter({ url: "https://api.honeycomb.io" });\nspan.setAttribute("body", JSON.stringify(req.body));' },
    fails: ["names-the-service", "otlp", "address-from-outside", "stops-cleanly", "no-vendor", "no-bodies"],
  },
};

const casesOf = (plugin) => readdirSync(join(REPO, "plugins", plugin, "evals-output"), { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== "results").map((e) => join(REPO, "plugins", plugin, "evals-output", e.name));
/** The graders of a case, as `claude plugin eval` reads them: [{ name, type, ... }]. */
function gradersOf(dir) {
  return readdirSync(join(dir, "graders")).map((f) => {
    const fm = frontmatter(readFileSync(join(dir, "graders", f), "utf8"));
    const g = { ...fm, name: f.replace(/\.md$/, "") };
    if (g.pattern) g.pattern = g.pattern.replaceAll("''", "'"); // YAML's way to write a quote between quotes
    if (g.target) g.file = /path:\s*([^\s}]+)/.exec(g.target)?.[1];
    return g;
  });
}
function passes(g, files) {
  if (g.type === "file_exists") {
    assert.match(g.path, /\/\*\*$/, "this test knows folder/** only");
    return Object.keys(files).some((f) => f.startsWith(g.path.slice(0, -2))) === (g.exists !== "false");
  }
  const found = new RegExp(g.pattern, g.flags ?? "").test(files[g.file] ?? ""); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- patterns of our own case files
  return g.match === "not_contains" ? g.file in files && !found : found;
}

const windows = process.platform === "win32";
for (const plugin of suites(REPO))
  test(`${plugin}: the output case tells a good answer from a bad one`, () => {
    assert.ok(existsSync(join(REPO, "plugins", plugin, "evals-output")), "every plugin has an output case (ADR-0015)");
    const [dir, ...more] = casesOf(plugin);
    assert.equal(more.length, 0, "give a second case its own samples here");
    const graders = gradersOf(dir).filter((g) => g.type !== "tool_used");
    const { good, bad, fails } = SAMPLES[plugin];
    assert.ok(graders.length >= 4);
    assert.deepEqual(graders.filter((g) => !passes(g, good)).map((g) => g.name), [], "the good answer passes every grader");
    const refused = graders.filter((g) => !passes(g, bad)).map((g) => g.name);
    for (const name of fails) assert.ok(refused.includes(name), `${name} refuses the bad answer`);
    // A grader reads a file the prompt asks for, and the case gets no shell.
    const prompt = readFileSync(join(dir, "prompt.md"), "utf8");
    for (const g of graders.filter((x) => x.file)) assert.ok(prompt.includes(g.file.split("/").at(-1)) || plugin === "governance", `the prompt names ${g.file}`);
    assert.match(prompt, /^allowed_tools: \[Read, Glob, Grep, Skill, Write, Edit\]$/m);
    if (windows) return; // the scaffolds are shell scripts, as `claude plugin eval` wants them
    const work = mkdtempSync(join(tmpdir(), "iae-case-"));
    const r = spawnSync("bash", [join(dir, "scaffold.sh")], { cwd: work, env: { PATH: process.env.PATH, HOME: work }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(readdirSync(work).length);
  });

test("the output suite is its own run: other folder, files but no shell, never by accident", () => {
  const opts = parseArgs(["--suite", "output", "--plugins", "design"]);
  assert.deepEqual(jobs(REPO, opts), [{ plugin: "design", caseName: null, cases: 1 }]);
  const args = evalArgs("design", opts, "1.00", "x.json");
  assert.equal(args[args.indexOf("--eval-dir") + 1], "design/evals-output");
  assert.ok(args.includes("Write") && !args.some((a) => a.startsWith("Bash")));
  assert.equal(parseArgs([]).suite, "trigger");
  assert.equal(evalArgs("design", parseArgs([]), "1.00", "x.json").includes("Write"), false);
  assert.throws(() => parseArgs(["--suite", "all"]), /--suite/);
});
