// The notice-check script governance:setup installs, rendered as setup renders it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildPlan } from "./setup.mjs";

const actions = buildPlan(mkdtempSync(join(tmpdir(), "iae-notice-")), { defaultBranch: "main" }).actions;
const file = join(mkdtempSync(join(tmpdir(), "iae-notice-")), "notice-check.mjs");
writeFileSync(file, actions.find((a) => a.rel === ".github/scripts/notice-check.mjs").content);
const nc = await import(pathToFileURL(file).href);
const TEMPLATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../privacy-notice/references/privacy-notice.template.md"), "utf8");

const activity = (id, over = {}) => {
  const f = { purpose: "Create and run the account", basis: "KVKK Art. 5(2)(c) contract", retention: "R-1", recipients: "hosting provider", transfer: "none", ...over };
  return `### ${id}: Accounts

- **Purpose (işleme amacı):** ${f.purpose}
- **Data subject groups (ilgili kişi grupları):** customers
- **Data categories (veri kategorileri):** identity,
  contact
- **Special categories (özel nitelikli veri, KVKK Art. 6 / GDPR Art. 9):** none
- **Legal basis (hukuki sebep):** ${f.basis}
- **Retention (saklama süresi):** ${f.retention}
- **Recipients and processors (aktarılan alıcı grupları):** ${f.recipients}
- **Cross-border transfer (yurt dışına aktarım, KVKK Art. 9):** ${f.transfer}
- **Systems:** api

`;
};
const inventory = (...parts) => `# Inventory\n\n## Processing activities\n\n${parts.join("")}## Data elements\n\n| Element |\n| --- |\n`;
const GOOD = "We process your name and e-mail address to run your account (contract). Our hosting provider receives them. Rights: privacy@example.com";

function project({ inv = inventory(activity("PA-1")), text = GOOD, approved = "2026-12-24, legal", facts, covers = "PA-1", excused = "" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-notice-"));
  const put = (rel, content) => (mkdirSync(dirname(join(root, rel)), { recursive: true }), writeFileSync(join(root, rel), content));
  put("docs/compliance/data-inventory.md", inv);
  if (text !== null) put("content/privacy.en.md", text);
  const print = facts ?? nc.fingerprint(nc.activities(inv), covers.split(", "));
  put(nc.RECORD, TEMPLATE.replace("| Language | File | Covers | Facts | Approved |\n| --- | --- | --- | --- | --- |\n", (m) => `${m}| en | \`content/privacy.en.md\` | ${covers} | ${print} | ${approved} |\n`).replace("| Activity | Reason |\n| --- | --- |\n", (m) => m + excused));
  return { root, put };
}
const codes = (p, level = "ERROR") => nc.check(p.root).problems.filter((x) => x.level === level).map((x) => x.code);

test("an approved notice that matches the inventory passes; without a record nothing is checked", () => {
  const p = project();
  assert.deepEqual(nc.check(p.root).problems, []);
  assert.equal(nc.run([], p.root).code, 0);
  const none = nc.run([], mkdtempSync(join(tmpdir(), "iae-notice-")));
  assert.equal(none.code, 0);
  assert.match(none.lines[0], /NOTHING CHECKED/);
});

test("a new recipient after the approval makes the notice stale; spacing, order and title do not", () => {
  const p = project();
  p.put("docs/compliance/data-inventory.md", inventory(activity("PA-1", { recipients: "hosting provider, an AI provider" })));
  assert.deepEqual(codes(p), ["stale"]);
  assert.equal(nc.run([], p.root).code, 1);
  p.put("docs/compliance/data-inventory.md", inventory(activity("PA-1").replace("PA-1: Accounts", "PA-1: Customer accounts").replace("identity,\n  contact", "identity, contact").replaceAll("\n", "\r\n")));
  assert.deepEqual(codes(p), []);
  const both = nc.activities(inventory(activity("PA-1"), activity("PA-2", { purpose: "x" })));
  assert.equal(nc.fingerprint(both, ["PA-1", "PA-2"]), nc.fingerprint(both, ["PA-2", "PA-1"]));
  assert.equal(both.get("PA-1").categories, "identity, contact");
  assert.equal(both.get("PA-1").transfer, "none");
});

test("every activity is in a notice or excused with a reason", () => {
  const inv = inventory(activity("PA-1"), activity("PA-2"));
  assert.deepEqual(codes(project({ inv })), ["uncovered"]);
  assert.deepEqual(codes(project({ inv, excused: "| PA-2 | employees get it on paper |\n" })), []);
  assert.deepEqual(codes(project({ inv, excused: "| PA-2 | |\n" })), ["uncovered"], "no reason, no excuse");
  assert.deepEqual(codes(project({ covers: "PA-1, PA-9" })), ["unknown-activity"]);
});

test("a notice that asks for consent fails, in English and Turkish; informing does not", () => {
  for (const s of ["I accept the privacy notice.", "By using this site you agree to it.", "Metni okudum ve kabul ediyorum.", "Verilerimin işlenmesini onaylıyorum.", "Siteyi kullanarak kabul etmiş sayılırsınız."])
    assert.deepEqual(codes(project({ text: `${GOOD} ${s}` })), ["asks-consent"], s);
  for (const s of ["You can withdraw your consent at any time.", "Açık rızanızı her zaman geri alabilirsiniz.", "I have read the notice.", "Okudum, bilgi edindim."])
    assert.deepEqual(codes(project({ text: `${GOOD} ${s}` })), [], s);
});

test("transfers abroad: missing fails, claimed without a reason warns", () => {
  const inv = inventory(activity("PA-1", { transfer: "Ireland, standard contract" }));
  assert.deepEqual(codes(project({ inv })), ["transfer-missing"]);
  assert.deepEqual(codes(project({ inv, text: `${GOOD} We transfer it to Ireland under a standard contract.` })), []);
  assert.deepEqual(codes(project({ text: `${GOOD} Verileriniz yurt dışına aktarılabilir.` }), "WARN"), ["transfer-claimed"]);
});

test("placeholders, open legal bases, missing files, vague and long texts", () => {
  assert.deepEqual(codes(project({ text: `${GOOD} [Company name]` })), ["unfinished"]);
  assert.deepEqual(codes(project({ inv: inventory(activity("PA-1", { basis: "contract — to confirm" })) })), ["basis-open"]);
  assert.deepEqual(codes(project({ text: null })), ["missing-file"]);
  assert.deepEqual(codes(project({ text: `${GOOD} Verileriniz Kanun'un 5 ve 6'ncı maddesinde belirtilen şartlarla işlenir.` }), "WARN"), ["vague"]);
  assert.deepEqual(codes(project({ text: `${GOOD} ${"word ".repeat(1600)}` }), "WARN"), ["long"]);
});

test("a draft only warns, whatever is wrong with it", () => {
  const p = project({ approved: "draft", facts: "-", text: `${GOOD} I accept. TODO`, inv: inventory(activity("PA-1", { basis: "" }), activity("PA-2")) });
  assert.deepEqual(codes(p), []);
  assert.deepEqual(codes(p, "WARN"), ["basis-open", "unfinished", "asks-consent", "uncovered"]);
  assert.equal(nc.run([], p.root).code, 0);
});

test("the untouched templates check nothing and fail nothing that is not there", () => {
  const p = project();
  const shipped = actions.find((a) => a.rel === "docs/compliance/data-inventory.md").content;
  assert.equal(nc.activities(shipped).size, 0, "an unfilled activity is no activity");
  p.put("docs/compliance/data-inventory.md", shipped);
  assert.ok(codes(p).includes("no-inventory"));
});

test("--facts prints the facts and the fingerprint; wrong use exits 2", () => {
  const p = project();
  const r = nc.run(["--facts", "PA-1"], p.root);
  assert.equal(r.code, 0);
  assert.match(r.lines.join("\n"), /recipients: hosting provider[\s\S]*fingerprint of PA-1: [0-9a-f]{12}$/);
  assert.equal(nc.run(["--facts", "PA-7"], p.root).code, 2);
  assert.equal(nc.run(["--fix"], p.root).code, 2);
});

test("the compliance workflow runs it", () => {
  assert.match(actions.find((a) => a.rel === ".github/workflows/compliance.yml").content, /node \.github\/scripts\/notice-check\.mjs/);
});
