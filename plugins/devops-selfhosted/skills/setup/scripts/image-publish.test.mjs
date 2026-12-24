// The image-publish script of the optional set `publish`, rendered as setup renders it. The commands are fakes here;
// scripts/image-publish-check.sh runs the real ones in CI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
const root = mkdtempSync(join(tmpdir(), "iae-publish-"));
spawnSync("git", ["init", "-q", "-b", "main"], { cwd: root });
const put = (rel, content) => (mkdirSync(dirname(join(root, rel)), { recursive: true }), writeFileSync(join(root, rel), content));
put("apps/web/Dockerfile", "FROM scratch\n");
put(".claude/ideal-agentic-env.json", '{"verify":{"fast":[],"full":[]}}');
const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, root, { optional: ["publish"] });
const out = mkdtempSync(join(tmpdir(), "iae-publish-"));
for (const name of ["container-scan.mjs", "image-publish.mjs"]) writeFileSync(join(out, name), plan.actions.find((a) => a.rel === `.github/scripts/${name}`).content);
const ip = await import(pathToFileURL(join(out, "image-publish.mjs")).href);
const workflow = plan.actions.find((a) => a.rel === ".github/workflows/publish.yml").content;

const SHA = "0123456789abcdef0123456789abcdef01234567";
const DIGEST = `sha256:${"a".repeat(64)}`;
const ENV = { GITHUB_SHA: SHA, GITHUB_REF: "refs/tags/v1.2.0", GITHUB_REPOSITORY: "Demo/Shop" };
const IMAGE = { name: "web", dockerfile: "apps/web/Dockerfile", context: "." };

/** Fakes of git, docker, trivy and skopeo. `registry` maps tags to { Digest, Labels }. */
function tools({ onBranch = true, registry = {}, kinds = ["https://spdx.dev/Document", "https://slsa.dev/provenance/v1"], findings = {}, registryError, remote = DIGEST } = {}) {
  const calls = [];
  const spawn = (cmd, args) => {
    calls.push([cmd, ...args]);
    const ok = (stdout = "") => ({ status: 0, stdout, stderr: "" });
    if (cmd === "git") return args[0] === "show" ? ok("2026-12-24T10:00:00+00:00\n") : { status: onBranch ? 0 : 1, stdout: "", stderr: "" };
    if (cmd === "docker") {
      const dir = /dest=(.*)$/.exec(args.find((a) => a.startsWith("type=oci")))[1];
      const write = (digest, value) => (mkdirSync(join(dir, "blobs/sha256"), { recursive: true }), writeFileSync(join(dir, "blobs", ...digest.split(":")), JSON.stringify(value)));
      write(DIGEST, { manifests: [{ digest: "sha256:image" }, { digest: "sha256:att", annotations: { "vnd.docker.reference.type": "attestation-manifest" } }] });
      write("sha256:att", { layers: kinds.map((k) => ({ annotations: { "in-toto.io/predicate-type": k } })) });
      writeFileSync(join(dir, "index.json"), JSON.stringify({ manifests: [{ digest: DIGEST }] }));
      return ok();
    }
    if (cmd === "trivy") return ok(JSON.stringify({ Results: [findings] }));
    if (args[0] === "copy") return ok();
    if (args.includes("--format")) return ok(`${remote}\n`);
    if (registryError) return { status: 1, stdout: "", stderr: registryError };
    const found = registry[args.at(-1).split(":").at(-1)];
    return found ? ok(JSON.stringify(found)) : { status: 1, stdout: "", stderr: "level=fatal msg=\"reading manifest: manifest unknown\"" };
  };
  return { spawn, calls, copies: () => calls.filter((c) => c[1] === "copy").map((c) => c.at(-1)) };
}
const go = (t, over = {}, opts = {}) => ip.publish(root, IMAGE, { env: { ...ENV, ...over }, spawn: t.spawn, log: () => {}, ...opts });

test("builds once, scans that build and copies it under the commit and the version", () => {
  const t = tools();
  const r = go(t);
  assert.deepEqual(r, { name: "ghcr.io/demo/shop/web", ref: `ghcr.io/demo/shop/web@${DIGEST}`, digest: DIGEST, tags: ["sha-0123456789ab", "1.2.0"], published: true });
  assert.deepEqual(t.copies(), ["docker://ghcr.io/demo/shop/web:sha-0123456789ab", "docker://ghcr.io/demo/shop/web:1.2.0"]);
  const order = t.calls.map((c) => c[0]);
  assert.ok(order.indexOf("trivy") < t.calls.findIndex((c) => c[1] === "copy"), "scanned before the copy");
  const layout = t.calls.find((c) => c[0] === "trivy")[3];
  assert.ok(t.calls.filter((c) => c[1] === "copy").every((c) => c.includes(`oci:${layout}`)), "the scanned folder is what is copied");
  assert.ok(t.calls.find((c) => c[0] === "docker").includes(`org.opencontainers.image.revision=${SHA}`));
  assert.match(ip.summary(r), new RegExp(DIGEST)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- a constant of this test
});

test("refuses a commit outside the default branch, a blocking finding and a tag that is no version", () => {
  const refused = (t, over, text) => {
    assert.throws(() => go(t, over), (e) => e.refused === true && text.test(e.message));
    assert.deepEqual(t.copies(), []);
  };
  refused(tools({ onBranch: false }), {}, /not on main/);
  refused(tools({ findings: { Secrets: [{ RuleID: "private-key" }] } }), {}, /not published[\s\S]*private-key/);
  refused(tools({ findings: { Vulnerabilities: [{ VulnerabilityID: "CVE-1", PkgName: "x", InstalledVersion: "1", FixedVersion: "2", Severity: "HIGH" }] } }), {}, /CVE-1/);
  refused(tools(), { GITHUB_REF: "refs/tags/latest" }, /not a version tag/);
});

test("a tag never moves; a repeated run and a second version of the same commit build nothing", () => {
  const mine = { Digest: DIGEST, Labels: { "org.opencontainers.image.revision": SHA } };
  const other = { Digest: "sha256:b", Labels: { "org.opencontainers.image.revision": "f".repeat(40) } };
  assert.throws(() => go(tools({ registry: { "1.2.0": other } })), /never moves/);
  assert.throws(() => go(tools({ registry: { "1.2.0": { Digest: "sha256:b" } } })), /never moves/, "an image without the label is not ours");
  const again = tools({ registry: { "sha-0123456789ab": mine, "1.2.0": mine } });
  assert.equal(go(again).published, false);
  const second = tools({ registry: { "sha-0123456789ab": mine } });
  assert.equal(go(second).digest, DIGEST);
  for (const t of [again, second]) assert.ok(!t.calls.some((c) => c[0] === "docker"));
  assert.deepEqual(second.copies(), ["docker://ghcr.io/demo/shop/web:1.2.0"]);
});

test("a registry that does not answer is not an empty registry", () => {
  const t = tools({ registryError: "level=fatal msg=\"unauthorized: authentication required\"" });
  assert.throws(() => go(t), (e) => !e.refused && /cannot ask the registry/.test(e.message));
  assert.deepEqual(t.copies(), []);
});

test("a build without SBOM or provenance, and a registry that stored something else, fail", () => {
  assert.throws(() => go(tools({ kinds: ["https://slsa.dev/provenance/v1"] })), /no SBOM: /);
  assert.throws(() => go(tools({ kinds: [] })), /no SBOM and no provenance/);
  assert.throws(() => go(tools({ remote: "sha256:c" })), /was built and scanned/);
});

test("by hand there is only the commit's tag; --dry-run copies nothing", () => {
  assert.deepEqual(go(tools(), { GITHUB_REF: "refs/heads/main" }).tags, ["sha-0123456789ab"]);
  const t = tools();
  assert.equal(go(t, {}, { dryRun: true }).published, false);
  assert.deepEqual(t.copies(), []);
});

test("registry and namespace come from the settings and are checked", () => {
  assert.deepEqual(ip.target('{"devops":{"publish":{"registry":"registry.example.com:5000","namespace":"team/shop"}}}', ENV), { registry: "registry.example.com:5000", namespace: "team/shop" });
  for (const bad of [{ registry: "https://x" }, { registry: "x y" }, { namespace: "../x" }, { namespace: "" }]) assert.throws(() => ip.target(JSON.stringify({ devops: { publish: bad } }), ENV));
});

test("the workflow is optional, pins what it runs and gives write rights to one job only", () => {
  assert.ok(!buildStackPlan(PLUGIN_ROOT, plugin, contract, root).actions.some((a) => a.rel.includes("publish")));
  assert.match(workflow, /BUILDKIT_IMAGE: \S+@sha256:[0-9a-f]{64}/);
  assert.match(workflow, /SBOM_GENERATOR: \S+@sha256:[0-9a-f]{64}/);
  assert.equal(workflow.split("packages: write").length, 2);
  assert.match(workflow.split("jobs:")[0], /permissions:\n {2}contents: read/);
  assert.doesNotMatch(workflow, /pull_request/);
  const trivy = (text) => /TRIVY_SHA256: "(\w+)"/.exec(text)[1];
  assert.equal(trivy(workflow), trivy(plan.actions.find((a) => a.rel === ".github/workflows/container.yml").content), "the same Trivy as the container workflow");
});
