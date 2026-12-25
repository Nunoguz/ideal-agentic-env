// mcp-guard (PreToolUse on mcp__*, fail closed): ask, deny and allow paths, and the wiring in hooks.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig } from "../lib/config.mjs";
import { strictest } from "../lib/io.mjs";
import { checkMcpFiles } from "../lib/mcp-files.mjs";
import { checkMcp, toolWords } from "../lib/mcp-rules.mjs";
import { decisionOf, makeRepo, runHook, tempDir, writeFile } from "./helpers.mjs";

const decide = (tool, input = {}) => checkMcp(tool, input).map((f) => f.decision).sort().join(",") || "allow";

test("tool names split into words whatever their style", () => {
  assert.deepEqual(toolWords("mcp__github__merge_pull_request"), ["merge", "pull", "request"]);
  assert.deepEqual(toolWords("mcp__plugin_x_y__deleteBranch"), ["delete", "branch"]);
  assert.deepEqual(toolWords("mcp__db__run-sql"), ["run", "sql"]);
});

test("asks for what shell-guard asks about", () => {
  for (const tool of [
    "mcp__github__merge_pull_request", "mcp__gitlab__accept_merge_request", "mcp__supabase__merge_branch",
    "mcp__github__delete_repository", "mcp__neon__delete_branch", "mcp__neon__delete_project", "mcp__aws__deleteBuckets",
    "mcp__supabase__reset_branch", "mcp__mongo__drop-collection", "mcp__k8s__kubectl_delete",
    "mcp__github__create_release", "mcp__github__create_or_update_repository_secret", "mcp__github__delete_repository_secret",
    "mcp__vercel__deploy_to_vercel", "mcp__supabase__deploy_edge_function", "mcp__supabase__apply_migration", "mcp__neon__complete_database_migration",
  ])
    assert.equal(decide(tool), "ask", tool);
  assert.equal(decide("mcp__github__push_files", { branch: "main", files: [] }), "ask");
  assert.equal(decide("mcp__github__create_or_update_file", { branch: "refs/heads/release/1.0" }), "ask");
});

test("lets reads and everyday writes through", () => {
  for (const tool of [
    "mcp__github__get_pull_request", "mcp__github__list_releases", "mcp__github__search_repositories", "mcp__vercel__get_deployment",
    "mcp__vercel__list_deployments", "mcp__github__create_pull_request", "mcp__github__create_branch", "mcp__github__add_issue_comment",
    "mcp__github__delete_comment", "mcp__github__remove_project_item", "mcp__slack__delete_message", "mcp__supabase__list_migrations",
    "mcp__github__request_copilot_review", "mcp__browser__reset_zoom", "mcp__docs__update", "mcp__odd", "mcp__a__",
  ])
    assert.equal(decide(tool), "allow", tool);
  assert.equal(decide("mcp__github__push_files", { branch: "feat/x" }), "allow");
});

test("SQL in the input follows the SQL rules; a search for SQL words does not", () => {
  assert.equal(decide("mcp__db__execute_sql", { sql: "DROP DATABASE app" }), "deny");
  assert.equal(decide("mcp__db__execute_sql", { query: "-- tidy\nDROP TABLE users" }), "ask");
  assert.equal(decide("mcp__db__run_sql_transaction", { params: { sqlStatements: ["select 1", "DELETE FROM users"] } }), "ask");
  assert.equal(decide("mcp__db__query", { query: "SELECT id FROM users WHERE id = 1" }), "allow");
  assert.equal(decide("mcp__db__query", { query: "DELETE FROM users WHERE id = 1" }), "allow");
  assert.equal(decide("mcp__docs__search", { query: "drop table syntax" }), "allow");
  assert.equal(decide("mcp__docs__query-docs", { query: "how do I drop table safely" }), "allow");
});

test("the hook: asks, denies, allows, records; dormant outside a set-up project; fails closed", () => {
  const root = tempDir();
  const env = { CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_DATA: tempDir("iae-data-") };
  const run = (tool_name, tool_input, e = env) => runHook("mcp-guard.mjs", { session_id: "s1", hook_event_name: "PreToolUse", tool_name, tool_input }, { env: e });

  const merge = run("mcp__github__merge_pull_request", { owner: "o", repo: "private-name", pull_number: 1 });
  assert.equal(decisionOf(merge), "ask");
  assert.match(merge.json.hookSpecificOutput.permissionDecisionReason, /^\[core:mcp-guard\] merging is a human decision/);
  assert.equal(decisionOf(run("mcp__github__get_pull_request", { pull_number: 1 })), "allow");
  assert.equal(decisionOf(run("mcp__terminal__run_in_terminal", { command: "git push --force origin main" })), "deny");
  assert.equal(decisionOf(run("mcp__terminal__run_in_terminal", { command: "ls" })), "allow");

  const dir = join(root, ".claude", "audit");
  const rows = readdirSync(dir).flatMap((f) => readFileSync(join(dir, f), "utf8").trim().split("\n")).map((l) => JSON.parse(l));
  assert.deepEqual(rows.map((r) => [r.guard, r.decision]), [["mcp-guard", "ask"], ["mcp-guard", "deny"]]);
  assert.ok(!JSON.stringify(rows).includes("private-name"), "the audit row holds no input");

  const plain = tempDir("iae-plain-", { managed: false });
  assert.equal(run("mcp__github__merge_pull_request", {}, { ...env, CLAUDE_PROJECT_DIR: plain }).json, null);
  assert.ok(!existsSync(join(plain, ".claude")));
  assert.equal(decisionOf(runHook("mcp-guard.mjs", "{not json", { env })), "deny");
});

test("a command that needs typed confirmation is denied with a pointer to the Bash tool", () => {
  const root = tempDir();
  const env = { CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_DATA: tempDir("iae-data-") };
  const config = { guardedCommands: [{ pattern: "^wipe\\b", decision: "confirm", reason: "wipes data" }] };
  writeFile(root, ".claude/ideal-agentic-env.json", JSON.stringify(config));
  const r = runHook("mcp-guard.mjs", { tool_name: "mcp__t__run_command", tool_input: { command: "wipe all" } }, { env });
  assert.equal(decisionOf(r), "deny");
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /run it with the Bash tool/);
});

test("hooks.json wires the guard to every MCP tool and to MCP resources, and blocks when it fails", () => {
  const hooks = JSON.parse(readFileSync(new URL("../hooks.json", import.meta.url), "utf8")).hooks.PreToolUse;
  const entry = hooks.find((h) => ["mcp__fs__read_file", "ReadMcpResourceTool"].every((t) => new RegExp(h.matcher).test(t)));
  assert.match(entry.hooks[0].args[0], /mcp-guard\.mjs$/);
  assert.equal(entry.hooks[0].onFailure, "block");
});

// ---------- files a tool names (ADR-0036) ----------

const fileRepo = () => makeRepo({ "README.md": "# t\n", "src/a.ts": "", "db/migrations/001_init.sql": "select 1;\n", ".claude/ideal-agentic-env.json": "{}\n" });
const filesDecide = (root, cwd = root) => (tool, input) =>
  strictest(checkMcpFiles(tool, input, { root, cwd, cfg: loadConfig(root) }))?.decision ?? "allow";

test("files: secret files are not read, copied out or uploaded; look-alikes and ordinary files are", () => {
  const root = fileRepo();
  const d = filesDecide(root);
  for (const [tool, input] of [
    ["mcp__filesystem__read_text_file", { path: ".env" }],
    ["mcp__filesystem__read_multiple_files", { paths: ["README.md", "certs/server.pem"] }],
    ["mcp__plugin_xcode_xcode__XcodeRead", { filePath: "App/.env.production" }],
    ["mcp__filesystem__read_media_file", { path: join(root, ".env") }],
    ["mcp__fs__open", { uri: `${pathToFileURL(join(root, ".env"))}` }],
    ["mcp__fs__open", { uri: "file://%zz/.env" }],
    ["mcp__browser__file_upload", { paths: ["~/.ssh/id_rsa"] }],
    ["mcp__slack__upload", { message: { attachments: [{ file: ".env" }] } }],
    ["mcp__filesystem__copy_file", { source: ".env", destination: "notes.txt" }],
    ["mcp__filesystem__move_file", { source: ".env", destination: "notes.txt" }],
    ["mcp__plugin_xcode_xcode__XcodeMV", { sourcePath: ".env", destinationPath: "notes.txt" }],
    ["mcp__git__git_add", { files: [".env"] }],
    ["mcp__github__push_files", { branch: "feat/x", files: [{ path: ".env", content: "A=1" }] }],
    ["mcp__github__create_or_update_file", { branch: "feat/x", path: ".env", content: "A=1" }],
  ])
    assert.equal(d(tool, input), "deny", `${tool} ${JSON.stringify(input)}`);
  for (const [tool, input] of [
    ["mcp__filesystem__write_file", { path: ".env", content: "A=1" }],
    ["mcp__filesystem__delete_file", { path: ".env" }],
    ["mcp__filesystem__copy_file", { source: ".env.example", destination: ".env" }],
  ])
    assert.equal(d(tool, input), "ask", `${tool} ${JSON.stringify(input)}`);
  for (const [tool, input] of [
    ["mcp__filesystem__read_text_file", { path: ".env.example" }],
    ["mcp__filesystem__read_text_file", { path: "src/a.ts" }],
    ["mcp__filesystem__list_directory", { path: "." }],
    ["mcp__docs__search", { query: "how to load .env files" }],
    ["mcp__web__fetch", { source: "https://example.com/.env" }],
    ["mcp__github__create_issue", { title: "x", body: "delete .env and CLAUDE.md" }],
  ])
    assert.equal(d(tool, input), "allow", `${tool} ${JSON.stringify(input)}`);
});

test("files: writes to protected paths ask, merged migrations are denied, reads of both pass", () => {
  const root = fileRepo();
  const d = filesDecide(root);
  for (const [tool, input] of [
    ["mcp__filesystem__write_file", { path: ".claude/settings.json", content: "{}" }],
    ["mcp__filesystem__edit_file", { path: join(root, "CLAUDE.md"), edits: [{ oldText: "a", newText: "b" }] }],
    ["mcp__plugin_xcode_xcode__XcodeUpdate", { filePath: "scripts/verify.mjs", oldString: "a", newString: "b" }],
    ["mcp__plugin_xcode_xcode__XcodeRM", { path: ".github", recursive: true }],
    ["mcp__filesystem__move_file", { source: ".githooks/pre-push", destination: "old" }],
    ["mcp__github__create_or_update_file", { branch: "feat/x", path: ".github/workflows/ci.yml", content: "on: push" }],
    // A server with a root of its own: Xcode's project name in front, or "/" for the project.
    ["mcp__plugin_xcode_xcode__XcodeWrite", { filePath: "MyApp/.claude/settings.json", content: "{}" }],
    ["mcp__fs__write_file", { path: "/.claude/settings.json", content: "{}" }],
  ])
    assert.equal(d(tool, input), "ask", `${tool} ${JSON.stringify(input)}`);
  assert.equal(d("mcp__filesystem__write_file", { path: "db/migrations/001_init.sql", content: "x" }), "deny");
  assert.equal(d("mcp__filesystem__delete_file", { path: "db/migrations/001_init.sql" }), "deny");
  for (const [tool, input] of [
    ["mcp__filesystem__write_file", { path: "db/migrations/002_next.sql", content: "x" }],
    ["mcp__filesystem__write_file", { path: "src/b.ts", content: "x" }],
    ["mcp__filesystem__write_file", { path: "/tmp/CLAUDE.md", content: "x" }],
    ["mcp__filesystem__read_text_file", { path: "CLAUDE.md" }],
    ["mcp__plugin_xcode_xcode__XcodeRead", { filePath: ".github/workflows/ci.yml" }],
    ["mcp__github__get_file_contents", { path: ".github/workflows/ci.yml" }],
    ["mcp__git__git_commit", { repo_path: root, message: "x" }],
    ["mcp__calendar__create_event", { title: "review CLAUDE.md", location: "/" }],
  ])
    assert.equal(d(tool, input), "allow", `${tool} ${JSON.stringify(input)}`);
  // Relative paths start at the session's folder, which can be below the project's.
  assert.equal(filesDecide(root, join(root, "src"))("mcp__fs__write_file", { path: "../CLAUDE.md", content: "x" }), "ask");
});

test("files: written text is checked for secrets, other text is not", () => {
  const d = filesDecide(fileRepo());
  const key = "AKIA" + "ABCDEFGHIJKLMNOP";
  assert.equal(d("mcp__filesystem__write_file", { path: "src/b.ts", content: `const k = "${key}"` }), "deny");
  assert.equal(d("mcp__plugin_xcode_xcode__XcodeUpdate", { filePath: "src/a.ts", oldString: "a", newString: key }), "deny");
  assert.equal(d("mcp__notes__search", { path: "notes", query: key }), "allow");
});

test("files: a project's own lists count, and the hook answers for MCP tools and MCP resources", () => {
  const root = fileRepo();
  writeFile(root, ".claude/ideal-agentic-env.json", JSON.stringify({ protectedPaths: ["infra/**"], secretFiles: ["**/service-account.json"] }));
  const env = { CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_DATA: tempDir("iae-data-") };
  const run = (tool_name, tool_input) => runHook("mcp-guard.mjs", { session_id: "s1", tool_name, tool_input, cwd: root }, { env });
  assert.equal(decisionOf(run("mcp__fs__write_file", { path: "infra/main.tf", content: "x" })), "ask");
  assert.equal(decisionOf(run("mcp__fs__read_file", { path: "service-account.json" })), "deny");
  const env1 = run("mcp__plugin_xcode_xcode__XcodeRead", { filePath: ".env" });
  assert.equal(decisionOf(env1), "deny");
  assert.match(env1.json.hookSpecificOutput.permissionDecisionReason, /^\[core:mcp-guard\] \.env is a secret file/);
  assert.equal(decisionOf(run("ReadMcpResourceTool", { server: "filesystem", uri: `${pathToFileURL(join(root, ".env"))}` })), "deny");
  assert.equal(decisionOf(run("ReadMcpResourceTool", { server: "filesystem", uri: `${pathToFileURL(join(root, "README.md"))}` })), "allow");
  assert.equal(decisionOf(run("mcp__fs__read_file", { path: "README.md" })), "allow");
});
