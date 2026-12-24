// A small application for scripts/zap-check.mjs: node server.mjs <port> <good|bad> <address of another server>
import { createServer } from "node:http";

const [port, mode, elsewhere] = process.argv.slice(2);
const good = mode === "good";
const page = (body) => `<!doctype html><html lang="en"><head><title>Shop</title></head><body><nav><a href="/">Home</a> <a href="/help">Help</a> <a href="/away">Partner</a> <a href="${elsewhere}/linked">Partner page</a></nav>${body}</body></html>`;

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (good) {
    res.setHeader("content-security-policy", "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cache-control", "no-store");
  }
  if (pathname === "/away") return res.writeHead(302, { location: `${elsewhere}/redirected` }).end();
  if (pathname === "/help" && !good) return res.writeHead(500, { "content-type": "text/html" }).end(page("<pre>java.sql.SQLException: ORA-00933: SQL command not properly ended</pre>"));
  if (!["/", "/help"].includes(pathname)) return res.writeHead(404, { "content-type": "text/html" }).end(page("<h1>Not here</h1>"));
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", ...(!good && { "set-cookie": "session=abc" }) }).end(page(`<h1>Shop</h1><img src="${good ? "/logo.png" : `${elsewhere}/pixel.png`}" alt="">`));
}).listen(Number(port), "127.0.0.1");
