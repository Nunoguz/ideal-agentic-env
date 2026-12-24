import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ITEMS, judge, look, main, template } from "./go-live.mjs";

const TODAY = new Date("2026-12-24T10:00:00Z");
function project(files = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-golive-"));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}
const run = (root, ...args) => {
  const out = [];
  const status = main([...args, "--target", root], { today: TODAY, log: (l) => out.push(l) });
  return { status, out: out.join("\n") };
};
/** The record with some lines filled in: { id: [state, evidence, date, note] }. */
const record = (set) => template(TODAY).split("\n").map((l) => {
  const id = Object.keys(set).find((k) => l.startsWith(`| ${k} |`));
  return id ? `| ${id} | x | ${set[id].join(" | ")} |` : l;
}).join("\n");
const problems = (root, id, row) => judge(record({ [id]: row }), root, TODAY).find((l) => l.id === id).problems.join("; ");

test("a new record is all open, and start never writes over one", () => {
  const root = project();
  assert.throws(() => run(root, "check"), /run start first/);
  assert.equal(run(root, "start").status, 0);
  const r = run(root, "check");
  assert.equal(r.status, 1);
  assert.match(r.out, new RegExp(`Not ready: ${ITEMS.length} open, 0 refused`));
  assert.throws(() => run(root, "start"), /exists/);
});

test("proven needs evidence that exists, a real date and what was seen", () => {
  const root = project({ "docs/restore.md": "restored in 12 min" });
  const good = ["proven", "`docs/restore.md#test` https://ci.example.com/run/1", "2026-12-20", "restored in 12 minutes"];
  const bad = (i, value) => problems(root, "restore", good.with(i, value));
  assert.equal(problems(root, "restore", good), "");
  assert.match(bad(1, ""), /needs evidence/);
  assert.match(bad(1, "docs/none.md"), /docs\/none\.md does not exist/);
  assert.match(bad(1, "../other/file.md"), /outside the project/);
  assert.match(bad(1, "http://ci.example.com/1"), /only https/);
  assert.match(bad(1, "tested by hand"), /tested does not exist/);
  assert.match(bad(2, ""), /needs the date/);
  assert.match(bad(2, "2026-02-31"), /not "2026-02-31"/);
  assert.match(bad(2, "2027-01-05"), /in the future/);
  assert.match(bad(2, "2026-08-01"), /145 days old, the limit is 90/);
  assert.match(bad(3, ""), /what was seen/);
});

test("not applicable needs a reason; unknown states, missing and double lines are refused", () => {
  const root = project();
  assert.match(problems(root, "store", ["not applicable", "", "", "n/a"]), /needs a reason/);
  assert.equal(problems(root, "store", ["not applicable", "", "", "there is no mobile app"]), "");
  assert.match(problems(root, "store", ["done", "", "", ""]), /unknown state "done"/);
  const text = template(TODAY);
  const line = text.split("\n").find((l) => l.startsWith("| load |"));
  const of = (t) => judge(t, root, TODAY).find((l) => l.id === "load").problems[0];
  assert.match(of(text.replace(`${line}\n`, "")), /missing/);
  assert.match(of(text.replace(line, `${line}\n${line}`)), /twice/);
});

test("ready only when every line is settled, the project's own lines included", () => {
  const root = project({ "docs/proof.md": "x" });
  const all = record(Object.fromEntries(ITEMS.map(([id]) => [id, ["proven", "docs/proof.md", "2026-12-23", "seen it work"]])));
  writeFileSync(join(root, "docs/go-live.md"), all.replaceAll("\n", "\r\n"));
  const ready = run(root, "check");
  assert.equal(ready.status, 0, ready.out);
  assert.match(ready.out, /decision to go live is the owner's/);
  writeFileSync(join(root, "docs/go-live.md"), all.replace("\n\n**Decision", "\n| invoices | The invoice provider is live | open |  |  |  |\n\n**Decision"));
  const own = run(root, "check");
  assert.equal(own.status, 1);
  assert.match(own.out, /open\s+invoices/);
});

test("look names files, and changes nothing in the record", () => {
  const root = project({ "docs/runbooks/monitoring.md": "x", "docs/compliance/data-inventory.md": "x", "node_modules/a/docs/load/x.md": "x", "docs/load/2026-12-01.md": "x" });
  run(root, "start");
  const before = readFileSync(join(root, "docs/go-live.md"), "utf8");
  const found = Object.fromEntries(look(root).map((l) => [l.id, l.files]));
  assert.deepEqual([found.alerts, found.privacy, found.load, found.restore], [["docs/runbooks/monitoring.md"], ["docs/compliance/data-inventory.md"], ["docs/load/2026-12-01.md"], []]);
  assert.match(run(root, "look").out, /restore\s+\(no file found\)/);
  assert.equal(readFileSync(join(root, "docs/go-live.md"), "utf8"), before);
  assert.throws(() => run(root, "check", "--fix"), /unknown argument/);
});
