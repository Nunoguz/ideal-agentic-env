// The API of the demo app, for tests on a simulator: accounts, rotating refresh tokens, tasks with a change feed, push
// tokens, and a receiver for crash reports. Everything is in memory and nothing leaves the machine.
//
//   node api/server.mjs [--port 4010]      POST /test/reset, /test/fail?status=503&times=2, /test/expire; GET /test/state
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const ACCOUNT = { email: "ada@example.com", password: "correct horse battery" }; // made up, for this server only
const ACCESS_SECONDS = 60;

export function createApi() {
  let s;
  const reset = () => (s = { access: new Map(), refresh: new Map(), tasks: new Map(), log: 0, keys: new Map(), push: new Map(), reports: [], fail: { status: 0, times: 0 }, calls: [] });
  reset();
  const issue = (family = randomUUID()) => {
    const tokens = { accessToken: randomUUID(), refreshToken: randomUUID(), expiresIn: ACCESS_SECONDS };
    s.access.set(tokens.accessToken, { family, until: Date.now() + ACCESS_SECONDS * 1000 });
    s.refresh.set(tokens.refreshToken, { family, spent: false });
    return tokens;
  };
  const endFamily = (family) => {
    for (const m of [s.access, s.refresh]) for (const [k, v] of m) if (v.family === family) m.delete(k);
  };
  const task = (id, t) => ({ id, title: t.title, done: t.done, deleted: t.deleted });

  return createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const url = new URL(req.url, "http://localhost");
    const at = `${req.method} ${url.pathname}`;
    const answer = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const json = () => JSON.parse(raw.toString("utf8") || "{}");
    try {
      if (at === "GET /health") return answer(200, { ok: true });
      if (at === "POST /test/reset") return reset(), answer(204);
      if (at === "POST /test/fail") return (s.fail = { status: Number(url.searchParams.get("status")), times: Number(url.searchParams.get("times")) }), answer(204);
      if (at === "POST /test/expire") return s.access.clear(), answer(204);
      if (at === "POST /test/end-sessions") return s.access.clear(), s.refresh.clear(), answer(204);
      if (at === "GET /test/state") return answer(200, { tasks: [...s.tasks].map(([id, t]) => task(id, t)), push: [...s.push.keys()], reports: s.reports, calls: s.calls });
      if (/^POST \/api\/\d+\/(envelope|store)\/$/.test(at)) {
        const text = (req.headers["content-encoding"] === "gzip" ? gunzipSync(raw) : raw).toString("utf8");
        s.reports.push(text);
        return answer(200, {});
      }
      s.calls.push(at);
      if (s.fail.times > 0) return s.fail.times--, answer(s.fail.status, { error: "test" });
      if (at === "POST /auth/sign-in") {
        const b = json();
        return b.email === ACCOUNT.email && b.password === ACCOUNT.password ? answer(200, issue()) : answer(401, { error: "invalid_credentials" });
      }
      if (at === "POST /auth/refresh") {
        const t = s.refresh.get(json().refreshToken);
        if (!t) return answer(401, { error: "invalid_token" });
        // A token used twice means that somebody copied it: the whole session ends.
        if (t.spent) return endFamily(t.family), answer(401, { error: "reused_token" });
        t.spent = true;
        return answer(200, issue(t.family));
      }
      if (at === "POST /auth/sign-out") {
        const t = s.refresh.get(json().refreshToken);
        if (t) endFamily(t.family);
        return answer(204);
      }
      const access = s.access.get((req.headers.authorization ?? "").replace(/^Bearer /, ""));
      if (!access || access.until < Date.now()) return answer(401, { error: "unauthorized" });
      if (at === "GET /tasks/changes") {
        const after = Number(url.searchParams.get("after") ?? 0);
        const changes = [...s.tasks].filter(([, t]) => t.version > after).sort((a, b) => a[1].version - b[1].version).slice(0, 50);
        const cursor = changes.at(-1)?.[1].version ?? after;
        return answer(200, { changes: changes.map(([id, t]) => task(id, t)), cursor: String(cursor), more: cursor < s.log });
      }
      const id = /^PUT \/tasks\/([0-9a-f-]{36})$/.exec(at)?.[1];
      if (id) {
        const key = req.headers["idempotency-key"];
        if (!key) return answer(400, { error: "no idempotency key" });
        if (s.keys.has(key)) return answer(200, s.keys.get(key));
        const b = json();
        if (typeof b.title !== "string" || !b.title || b.title.length > 80) return answer(422, { error: "title" });
        const t = { title: b.title, done: b.done === true, deleted: b.deleted === true, version: ++s.log };
        s.tasks.set(id, t);
        s.keys.set(key, task(id, t));
        return answer(200, task(id, t));
      }
      if (at === "PUT /push-tokens") return s.push.set(json().token, access.family), answer(204);
      if (at.startsWith("DELETE /push-tokens/")) return s.push.delete(decodeURIComponent(url.pathname.slice(13))), answer(204);
      return answer(404, { error: "not found" });
    } catch (err) {
      return answer(500, { error: String(err) });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--port");
  const port = i > 0 ? Number(process.argv[i + 1]) : 4010;
  createApi().listen(port, "127.0.0.1", () => console.log(`demo API on http://localhost:${port}`));
}
