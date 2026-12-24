#!/usr/bin/env node
// Checks e-mail templates as a mail program sees them (ideal-agentic-env, design:ui-build). Reads files, changes nothing.
//   node mail-check.mjs <rendered .html file>...      a .txt file with the same name is the text version
// Give it the finished HTML that would be sent, with invented data, not the template source.
// Errors: things mail programs remove or that lock people out (scripts, forms, style sheets from outside, web fonts as the only
// font, position and flex layouts, images without alt or size, relative or http addresses, links without text, no text version,
// over 102 KB, which Gmail cuts off). Warnings: no language, no hidden preview line, no dark mode, wider than 640 pixels.
// Exit: 0 no error, 1 errors, 2 wrong use. Zero dependencies, Node >= 20.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const GMAIL_CUTS_AT = 102 * 1024;
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].slice(1).map((m) => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? ""]));
const tags = (html, name) => [...html.matchAll(/<([a-z][\w-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].filter((m) => m[1].toLowerCase() === name).map((m) => ({ at: m.index, tag: m[0], attrs: attributes(m[0]) }));

/** [{ level, code, text }] for the HTML that is sent; `text` is the text version or null. */
export function checkMail(html, text = null) {
  const found = [];
  const say = (level, code, message) => found.push({ level, code, text: message });
  const shown = html.replace(/<!--(?!\[if)[\s\S]*?-->/g, "");
  for (const [name, why] of [["script", "is removed"], ["form", "does not work in many programs; link to a page"], ["iframe", "is removed"], ["video", "is not played by most programs; use a picture with a link"], ["svg", "is not shown by Gmail and Outlook; use PNG"]])
    if (tags(shown, name).length) say("ERROR", "not-allowed", `<${name}> ${why}`);
  if (tags(shown, "link").some((l) => /stylesheet/i.test(l.attrs.rel ?? "")) || /@import/i.test(shown)) say("ERROR", "outside-styles", "a style sheet from outside is not loaded; write the styles into the elements");
  const inline = [...shown.matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => m[1] ?? m[2]);
  for (const [re, what] of [[/(?:^|;)\s*display\s*:\s*(?:inline-)?(?:flex|grid)/i, "flex and grid"], [/(?:^|;)\s*position\s*:/i, "position"], [/(?:^|;)\s*float\s*:/i, "float"], [/var\(--/i, "var(--…)"]])
    if (inline.some((s) => re.test(s))) say("ERROR", "layout", `${what} is ignored by Outlook or Gmail; use a table with fixed values`);
  if (tags(shown, "table").some((t) => !/^(?:presentation|none)$/.test(t.attrs.role ?? "") && !/<th\b/i.test(shown.slice(t.at, shown.indexOf("</table", t.at))))) say("ERROR", "table-role", 'a layout table needs role="presentation", or a screen reader reads out rows and columns');
  for (const img of tags(shown, "img")) {
    const name = img.attrs.src ?? "an image";
    if (img.attrs.alt === undefined) say("ERROR", "alt", `${name} has no alt; most programs hide pictures at first`);
    if (!/^\d+$/.test(img.attrs.width ?? "")) say("ERROR", "image-size", `${name} has no width in pixels; Outlook shows it in its real size`);
  }
  for (const { attrs, tag } of [...tags(shown, "a"), ...tags(shown, "img")]) {
    const url = attrs.href ?? attrs.src;
    if (url === undefined || url === "" || url === "#") say("ERROR", "address", `${tag.slice(0, 60)} leads nowhere`);
    else if (!/^(?:https:\/\/|mailto:|tel:|cid:)/i.test(url)) say("ERROR", "address", `${url} must be a full https address`);
    if (/[?&](?:e-?mail|name|phone|tc|token)=/i.test(url ?? "") || /%40|@/.test((url ?? "").replace(/^mailto:/i, ""))) say(/token=/i.test(url) ? "WARN" : "ERROR", "personal-data", `${url.split("?")[0]} carries personal data or a token in its address; servers and logs on the way keep it`);
  }
  for (const m of shown.matchAll(/<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/a>/gi)) {
    const label = m[2].replace(/<img\b[^>]*\balt\s*=\s*["']([^"']*)["'][^>]*>/gi, "$1").replace(/<[^>]+>/g, "").trim();
    if (!label) say("ERROR", "link-text", "a link has no text");
    else if (/^(?:here|click here|more|link|buraya t[ıi]klay[ıi]n|t[ıi]klay[ıi]n|buradan)$/i.test(label)) say("WARN", "link-text", `"${label}" does not say where the link leads`);
  }
  const size = Buffer.byteLength(html);
  if (size > GMAIL_CUTS_AT) say("ERROR", "size", `${Math.round(size / 1024)} KB: Gmail cuts a message after 102 KB, and with it the end of the text`);
  if (text === null) say("ERROR", "text-version", "there is no text version (a .txt file with the same name)");
  else {
    const missing = [...new Set(tags(shown, "a").map((a) => a.attrs.href).filter((h) => /^https:/i.test(h ?? "")))].filter((h) => !text.includes(h.replaceAll("&amp;", "&")));
    if (!text.trim()) say("ERROR", "text-version", "the text version is empty");
    else if (missing.length) say("WARN", "text-version", `the text version lacks ${missing[0]}${missing.length > 1 ? ` and ${missing.length - 1} more link(s)` : ""}`);
  }
  if (!tags(shown, "html")[0]?.attrs.lang) say("WARN", "language", "<html> has no lang");
  if (!/<title>\s*\S/i.test(shown)) say("WARN", "title", "there is no <title>");
  if (!/color-scheme/i.test(shown)) say("WARN", "dark-mode", "no color-scheme: programs with a dark mode choose the colors themselves");
  if (!/display\s*:\s*none/i.test(shown.slice(shown.search(/<body\b/i)).slice(0, 1500))) say("WARN", "preview", "no hidden preview line at the start; the inbox shows the first words of the page instead");
  const wide = inline.flatMap((s) => [...s.matchAll(/(?:^|;)\s*(?:max-)?width\s*:\s*(\d+)px/gi)].map((m) => Number(m[1]))).concat(tags(shown, "table").map((t) => Number(/^\d+$/.test(t.attrs.width ?? "") ? t.attrs.width : 0)));
  if (Math.max(0, ...wide) > 640) say("WARN", "width", `${Math.max(...wide)} pixels wide; about 600 fits every program`);
  return found;
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  const files = process.argv.slice(2);
  if (!files.length || files.some((f) => f.startsWith("-") || !/\.html?$/i.test(f) || !existsSync(f))) {
    console.error("usage: node mail-check.mjs <rendered .html file>...");
    process.exitCode = 2;
  } else
    for (const file of files) {
      const twin = file.replace(/\.html?$/i, ".txt");
      const found = checkMail(readFileSync(file, "utf8"), existsSync(twin) ? readFileSync(twin, "utf8") : null);
      for (const f of found) console.log(`${f.level.padEnd(5)} ${f.code}  ${file}: ${f.text}`);
      const errors = found.filter((f) => f.level === "ERROR").length;
      console.log(`mail-check: ${file}: ${errors} error(s), ${found.length - errors} warning(s)`);
      if (errors) process.exitCode = 1;
    }
}
