// Rules for MCP tool calls: the actions shell-guard asks about, when they arrive through an MCP server instead of a
// shell (ADR-0029). A server's name is chosen by whoever adds it, so the rules read the tool's name and input.
// They cover clear names only; a tool called "execute" with an opaque payload is not recognised.
import { PROTECTED_BRANCH, checkSql } from "./command-rules.mjs";

const ask = (reason) => ({ decision: "ask", reason });

export const READ = new Set(["get", "list", "search", "read", "describe", "fetch", "find", "view", "show", "check", "count", "explain", "download", "lookup"]);
const DESTROY = ["delete", "remove", "destroy", "drop", "purge", "wipe", "reset", "truncate"];
// Things whose loss is hard to undo. Comments, labels, messages and list items are left out on purpose.
const VALUABLE = new Set(
  ["repository", "repo", "branch", "tag", "release", "project", "database", "db", "table", "schema", "collection", "bucket", "volume", "disk", "snapshot", "backup", "cluster", "namespace", "environment", "instance", "server", "service", "deployment", "site", "app", "application", "stack", "secret", "organization", "workspace"],
);
const SQL_KEYS = /^(sql|statements?|queries|sql_?statements?|sql_?query)$/i;
const SQL_START = /^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*(?:with|select|insert|update|delete|drop|truncate|alter|create|grant|revoke|begin|do|merge|call)\b/i;
const SQL_TOOL = ["sql", "query", "execute", "run", "db", "database", "postgres", "mysql", "migration"];
const SHELL_TOOL = ["run", "exec", "execute", "command", "shell", "terminal", "process", "bash", "powershell"];

/** "mcp__github__merge_pull_request" → ["merge", "pull", "request"]; camelCase and kebab-case split the same way. */
export function toolWords(toolName) {
  const tool = String(toolName).split("__").slice(2).join("_");
  return tool
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const singular = (w) => (w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.replace(/s$/, ""));

function byName(words, input) {
  if (!words.length || READ.has(words[0])) return null;
  const has = (...list) => list.some((w) => words.includes(w));
  const last = singular(words.at(-1));
  if (has("merge", "accept") && (has("pull", "pr", "mr", "branch") || (has("merge") && has("request", "requests")))) return ask("merging is a human decision");
  if (has("kubectl", "helm") && has("delete", "uninstall")) return ask(`${words.join(" ")} removes cluster resources`);
  if (has(...DESTROY) && VALUABLE.has(last)) return ask(`${words.join(" ")} may not be recoverable`);
  if (has("secret", "secrets") && has("create", "update", "set", "put", "add", "write", "rotate")) return ask("changing a secret");
  if (has("create", "publish") && last === "release") return ask("publishing a release");
  if (words[0] === "publish" && has("package", "npm", "app", "site")) return ask("publishing");
  if (["deploy", "redeploy", "rollback", "promote"].includes(words[0])) return ask(`${words.join(" ")} changes a running environment`);
  if (has("migration", "migrations") && has("apply", "run", "complete", "execute")) return ask("running a database migration");
  if (has("push", "commit", "create", "update", "delete") && has("file", "files", "commit", "contents") && PROTECTED_BRANCH.test(String(input?.branch ?? "")))
    return ask(`writing to protected branch ${input.branch} bypasses pull-request review and CI`);
  return null;
}

/** Strings in the input (nested up to a few levels) with the key they sit under; list items keep their list's key. */
export function* strings(value, key = "", depth = 0) {
  if (typeof value === "string") yield [key, value];
  else if (value && typeof value === "object" && depth < 5) for (const [k, v] of Object.entries(value)) yield* strings(v, Array.isArray(value) ? key : k, depth + 1);
}

/** Findings for one MCP tool call. `shell(command)` returns shell-guard's findings, for tools that run a command. */
export function checkMcp(toolName, input, shell = () => []) {
  const words = toolWords(toolName);
  const uses = (list) => list.some((w) => words.includes(w));
  const findings = [byName(words, input)];
  for (const [key, text] of strings(input)) {
    if (SQL_KEYS.test(key) || (/^query$/i.test(key) && uses(SQL_TOOL) && SQL_START.test(text))) findings.push(...checkSql(text));
    else if (/^(command|cmd|script)$/i.test(key) && uses(SHELL_TOOL)) findings.push(...shell(text));
  }
  return findings.filter(Boolean);
}
