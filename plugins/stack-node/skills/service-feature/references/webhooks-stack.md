# Webhooks and repeated requests in Node

Read `webhooks.md` first: it holds the decisions, the rules and the test list. The files below are compiled in
strict mode and tested on Node 24, with parallel requests on PostgreSQL. For payment events also follow the project's `billing` rule.

## One effect per key

```sql file=node-next/apps/api/migrations/0003_once_keys.sql
CREATE TABLE once_keys (
  scope       text NOT NULL,        -- 'stripe', or 'user:<id>:create-order'
  key         text NOT NULL,        -- the event id, or the Idempotency-Key
  request_hash text NOT NULL,        -- sha256 of the raw body
  status      integer,
  body        text,
  created_at  timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (scope, key)
);
CREATE INDEX once_keys_created_at_idx ON once_keys (created_at);
```

```ts file=node-next/apps/api/src/once.ts
import { createHash } from "node:crypto";

/** Runs SQL in the open transaction and returns the rows. With `pg`: (sql, params) => client.query(sql, params).then((r) => r.rows) */
export type Query = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
/** Begins, runs the work, commits; rolls back when the work throws. */
export type Transaction = <T>(work: (query: Query) => Promise<T>) => Promise<T>;
export interface Answer { status: number; body: string }
export type OnceResult = { kind: "first" | "repeat"; answer: Answer } | { kind: "mismatch" };

export const hashBody = (rawBody: Uint8Array) => createHash("sha256").update(rawBody).digest("hex");

/** PostgreSQL: a second request with the same key waits at the insert until the first has committed or rolled back. */
export function once(
  transaction: Transaction,
  request: { scope: string; key: string; requestHash: string },
  work: (query: Query) => Promise<Answer>,
): Promise<OnceResult> {
  return transaction(async (query) => {
    const id = [request.scope, request.key];
    const inserted = await query(
      "INSERT INTO once_keys (scope, key, request_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING key",
      [...id, request.requestHash],
    );
    if (inserted.length === 0) {
      const [row] = await query("SELECT request_hash, status, body FROM once_keys WHERE scope = $1 AND key = $2", id);
      if (row?.request_hash !== request.requestHash) return { kind: "mismatch" };
      return { kind: "repeat", answer: { status: Number(row.status), body: String(row.body) } };
    }
    const answer = await work(query);
    if (answer.status >= 500) throw new Error("a failed request is not stored"); // rolls back, so a retry works
    await query("UPDATE once_keys SET status = $3, body = $4 WHERE scope = $1 AND key = $2", [...id, answer.status, answer.body]);
    return { kind: "first", answer };
  });
}
```

The transaction, with `pg`:

```ts file=node-next/apps/api/src/pg-transaction.ts
import type { Pool } from "pg";
import type { Transaction } from "./once.ts";

export const pgTransaction = (pool: Pool): Transaction => async (work) => {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work((sql, params) => client.query(sql, params).then((r) => r.rows));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // A connection that cannot roll back is closed, not given to the next request.
    await client.query("ROLLBACK").catch((e: Error) => (broken = e));
    throw error;
  } finally {
    client.release(broken);
  }
};
```

The isolation level is PostgreSQL's default, `READ COMMITTED`. MySQL: `INSERT IGNORE` and the affected-row count. With
Prisma or Drizzle run the same statements through their raw query inside `$transaction` / `transaction`.

## Signatures

```ts file=node-next/apps/api/src/webhook-signature.ts
import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SECONDS = 300;
const keyOf = (secret: string) => Buffer.from(secret.replace(/^whsec_/, ""), "base64");

/** The value of `webhook-signature` (Standard Webhooks, symmetric). */
export function signWebhook(secret: string, id: string, timestamp: number, rawBody: Uint8Array): string {
  return `v1,${createHmac("sha256", keyOf(secret)).update(`${id}.${timestamp}.`).update(rawBody).digest("base64")}`;
}

/** The event id when the request is genuine and recent, otherwise null. Pass the old and the new secret during a change. */
export function verifyWebhook(
  secrets: string[],
  headers: Record<string, string | string[] | undefined>,
  rawBody: Uint8Array,
  now = new Date(),
): string | null {
  const { "webhook-id": id, "webhook-timestamp": sentAt, "webhook-signature": signatures } = headers;
  if (typeof id !== "string" || typeof sentAt !== "string" || typeof signatures !== "string" || !/^\d{1,12}$/.test(sentAt)) return null;
  if (Math.abs(now.getTime() / 1000 - Number(sentAt)) > TOLERANCE_SECONDS) return null;
  const given = signatures.split(" ").map((s) => Buffer.from(s));
  const ok = secrets.some((secret) => {
    if (keyOf(secret).length < 24) throw new Error("a webhook secret has at least 24 bytes");
    const expected = Buffer.from(signWebhook(secret, id, Number(sentAt), rawBody));
    return given.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
  });
  return ok ? id : null;
}
```

## Routes in Fastify

```ts file=node-next/apps/api/src/once-routes.ts
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type Answer, hashBody, once, type Query, type Transaction } from "./once.ts";
import { verifyWebhook } from "./webhook-signature.ts";

/** A webhook receiver. `save` parses the event with a schema and stores it for a worker. */
export async function receiveWebhook(
  app: FastifyInstance,
  { path, scope, secrets, transaction, save }: { path: string; scope: string; secrets: string[]; transaction: Transaction; save: (query: Query, event: unknown) => Promise<void> },
) {
  // Its own plugin: the buffer parser applies only to the routes registered here.
  await app.register(async (hooks) => {
    hooks.addContentTypeParser("application/json", { parseAs: "buffer", bodyLimit: 1_000_000 }, (_request, body, done) => done(null, body));
    hooks.post(path, { config: { public: true } }, async (request, reply) => {
      const raw = request.body;
      const id = Buffer.isBuffer(raw) ? verifyWebhook(secrets, request.headers, raw) : null;
      if (!id || !Buffer.isBuffer(raw)) return reply.code(401).send();
      await once(transaction, { scope, key: id, requestHash: hashBody(raw) }, async (query) => {
        await save(query, JSON.parse(raw.toString("utf8")));
        return { status: 204, body: "" };
      });
      return reply.code(204).send();
    });
  });
}

/** Answers a signed-in request that carries an `Idempotency-Key`. The work's answer is JSON. */
export async function answerOnce(request: FastifyRequest, reply: FastifyReply, transaction: Transaction, operation: string, work: (query: Query) => Promise<Answer>) {
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string" || !/^[\x21-\x7e]{1,255}$/.test(key)) return reply.code(400).send({ title: "Send an Idempotency-Key header." });
  // The raw bytes are gone here. The same body always parses to the same text.
  const requestHash = hashBody(Buffer.from(JSON.stringify(request.body ?? null)));
  const result = await once(transaction, { scope: `user:${request.session!.userId}:${operation}`, key, requestHash }, work);
  if (result.kind === "mismatch") return reply.code(422).send({ title: "This Idempotency-Key was used for another request." });
  return reply.code(result.answer.status).type("application/json; charset=utf-8").send(result.answer.body);
}
```

`request.session` comes from `auth-stack.md`.

**NestJS:** `NestFactory.create(AppModule, { rawBody: true })`, then `request.rawBody`.

## Sending to an address a customer gave

```ts file=node-next/apps/api/src/public-address.ts
import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const special4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) special4.addSubnet(net, bits, "ipv4");
// Public IPv6 is inside 2000::/3. Teredo and 6to4 there can carry a private IPv4 address.
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const special6 = new BlockList();
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) special6.addSubnet(net, bits, "ipv6");

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !special4.check(address, "ipv4");
  return isIP(address) === 6 && global6.check(address, "ipv6") && !special6.check(address, "ipv6");
}

/** Resolves and checks in one step, so the connection uses exactly the addresses that were checked. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return callback(error, "", 0);
    if (found.length === 0 || !found.every((a) => isPublicAddress(a.address))) return callback(new Error("not a public address"), "", 0);
    if (options.all) callback(null, found);
    else callback(null, found[0]!.address, found[0]!.family);
  });
};

/** Sends one webhook and returns the status. Redirects are not followed; the response body is thrown away. */
export function sendWebhook(address: string, headers: Record<string, string>, rawBody: Uint8Array): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = new URL(address);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("not an https address");
    // For an address instead of a name Node never calls lookup.
    if (isIP(host) && !isPublicAddress(host)) throw new Error("not a public address");
    const outgoing = request(
      url,
      { method: "POST", agent: false, lookup: publicLookup, signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json", ...headers } },
      (response) => {
        resolve(response.statusCode ?? 0);
        response.destroy();
      },
    );
    outgoing.on("error", reject);
    outgoing.end(rawBody);
  });
}
```

`fetch` has no `lookup` option: use this function or an egress proxy.
