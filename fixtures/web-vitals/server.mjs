// Pages that are good and bad on purpose, for scripts/web-vitals-check.mjs: node server.mjs <port>
import { createServer } from "node:http";

const page = (body, head = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t</title><style>body{margin:0;font:18px sans-serif}h1{font-size:40px}p{height:500px}</style>${head}</head><body>${body}</body></html>`;
const busy = (ms) => `const end = performance.now() + ${ms}; while (performance.now() < end);`;

// Chromium does not count an image with almost no data for its size (a flat SVG) as LCP, so the hero is noise:
// a 100 x 128 bitmap with 24-bit pixels.
const NOISE = (() => {
  const [width, height] = [100, 128];
  const bmp = Buffer.alloc(54 + width * height * 3);
  bmp.write("BM");
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  for (let i = 54; i < bmp.length; i++) bmp[i] = (i * 7919) % 251;
  return bmp;
})();

const PAGES = {
  "/": page('<h1 id="title">A fast page with a headline</h1><button id="b">Open</button><p>one</p><p>two</p><script>b.onclick = () => (title.textContent = "Clicked");</script>'),
  "/slow-lcp": page('<img id="hero" src="/slow.bmp" width="400" height="500" alt="hero">'),
  "/shift": page('<div id="late"></div><h1>A headline that jumps</h1><p>text</p><script>setTimeout(() => (late.style.height = "400px"), 900);</script>'),
  "/slow-click": page(`<h1>A page</h1><button id="b">Open</button><script>b.onclick = () => { ${busy(350)} b.textContent = "Opened"; };</script>`),
  "/leaves": page('<h1>A page</h1><a id="b" href="/">Go</a>'),
};

createServer((req, res) => {
  if (req.url === "/slow.bmp") {
    setTimeout(() => {
      res.writeHead(200, { "content-type": "image/bmp" });
      res.end(NOISE);
    }, 3000);
    return;
  }
  const html = PAGES[req.url];
  res.writeHead(html ? 200 : 404, { "content-type": "text/html" });
  res.end(html ?? "not found");
}).listen(Number(process.argv[2]), "127.0.0.1");
