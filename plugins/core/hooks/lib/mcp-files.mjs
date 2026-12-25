// Files reached through an MCP server (ADR-0036): the answers of read-guard and edit-guard when the file tool belongs to
// a server instead of Claude Code. A server's tools have no fixed schema, so the rules look for inputs that name a file.
// They see what the call says, not what the server does with it.
import { existsSync } from "node:fs";
import { isAbsolute, join, parse, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { READ, strings, toolWords } from "./mcp-rules.mjs";
import { isOutside, relPosix, toPosix } from "./paths.mjs";
import { isSecretFile, scanContent } from "./secret-rules.mjs";
import { checkTarget } from "./shell-findings.mjs";

const WRITE = new Set([
  "write", "create", "update", "edit", "append", "insert", "replace", "overwrite", "patch", "modify", "save", "put", "set", "add", "apply", "touch",
  "delete", "remove", "rm", "destroy", "truncate", "move", "mv", "rename", "copy", "cp", "mkdir", "make", "push", "commit", "stage",
]);
const COPY = ["move", "mv", "rename", "copy", "cp"];
const PATH_WORD = new Set(["path", "paths", "file", "files", "filepath", "filepaths", "filename", "filenames", "uri", "uris", "source", "src", "destination", "dest", "directory", "dir", "folder"]);
const TARGET_WORD = ["destination", "dest", "new", "to", "target"];

const keyWords = (key) => key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The file a value names, or null: a URL other than file:, text of several lines and very long text are not paths. */
function asPath(value) {
  if (!value || value.length > 4096 || /[\r\n\0]/.test(value)) return null;
  if (/^file:/i.test(value)) {
    try {
      return fileURLToPath(value);
    } catch {
      return value.replace(/^file:\/*/i, "/"); // not a valid file URL here; its text still names the file
    }
  }
  return /^[a-z][a-z0-9+.-]+:\/\//i.test(value) ? null : value;
}

/**
 * Where a path may lead. Some servers have a root of their own: Xcode's paths start with the project's name, others with
 * a "/" that means the project. When the first folder does not exist, the path is read without it (or below the project) too.
 */
function places(path, root, base) {
  const p = toPosix(path);
  const abs = resolve(base, path);
  const out = [abs];
  const [first, ...rest] = p.replace(/^\/+/, "").split("/");
  if (isAbsolute(path)) {
    if (isOutside(relPosix(root, abs)) && !existsSync(join(parse(abs).root, first))) out.push(join(root, first, ...rest));
  } else if (rest.length && !first.startsWith(".") && !existsSync(join(base, first))) out.push(join(root, ...rest));
  return out;
}

/** Findings for the files one MCP tool call names. */
export function checkMcpFiles(toolName, input, { root, cwd, cfg }) {
  const words = toolWords(toolName);
  const has = (list) => list.some((w) => words.includes(w));
  const writes = !READ.has(words[0]) && words.some((w) => WRITE.has(w));
  const intoGit = writes && (has(["git", "commit", "push", "stage"]) || typeof input?.branch === "string");
  const findings = [];
  const texts = [];
  let named = false;
  for (const [key, text] of strings(input)) {
    const kw = keyWords(key);
    const path = PATH_WORD.has(kw.at(-1)) ? asPath(text) : null;
    if (!path) {
      texts.push(text);
      continue;
    }
    named = true;
    if (isSecretFile(path, cfg, root)) {
      const copiedFrom = has(COPY) && !kw.some((w) => TARGET_WORD.includes(w));
      if (intoGit) findings.push({ decision: "deny", reason: `${path} is a secret file; secrets never enter git` });
      else if (writes && !copiedFrom) findings.push({ decision: "ask", reason: `${path} is a secret file; only change it if the user asked you to` });
      else findings.push({ decision: "deny", reason: `${path} is a secret file; ask the user for the specific non-secret value you need` });
    }
    if (writes) findings.push(...places(path, root, cwd || root).map((abs) => checkTarget(root, abs, cfg)));
  }
  // What edit-guard checks in written text. Only where a file is written: other tools' text is not a file's content.
  if (writes && named) findings.push(...texts.flatMap(scanContent));
  return findings.filter(Boolean);
}
