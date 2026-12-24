import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkMail } from "./mail-check.mjs";

const PATTERNS = join(dirname(fileURLToPath(import.meta.url)), "../../../../../fixtures/design-patterns");
const [HTML, TEXT] = ["mail.html", "mail.txt"].map((f) => readFileSync(join(PATTERNS, f), "utf8"));
const codes = (html, text = TEXT, level = "ERROR") => checkMail(html, text).filter((f) => f.level === level).map((f) => f.code);
/** The example with one thing changed. */
const change = (from, to) => {
  assert.ok(HTML.includes(from), from);
  return HTML.replace(from, to);
};

test("the example of the reference passes without a remark", () => {
  assert.deepEqual(checkMail(HTML, TEXT), []);
});

test("what mail programs remove or ignore", () => {
  for (const [html, code] of [
    [change("</body>", "<script>x()</script></body>"), "not-allowed"],
    [change("</body>", '<form action="https://x.example"></form></body>'), "not-allowed"],
    [change("</head>", '<link rel="stylesheet" href="https://x.example/a.css"></head>'), "outside-styles"],
    [change("padding: 32px;", "padding: 32px; display: flex;"), "layout"],
    [change("color: #15181d", "color: var(--color-text)"), "layout"],
    [change('<table role="presentation" class="card"', '<table class="card"'), "table-role"],
  ])
    assert.deepEqual(codes(html), [code]);
  assert.deepEqual(codes(change("</body>", "<table><tr><th>Item</th></tr></table></body>")), [], "a table of data needs no role");
  assert.deepEqual(codes(change("</body>", "<!-- <script></script> --></body>")), []);
});

test("pictures, addresses and link texts", () => {
  assert.deepEqual(codes(change(' alt="Harbour Shop"', "")), ["alt"]);
  assert.deepEqual(codes(change('width="120"', 'width="50%"')), ["image-size"]);
  assert.deepEqual(codes(change("https://www.example.com/mail/logo.png", "/logo.png")), ["address"]);
  assert.deepEqual(codes(change("https://www.example.com/orders/track", "http://www.example.com/orders/track")), ["address"]);
  assert.deepEqual(codes(change("https://www.example.com/orders/track", "https://www.example.com/track?email=ada%40example.com")), ["personal-data"]);
  assert.deepEqual(codes(change(">Follow the delivery<", "><")), ["link-text"]);
  assert.deepEqual(codes(change(">Follow the delivery<", ">Click here<"), TEXT, "WARN"), ["link-text"]);
  assert.deepEqual(codes(change(">Follow the delivery<", '><img src="https://x.example/b.png" width="90" alt="Follow the delivery"><')), []);
});

test("the text version and the size", () => {
  assert.deepEqual(codes(HTML, null), ["text-version"]);
  assert.deepEqual(codes(HTML, "  "), ["text-version"]);
  assert.deepEqual(codes(HTML, "Your order is on its way", "WARN"), ["text-version"]);
  assert.deepEqual(codes(change("</body>", `<p>${"x".repeat(103 * 1024)}</p></body>`)), ["size"]);
});

test("remarks about language, title, dark mode, the preview line and width", () => {
  assert.deepEqual(codes(change(' lang="en"', ""), TEXT, "WARN"), ["language"]);
  assert.deepEqual(codes(change("max-width: 600px", "max-width: 900px"), TEXT, "WARN"), ["width"]);
  assert.deepEqual(codes(change('<div style="display: none; max-height: 0; overflow: hidden">', "<div>"), TEXT, "WARN"), ["preview"]);
});
