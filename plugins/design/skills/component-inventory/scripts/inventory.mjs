#!/usr/bin/env node
// Component inventory (ideal-agentic-env, design:component-inventory). Reads the source files, writes one document.
//   node inventory.mjs [folder] [--out docs/design/components.md] [--json]
//   node inventory.mjs [folder] --gallery <gallery file>     which shared components the gallery page does not show
// It lists the UI components of a React, React Native, Vue or Svelte project: file, props, variants and where each is used, and
// what may exist twice: several components for one job, nearly the same markup, native elements beside a component made for
// them, and one long class list repeated in many places. Everything it names is a candidate; a person decides.
// It reads text, not types: components made by a factory, a dynamic import or a name built at run time can be missed.
// In the document only the part between the two markers is written again; what stands around it is kept.
// Exit: 0 done, 1 components missing in the gallery, 2 wrong use or no component. Zero dependencies, Node >= 20.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const UI = /\.(?:tsx|jsx|vue|svelte)$/;
const SKIP = /(?:^|\/)(?:node_modules|dist|build|out|coverage|\.next|\.nuxt|\.output|\.svelte-kit|\.expo|storybook-static)\/|\.(?:test|spec|stories|story|d)\.[a-z]+$|(?:^|\/)__(?:tests|mocks)__\//;
// Files the framework calls by itself: pages and layouts, not parts to reuse.
const PAGE = /(?:^|\/)(?:page|layout|template|loading|error|global-error|not-found|default|opengraph-image|twitter-image|icon|apple-icon|\+page|\+layout|\+error|_layout|_app|_document|App|main)\.(?:tsx|jsx|vue|svelte)$|(?:^|\/)(?:pages|views|routes|screens|layouts)\/|(?:^|\/)(?:src\/)?app\/(?!.*(?:components|ui|_components)\/)[^/].*\.(?:vue)$/;

// Words that name the same job. The first one names the group.
const JOBS = [
  ["button", "btn", "cta"], ["card", "tile", "panel"], ["dialog", "modal", "popup", "lightbox"], ["drawer", "sheet", "sidebar"],
  ["input", "textfield", "textbox"], ["select", "dropdown", "combobox", "picker"], ["badge", "tag", "chip", "pill", "label"],
  ["toast", "snackbar", "notification"], ["alert", "banner", "callout", "notice"], ["spinner", "loader", "loading", "skeleton"],
  ["table", "datagrid", "grid"], ["tabs", "segmented"], ["tooltip", "popover", "hint"], ["avatar"], ["empty", "placeholder", "nodata"],
  ["pagination", "pager"], ["switch", "toggle"], ["breadcrumb", "breadcrumbs"], ["accordion", "disclosure", "collapsible"],
];
const NATIVE = { button: "button", input: "input", select: "select", textarea: "input", table: "table", dialog: "dialog" };

const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[\s_-]+/);
/** The job of a component by its name: the last word that names one ("CardButton" is a button). */
export function jobOf(name) {
  const w = words(name);
  for (let i = w.length - 1; i >= 0; i--) {
    const pair = (w[i - 1] ?? "") + w[i];
    const hit = JOBS.find((j) => j.includes(w[i]) || j.includes(pair) || j.includes(w[i].replace(/s$/, "")));
    if (hit) return hit[0];
  }
  return null;
}

const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, "").replace(/(^|[^:"'`\w])\/\/[^\n]*/g, "$1");
/** The text between the bracket at `from` and its partner, brackets not included. */
function inside(text, from) {
  const pairs = { "(": ")", "{": "}", "[": "]" };
  const open = [pairs[text[from]]];
  for (let i = from + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === "\\") i++;
    } else if (pairs[c]) open.push(pairs[c]);
    else if (c === open.at(-1)) {
      open.pop();
      if (!open.length) return text.slice(from + 1, i);
    }
  }
  return "";
}
/** Splits at commas, semicolons or line ends that are not inside a bracket or a text. */
function parts(text) {
  const out = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (const c of text) {
    if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("({[<".includes(c)) depth++;
    else if (")}]>".includes(c)) depth--;
    if (!quote && depth <= 0 && (c === "," || c === ";" || c === "\n")) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  return [...out, cur].map((s) => s.trim()).filter(Boolean);
}
const nameOf = (part) => /^(?:readonly\s+)?["']?([A-Za-z_$][\w$-]*)["']?/.exec(part)?.[1];
const pattern = (body) => parts(body).filter((p) => !p.startsWith("...")).map(nameOf).filter(Boolean);
/** { prop: ["a", "b"] } for props whose type is a union of texts. */
function unions(text) {
  const out = {};
  for (const m of text.matchAll(/\b([A-Za-z_]\w*)\??:\s*\|?\s*((?:"[^"\n]*"|'[^'\n]*')(?:\s*\|\s*(?:"[^"\n]*"|'[^'\n]*'))+)/g)) out[m[1]] ??= m[2].split("|").map((v) => v.trim().slice(1, -1));
  return out;
}

const DEFINED = [
  /^(export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Z]\w*)/gm,
  /^(export\s+(?:default\s+)?)?class\s+([A-Z]\w*)\s+extends\s+(?:React\.)?(?:Pure)?Component\b/gm,
  /^(export\s+)?const\s+([A-Z]\w*)\s*(?::[^=\n]+)?=\s*(?:(?:React\.)?(?:memo|forwardRef)\b|styled\b|(?:async\s*)?(?:<[^>\n]*>\s*)?\(|\w+\s*=>|function\b)/gm,
];
const MARKUP = /<(?:[A-Za-z][\w.:-]*[\s/>]|>)|\bcreateElement\(|\bstyled[.(]/;

/** The components of one file: [{ name, exported, props, variants, body }] */
export function componentsOf(file, source) {
  const text = noComments(source);
  if (/\.(?:vue|svelte)$/.test(file)) {
    const base = basename(file).replace(/\.\w+$/, "");
    const name = (base === "index" ? basename(dirname(file)) : base).replace(/(?:^|[-_])(\w)/g, (_, c) => c.toUpperCase());
    const script = [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
    const props = new Set([...script.matchAll(/^\s*export\s+let\s+(\w+)/gm)].map((m) => m[1]));
    for (const m of script.matchAll(/\bdefineProps\s*(?:<\s*(\{))?\s*(\(\s*[{[])?/g)) {
      const at = m.index + m[0].trimEnd().length - 1;
      const inner = inside(script, at);
      for (const p of m[2]?.endsWith("[") ? [...inner.matchAll(/["']([\w-]+)["']/g)].map((x) => x[1]) : pattern(inner)) props.add(p);
    }
    const runes = /\blet\s*(\{)[\s\S]*?=\s*\$props\(/.exec(script);
    if (runes) for (const p of pattern(inside(script, runes.index + runes[0].indexOf("{")))) props.add(p);
    return [{ name, exported: true, props: [...props], variants: unions(script), body: text.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "") }];
  }
  const found = DEFINED.flatMap((re) => [...text.matchAll(re)].map((m) => ({ at: m.index, name: m[2], exported: Boolean(m[1]), head: m[0] }))).sort((a, b) => a.at - b.at);
  const later = new Set([...text.matchAll(/^export\s*\{([^}]*)\}/gm)].flatMap((m) => m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0])));
  for (const m of text.matchAll(/^export\s+default\s+(?:(?:React\.)?memo\(\s*)?([A-Z]\w*)/gm)) later.add(m[1]);
  return found
    .map((f) => {
      // A component ends where the next statement at the start of a line begins.
      const rest = text.slice(f.at + f.head.length);
      const end = rest.search(/\n(?:export|const|let|function|class|interface|type|async function|declare|enum)\b/);
      const body = f.head + (end < 0 ? rest : rest.slice(0, end));
      const open = body.indexOf("({");
      const type = new RegExp(`(?:interface|type)\\s+${f.name}Props\\b[^{]*(\\{)`).exec(text); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- f.name matched \w+
      const typed = type ? inside(text, type.index + type[0].length - 1) : "";
      const taken = open >= 0 && open < body.search(/=>|\)\s*(?::[^{]*)?\{/) + 2 ? pattern(inside(body, open + 1)) : [];
      return { name: f.name, exported: f.exported || later.has(f.name), props: [...new Set([...taken, ...pattern(typed)])], variants: { ...unions(body), ...unions(typed) }, body };
    })
    .filter((c) => MARKUP.test(c.body) && !/^[A-Z0-9_]+$/.test(c.name.length > 1 ? c.name : "x"));
}

const classLists = (text) => [...text.matchAll(/\bclass(?:Name)?=(?:"([^"]+)"|\{?\s*["'`]([^"'`$]+)["'`])/g)].map((m) => (m[1] ?? m[2]).trim().split(/\s+/).sort());
const shape = (body) => new Set([...[...body.matchAll(/<([A-Za-z][\w.:-]*)/g)].map((m) => `<${m[1]}`), ...classLists(body).flat()]);
const alike = (a, b) => {
  const both = [...a].filter((x) => b.has(x)).length;
  return both / (a.size + b.size - both);
};
const count = (text, tag) => text.split(`<${tag}`).slice(1).filter((rest) => /^[\s/>]/.test(rest)).length;
const kebab = (name) => words(name).join("-");

/** Everything the document says, from [{ file, source }]. */
export function inventory(files) {
  const read = files.map((f) => ({ ...f, text: noComments(f.source), page: f.page || PAGE.test(f.file) }));
  const all = read.flatMap((f) => componentsOf(f.file, f.source).map((c) => ({ ...c, file: f.file, page: f.page })));
  for (const c of all) {
    const tags = /\.vue$/.test(c.file) ? [...new Set([c.name, kebab(c.name)])].filter((t) => t === c.name || t.includes("-")) : [c.name];
    c.uses = read.map((f) => ({ file: f.file, n: tags.reduce((n, t) => n + count(f.text, t), 0) })).filter((u) => u.n);
    c.total = c.uses.reduce((n, u) => n + u.n, 0);
    c.job = jobOf(c.name);
  }
  const parts = all.filter((c) => !c.page && c.exported);
  const isShared = (c) => c.uses.filter((u) => u.file !== c.file).length > 1 || /(?:^|\/)(?:ui|components|design-system)\//.test(c.file);
  const shared = parts.filter(isShared).sort((a, b) => a.name.localeCompare(b.name, "en") || a.file.localeCompare(b.file, "en"));

  const twice = [];
  const names = parts.reduce((m, c) => m.set(c.name, [...(m.get(c.name) ?? []), c]), new Map());
  for (const [name, list] of names) if (list.length > 1) twice.push({ why: "the same name", components: list, name });
  const jobs = new Map();
  for (const c of all.filter((x) => !x.page && x.job)) jobs.set(c.job, [...(jobs.get(c.job) ?? []), c]);
  for (const [job, list] of jobs) if (new Set(list.map((c) => c.name)).size > 1 && new Set(list.map((c) => c.file)).size > 1) twice.push({ why: `for the job "${job}"`, components: list });
  const shapes = all.filter((c) => !c.page).map((c) => ({ c, set: shape(c.body) })).filter((s) => s.set.size >= 6);
  for (let i = 0; i < shapes.length; i++)
    for (let j = i + 1; j < shapes.length; j++) {
      const like = alike(shapes[i].set, shapes[j].set);
      if (like >= 0.7) twice.push({ why: `${Math.round(like * 100)}% the same elements and classes`, components: [shapes[i].c, shapes[j].c] });
    }

  const native = [];
  for (const [tag, job] of Object.entries(NATIVE)) {
    const made = parts.filter((c) => c.job === job && count(c.body, tag));
    if (!made.length) continue;
    const own = new Set(all.filter((c) => c.job === job).map((c) => c.file));
    const places = read.map((f) => ({ file: f.file, n: own.has(f.file) ? 0 : count(f.text, tag) })).filter((u) => u.n);
    if (places.length) native.push({ tag, components: [...new Set(made.map((c) => c.name))], places });
  }

  const lists = new Map();
  for (const f of read) for (const l of classLists(f.text)) if (l.length >= 5) lists.set(l.join(" "), [...(lists.get(l.join(" ")) ?? []), f.file]);
  const repeated = [...lists].filter(([, at]) => at.length >= 3).map(([classes, at]) => ({ classes, n: at.length, files: [...new Set(at)] })).sort((a, b) => b.n - a.n);
  const unused = parts.filter((c) => !c.total).sort((a, b) => a.name.localeCompare(b.name, "en"));
  return { files: files.length, components: all.length, shared, twice, native, repeated, unused };
}

/** The shared components that the gallery does not show. A line `gallery: skip <Name> <reason>` excuses one. */
export function missingIn(gallery, { shared }) {
  const text = noComments(gallery);
  const skipped = new Set([...gallery.matchAll(/gallery:\s*skip\s+(\w+)\s+\S/g)].map((m) => m[1]));
  return shared.filter((c) => !skipped.has(c.name) && !count(text, c.name) && !count(text, kebab(c.name)));
}

const START = "<!-- inventory:start (written by design:component-inventory; edits here are lost) -->";
const END = "<!-- inventory:end -->";
const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim() || "-";
const table = (head, rows) => (rows.length ? [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n") : "_None._");
const some = (list, n = 4) => list.slice(0, n).join(", ") + (list.length > n ? ` and ${list.length - n} more` : "");
export function toMarkdown(r) {
  const variants = (c) => Object.entries(c.variants).map(([k, v]) => `${k}: ${v.join(" / ")}`).join("; ");
  return `${START}

${r.components} components in ${r.files} files, ${r.shared.length} of them shared. The lists below are candidates found by reading the source, not a verdict.

### Shared components

${table(["Component", "File", "Props", "Variants", "Used"], r.shared.map((c) => [`\`${c.name}\``, c.file, some(c.props, 8), variants(c), `${c.total}x in ${c.uses.length} file(s)`]))}

### Perhaps the same thing twice

${table(["Why", "Components"], r.twice.map((t) => [t.why, t.components.map((c) => `\`${c.name}\` (${c.file}, ${c.total}x)`).join(", ")]))}

### Native elements beside a component made for them

${table(["Element", "Component", "Places"], r.native.map((n) => [`\`<${n.tag}>\``, n.components.map((c) => `\`${c}\``).join(", "), some(n.places.map((p) => `${p.file} (${p.n})`))]))}

### Class lists repeated three times or more

${table(["Times", "Classes", "Files"], r.repeated.slice(0, 20).map((x) => [x.n, `\`${x.classes}\``, some(x.files)]))}

### Exported and used nowhere

${table(["Component", "File"], r.unused.map((c) => [`\`${c.name}\``, c.file]))}

${END}`;
}
const INTRO = `# Components

What exists, so that nobody builds it a second time. Look here before you add a component; \`DESIGN.md\` holds the look.

## Decisions

Written by hand, kept by the script: for each job, the component to use, and what is being replaced by it.

| Job | Use | Instead of | Decided |
| --- | --- | --- | --- |

## Inventory
`;
export function merge(existing, block) {
  if (!existing) return `${INTRO}\n${block}\n`;
  const [a, b] = [existing.indexOf("<!-- inventory:start"), existing.indexOf(END)];
  return a >= 0 && b > a ? existing.slice(0, a) + block + existing.slice(b + END.length) : `${existing.trimEnd()}\n\n${block}\n`;
}

function sources(root) {
  const git = spawnSync("git", ["-c", "core.quotepath=off", "ls-files", "-co", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (/^(?:node_modules|\.git)$/.test(e.name) ? [] : e.isDirectory() ? walk(join(d, e.name)) : [relative(root, join(d, e.name))]));
  const list = git.status === 0 ? git.stdout.split("\n") : walk(root);
  const files = [...new Set(list.map((f) => f.replaceAll("\\", "/")))].filter((f) => UI.test(f) && !SKIP.test(f) && existsSync(join(root, f))).sort();
  return files.map((file) => ({ file, page: isRoute(root, file), source: readFileSync(join(root, file), "utf8").replaceAll("\r\n", "\n") }));
}
/** With Expo Router every file under app/ is a screen, whatever its name. */
function isRoute(root, file) {
  const at = /^(.*?)(?:src\/)?app\//.exec(file);
  const manifest = at && join(root, at[1], "package.json");
  return Boolean(manifest && existsSync(manifest) && /"expo-router"\s*:/.test(readFileSync(manifest, "utf8")));
}

const USAGE = "usage: node inventory.mjs [folder] [--out <file>] [--json] | [folder] --gallery <file>";
/** Runs as the CLI does. Returns { code, lines }. */
export function run(argv, cwd = process.cwd()) {
  let folder = ".";
  let out = "docs/design/components.md";
  let gallery = null;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--json") json = true;
    else if (argv[i] === "--out" && argv[i + 1]) out = argv[++i];
    else if (argv[i] === "--gallery" && argv[i + 1]) gallery = argv[++i];
    else if (argv[i].startsWith("-")) return { code: 2, lines: [USAGE] };
    else folder = argv[i];
  }
  const root = resolve(cwd, folder);
  if (!existsSync(root)) return { code: 2, lines: [`inventory: ${folder} does not exist`] };
  const page = gallery && resolve(root, gallery);
  if (page && !existsSync(page)) return { code: 2, lines: [`inventory: ${gallery} does not exist`] };
  // The gallery uses every component, so it would make each look used.
  const files = sources(root).filter((f) => !/(?:^|\/)gallery(?:\/|\.\w+$)/i.test(f.file) && (!page || resolve(root, f.file) !== page));
  const r = inventory(files);
  if (!r.components) return { code: 2, lines: [`inventory: no component found in ${files.length} UI file(s) of ${folder}`] };
  if (page) {
    const missing = missingIn(readFileSync(page, "utf8"), r);
    if (!missing.length) return { code: 0, lines: [`inventory: the gallery shows all ${r.shared.length} shared components`] };
    return { code: 1, lines: [`inventory: ${missing.length} of ${r.shared.length} shared components are not in ${gallery}:`, ...missing.map((c) => `  ${c.name} (${c.file})`), "add them, or write `gallery: skip <Name> <reason>` in a comment there"] };
  }
  if (json) return { code: 0, lines: [JSON.stringify(r, (k, v) => (k === "body" ? undefined : v), 2)] };
  const file = resolve(root, out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, merge(existsSync(file) ? readFileSync(file, "utf8").replaceAll("\r\n", "\n") : "", toMarkdown(r)));
  return { code: 0, lines: [`inventory: wrote ${relative(cwd, file) || file} (${r.shared.length} shared components, ${r.twice.length} possible duplicates, ${r.unused.length} unused)`] };
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  const r = run(process.argv.slice(2));
  for (const l of r.lines) (r.code ? console.error : console.log)(l);
  process.exitCode = r.code;
}
