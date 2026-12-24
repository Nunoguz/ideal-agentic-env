// Puts the fragments of design's ui-build references into pages: node build.mjs <folder>
// The references show these files; ui-verify opens the pages in real browsers (scripts/ui-patterns-check.mjs).
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOKENS = join(HERE, "../../plugins/design/skills/design-direction/references/tokens.template.css");
const out = process.argv[2];
if (!out) throw new Error("usage: node build.mjs <folder>");
mkdirSync(out, { recursive: true });
copyFileSync(TOKENS, join(out, "tokens.css"));
const base = `body { margin: 0; padding: var(--space-5) var(--gutter); font: var(--text-md)/var(--leading-normal) var(--font-sans); color: var(--color-text); background: var(--color-bg); }
a { color: var(--color-accent); } :focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }`;
for (const name of ["form", "table", "chart", "icons"])
  writeFileSync(join(out, `${name}.html`), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${name}</title><link rel="stylesheet" href="tokens.css"><style>${base}</style></head>
<body><main><h1>Pattern: ${name}</h1><p id="people"><a href="${name}.html">Reload</a></p>
${readFileSync(join(HERE, `${name}.html`), "utf8")}</main></body></html>
`);
copyFileSync(join(HERE, "mail.html"), join(out, "mail.html"));
