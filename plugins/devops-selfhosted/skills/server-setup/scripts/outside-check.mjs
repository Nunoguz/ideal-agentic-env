#!/usr/bin/env node
// Looks at your own server from outside, as a visitor (ideal-agentic-env, devops-selfhosted:server-setup). Read-only.
//   node outside-check.mjs <domain>
// Exit: 0 nothing failed, 1 a FAIL, 2 wrong use. Zero dependencies, Node >= 20.
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { connect as tcpConnect, isIP } from "node:net";
import { resolve } from "node:path";
import { connect as tlsConnect } from "node:tls";
import { fileURLToPath } from "node:url";

const TIMEOUT = 8000;
/** Services that must never answer on the internet. */
export const PRIVATE_PORTS = {
  1433: "SQL Server", 2019: "Caddy admin", 2375: "Docker API", 2376: "Docker API", 3306: "MySQL", 5432: "PostgreSQL", 5672: "RabbitMQ", 6379: "Redis",
  8080: "an application port", 9000: "an admin panel", 9090: "Prometheus", 9200: "Elasticsearch", 11211: "memcached", 15672: "RabbitMQ admin", 27017: "MongoDB",
};

const settle = (start) =>
  new Promise((done) => {
    const socket = start((value) => {
      socket.destroy();
      done(value);
    });
    socket.setTimeout(TIMEOUT, () => {
      socket.destroy();
      done({ error: "no answer" });
    });
    socket.on("error", (e) => done({ error: e.code ?? e.message }));
  });

/** { from, to } of a certificate the system trusts for this name, or { error }. */
export const certificate = (host, port, ca) =>
  settle((done) => {
    const socket = tlsConnect({ host, port, servername: isIP(host) ? undefined : host, ca }, () => {
      const { valid_from, valid_to } = socket.getPeerCertificate();
      done({ from: Date.parse(valid_from), to: Date.parse(valid_to) });
    });
    return socket;
  });

/** Does the server still speak TLS 1.0 or 1.1? */
export const oldTls = (host, port, ca) =>
  settle((done) => {
    const socket = tlsConnect(
      { host, port, servername: isIP(host) ? undefined : host, ca, minVersion: "TLSv1", maxVersion: "TLSv1.1", ciphers: "DEFAULT@SECLEVEL=0" },
      () => done({ protocol: socket.getProtocol() }),
    );
    return socket;
  });

export const isOpen = (host, port) => settle((done) => tcpConnect({ host, port, family: 0 }, () => done(true))).then((r) => r === true);

const get = (request, options) =>
  new Promise((done) => {
    const outgoing = request({ ...options, method: "GET", timeout: TIMEOUT }, (response) => {
      done({ status: response.statusCode, headers: response.headers });
      response.destroy();
    });
    outgoing.on("timeout", () => outgoing.destroy(new Error("no answer")));
    outgoing.on("error", (e) => done({ error: e.code ?? e.message }));
    outgoing.end();
  });

/** [{ level: PASS|WARN|FAIL, text }]. The options are for tests. */
export async function check(host, { https = 443, http = 80, privatePorts = Object.keys(PRIVATE_PORTS).map(Number), ca, now = Date.now() } = {}) {
  const found = [];
  const say = (level, text) => found.push({ level, text });

  const cert = await certificate(host, https, ca);
  if (cert.error) say("FAIL", `https: no trusted certificate for ${host} (${cert.error})`);
  else {
    // Certificates live between 6 and 90 days; Caddy renews when a third is left. So the share counts, not the days.
    const share = (cert.to - now) / (cert.to - cert.from);
    const left = cert.to - now < 2 * 86_400_000 ? `${Math.floor((cert.to - now) / 3_600_000)} hours` : `${Math.floor((cert.to - now) / 86_400_000)} days`;
    if (share < 1 / 6) say("FAIL", `https: the certificate ends in ${left}; the renewal does not work`);
    else if (share < 1 / 4) say("WARN", `https: the certificate ends in ${left}; look at the renewal`);
    else say("PASS", `https: a trusted certificate, ${left} left`);
  }

  if (!cert.error) {
    const old = await oldTls(host, https, ca);
    if (old.protocol) say("FAIL", `https: ${old.protocol} still works; allow only TLS 1.2 and 1.3`);
    else say("PASS", "https: TLS 1.0 and 1.1 are refused");

    const page = await get(httpsRequest, { host, port: https, path: "/", ca });
    if (page.error) say("FAIL", `https: no answer to a request (${page.error})`);
    else {
      if (page.status >= 500) say("FAIL", `https: the start page answers ${page.status}`);
      const age = Number(/max-age=(\d+)/i.exec(page.headers["strict-transport-security"] ?? "")?.[1] ?? 0);
      if (age >= 15_552_000) say("PASS", "https: HSTS for at least half a year");
      else say("WARN", age ? `https: HSTS only for ${age} seconds; raise it when HTTPS works everywhere` : "https: no Strict-Transport-Security header");
    }
  }

  const plain = await get(httpRequest, { host, port: http, path: "/" });
  if (plain.error) say("WARN", `http: port ${http} does not answer (${plain.error}); visitors who type the name see an error`);
  else {
    let target;
    try {
      target = new URL(plain.headers.location ?? "");
    } catch {}
    if (plain.status >= 300 && plain.status < 400 && target?.protocol === "https:") say("PASS", "http: redirects to https");
    else say("FAIL", `http: answers ${plain.status} without a redirect to https`);
  }

  const open = (await Promise.all(privatePorts.map(async (p) => ((await isOpen(host, p)) ? p : null)))).filter(Boolean);
  if (open.length) say("FAIL", `ports: open to the internet: ${open.map((p) => `${p} (${PRIVATE_PORTS[p] ?? "unknown"})`).join(", ")}`);
  else say("PASS", `ports: ${privatePorts.length} database and admin ports are closed`);
  return found;
}

async function main() {
  const host = process.argv[2];
  if (process.argv.length !== 3 || !/^[a-z0-9.:-]+$/i.test(host) || host.startsWith("-")) {
    console.error("usage: node outside-check.mjs <domain>   (only for a server you own; the name without https://)");
    return 2;
  }
  const found = await check(host);
  for (const { level, text } of found) console.log(`${level.padEnd(8)} ${text}`);
  const failed = found.filter((f) => f.level === "FAIL").length;
  console.log(`\noutside-check: ${failed ? `${failed} FAIL` : "nothing failed"}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main();
