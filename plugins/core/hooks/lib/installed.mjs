// Which plugins of this marketplace does the project enable that this machine has not installed? Since Claude Code
// 2.1.349 an interactive session does not load them and says so only in /plugin's Errors tab.
import { readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const SUFFIX = "@ideal-agentic-env";

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const real = (p) => {
  try {
    return realpathSync(resolve(p));
  } catch {
    return resolve(p);
  }
};

/** The project's folder and, in a git worktree, the main checkout: a project-scope install there counts here too. */
function projectRoots(root) {
  const roots = [real(root)];
  try {
    const main = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(readFileSync(join(root, ".git"), "utf8"))?.[1];
    if (main) roots.push(real(resolve(root, main)));
  } catch {
    // .git is a directory (a normal checkout) or missing.
  }
  return roots;
}

/** Names (without the marketplace) of enabled plugins that are not installed; [] when the registry cannot be read. */
export function missingPlugins(root) {
  const registry = readJson(join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "plugins", "installed_plugins.json"))?.plugins;
  if (!registry) return [];
  const enabled = {
    ...readJson(join(root, ".claude", "settings.json"))?.enabledPlugins,
    ...readJson(join(root, ".claude", "settings.local.json"))?.enabledPlugins,
  };
  const roots = projectRoots(root);
  const here = (e) => !e.projectPath || roots.includes(real(e.projectPath));
  return Object.keys(enabled)
    .filter((k) => enabled[k] && k.endsWith(SUFFIX) && k !== `core${SUFFIX}` && !(registry[k] ?? []).some(here))
    .map((k) => k.slice(0, -SUFFIX.length));
}
