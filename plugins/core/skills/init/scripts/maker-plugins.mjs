// Plugins from a platform's own maker that /core:plugins may offer (ADR-0035): which projects they fit, which version
// we read, and whether the catalog on this machine still points at that version. Nothing here installs anything.
// The words to say before offering one are in ../../plugins/references/official-plugins.md; a test keeps the two in step.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const CATALOG = "claude-plugins-official";

export const MAKER_PLUGINS = [
  { name: "unity", maker: "Unity Technologies", engine: "unity", reviewed: "81b6079e465246dbca42987469e80b71c2cca9d2" },
  { name: "unreal-engine-skills-for-claude-code", maker: "Epic Games", engine: "unreal", reviewed: "0e27bde2b55c5d3f6948532f4296aaa3654d8f4b" },
];

const MARKERS = { unity: /^(.*\/)?ProjectSettings\/ProjectVersion\.txt$/, unreal: /^(.*\/)?[^/]+\.uproject$/ };

/** Folders ("" is the root, else "a/b/") that hold a Unity or Unreal project, from a list of relative file paths. */
export function engineRoots(files) {
  const of = (re) => [...new Set(files.map((f) => re.exec(f.replace(/\\/g, "/"))).filter(Boolean).map((m) => m[1] ?? ""))].sort();
  return { unity: of(MARKERS.unity), unreal: of(MARKERS.unreal) };
}

/** Unity and Unreal write .sln and .csproj files into the project's own folder. They do not make it a .NET project. */
export function isEngineGenerated(file, roots) {
  const f = file.replace(/\\/g, "/");
  if (!/\.(slnx?|csproj)$/.test(f)) return false;
  return [...roots.unity, ...roots.unreal].some((r) => f.startsWith(r) && (!f.slice(r.length).includes("/") || f.slice(r.length).startsWith("Intermediate/")));
}

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

/**
 * The maker plugins that fit this project and are not enabled in it yet. `catalog` compares the version we read with the
 * one this machine's copy of the official catalog would install: "reviewed", "changed", or "unknown" (no copy here).
 */
export function makerOffers(root, engines, configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")) {
  const enabled = readJson(join(root, ".claude", "settings.json"))?.enabledPlugins ?? {};
  const entries = readJson(join(configDir, "plugins", "marketplaces", CATALOG, ".claude-plugin", "marketplace.json"))?.plugins;
  return MAKER_PLUGINS.filter((p) => engines[p.engine]?.length && !enabled[`${p.name}@${CATALOG}`]).map((p) => {
    const sha = Array.isArray(entries) ? entries.find((e) => e?.name === p.name)?.source?.sha : undefined;
    return { name: p.name, maker: p.maker, reviewed: p.reviewed, catalog: !sha ? "unknown" : sha === p.reviewed ? "reviewed" : "changed" };
  });
}
