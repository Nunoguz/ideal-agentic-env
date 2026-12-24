// Plugins from a platform's own maker that /core:plugins may offer (ADR-0035): which projects they fit, which version
// we read, and whether the catalog on this machine still points at that version. Nothing here installs anything.
// The words to say before offering one are in ../../plugins/references/official-plugins.md; a test keeps the two in step.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const CATALOG = "claude-plugins-official";

export const MAKER_PLUGINS = [
  { name: "unity", maker: "Unity Technologies", engine: "unity", reviewed: "81b6079e465246dbca42987469e80b71c2cca9d2" },
  { name: "unreal-engine-skills-for-claude-code", maker: "Epic Games", engine: "unreal", reviewed: "0e27bde2b55c5d3f6948532f4296aaa3654d8f4b" },
  // Its content comes from the installed Xcode, so the version we read is an Xcode build (27.1), not a commit.
  { name: "xcode", maker: "Apple", engine: "xcode", reviewed: "27A9275" },
];

const MARKERS = { unity: /^(.*\/)?ProjectSettings\/ProjectVersion\.txt$/, unreal: /^(.*\/)?[^/]+\.uproject$/, xcode: /^(.*\/)?[^/]+\.(?:xcodeproj|xcworkspace)(?:\/|$)/ };

/**
 * Folders ("" is the root, else "a/b/") that hold a Unity, Unreal or Xcode project, from a list of relative paths.
 * An Xcode project that Unity or Unreal exported is theirs, not one of its own.
 */
export function engineRoots(files) {
  const of = (re) => [...new Set(files.map((f) => re.exec(f.replace(/\\/g, "/"))).filter(Boolean).map((m) => m[1] ?? ""))].sort();
  const unity = of(MARKERS.unity);
  const unreal = of(MARKERS.unreal);
  const xcode = of(MARKERS.xcode).filter((r) => !/\.xcodeproj\//.test(r) && ![...unity, ...unreal].some((e) => r.startsWith(e)));
  return { unity, unreal, xcode };
}

/** Unity and Unreal write .sln and .csproj files into the project's own folder and export Xcode projects. Those say nothing about the stack. */
export function isEngineGenerated(file, roots) {
  const f = file.replace(/\\/g, "/");
  const exported = /\.(xcodeproj|xcworkspace)$/.test(f);
  if (!exported && !/\.(slnx?|csproj)$/.test(f)) return false;
  return [...roots.unity, ...roots.unreal].some((r) => f.startsWith(r) && (exported || !f.slice(r.length).includes("/") || f.slice(r.length).startsWith("Intermediate/")));
}

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

/** The build number of the installed Xcode, or undefined (another system, no Xcode). */
function installedXcode() {
  if (process.platform !== "darwin") return undefined;
  const r = spawnSync("xcodebuild", ["-version"], { encoding: "utf8", timeout: 10000 });
  return /^Build version (\S+)/m.exec(r.stdout ?? "")?.[1];
}

/**
 * The maker plugins that fit this project and are not enabled in it yet. `catalog` compares the version we read with the
 * one this machine would install (its copy of the official catalog; for xcode, the installed Xcode): "reviewed",
 * "changed", or "unknown" (nothing here to compare with).
 */
export function makerOffers(root, engines, configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), xcodeBuild = installedXcode) {
  const enabled = readJson(join(root, ".claude", "settings.json"))?.enabledPlugins ?? {};
  const entries = readJson(join(configDir, "plugins", "marketplaces", CATALOG, ".claude-plugin", "marketplace.json"))?.plugins;
  return MAKER_PLUGINS.filter((p) => engines[p.engine]?.length && !enabled[`${p.name}@${CATALOG}`]).map((p) => {
    const sha = p.engine === "xcode" ? xcodeBuild() : Array.isArray(entries) ? entries.find((e) => e?.name === p.name)?.source?.sha : undefined;
    return { name: p.name, maker: p.maker, reviewed: p.reviewed, catalog: !sha ? "unknown" : sha === p.reviewed ? "reviewed" : "changed" };
  });
}
