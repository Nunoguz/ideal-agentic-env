# Sign-in in Node (Fastify, NestJS)

Read `auth.md` first: it holds the decisions, the rules and the test list. The files below are compiled in
strict mode and tested on Node 24; the stores were tested on PostgreSQL. Copy it, then connect the stores to the project's database.

## Libraries

| Need | Use |
| --- | --- |
| OpenID Connect or OAuth client | `openid-client` 6 (discovery, PKCE, ID token checks) |
| Passkeys | `@simplewebauthn/server` with `@simplewebauthn/browser` of the same major version |
| Password hash | `argon2` in `node:crypto` (Node 24.7 or newer); older: the `argon2` package |
| Cookies | `@fastify/cookie`; in NestJS on Express `cookie-parser` |
| Checking another issuer's access tokens | `jose`: `jwtVerify` with `algorithms`, `issuer` and `audience` set |

Not `jsonwebtoken` for sessions, and no `passport` strategy that nobody maintains. Install past the 14-day cooldown.

## Tables

```sql file=node-next/apps/api/migrations/0002_auth.sql
CREATE TABLE sessions (
  id_hash      text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

-- One-time links and refresh tokens. purpose: 'reset', 'confirm-email', 'refresh'
CREATE TABLE auth_tokens (
  token_hash text PRIMARY KEY,
  purpose    text NOT NULL,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  family_id  uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX auth_tokens_family_id_idx ON auth_tokens (family_id);
CREATE INDEX auth_tokens_user_id_idx ON auth_tokens (user_id);
```

A scheduled job deletes rows that expired more than a few days ago.

## Passwords

```ts file=node-next/apps/api/src/passwords.ts
import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);
const CURRENT = { memory: 19456, passes: 2, parallelism: 1 };
const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

const hashWith = (password: string, nonce: Buffer, p: typeof CURRENT, tagLength = 32) =>
  derive("argon2id", { message: password.normalize("NFKC"), nonce, tagLength, ...p }) as Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const { memory, passes, parallelism } = CURRENT;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(await hashWith(password, salt, CURRENT))}`;
}

const DUMMY = hashPassword(randomBytes(16).toString("hex"));

/** Pass null when there is no such account: it takes the same time and is never ok. */
export async function verifyPassword(password: string, stored: string | null): Promise<{ ok: boolean; rehash: boolean }> {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(stored ?? (await DUMMY));
  if (!m) throw new Error("unknown password hash format");
  const p = { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]) };
  const expected = Buffer.from(m[5]!, "base64");
  const actual = await hashWith(password, Buffer.from(m[4]!, "base64"), p, expected.length);
  const ok = timingSafeEqual(actual, expected) && stored !== null;
  return { ok, rehash: ok && (p.memory !== CURRENT.memory || p.passes !== CURRENT.passes || p.parallelism !== CURRENT.parallelism) };
}
```

## Sessions and tokens

```ts file=node-next/apps/api/src/sessions.ts
import { createHash, randomBytes, randomUUID } from "node:crypto";

export const newSecret = () => randomBytes(32).toString("base64url");
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

export interface Session { idHash: string; userId: string; createdAt: Date; lastSeenAt: Date }
export interface SessionStore {
  insert(session: Session): Promise<void>;
  find(idHash: string): Promise<Session | null>;
  touch(idHash: string, at: Date): Promise<void>;
  delete(idHash: string): Promise<void>;
  deleteAllOf(userId: string): Promise<void>;
}

export function createSessions(store: SessionStore, limits: { idleMs: number; absoluteMs: number }, now = () => new Date()) {
  return {
    /** Call at every sign-in and privilege change; `previous` is the cookie the browser sent, if any. */
    async start(userId: string, previous?: string): Promise<string> {
      if (previous) await store.delete(hashSecret(previous));
      const id = newSecret();
      await store.insert({ idHash: hashSecret(id), userId, createdAt: now(), lastSeenAt: now() });
      return id;
    },
    async read(id: string | undefined): Promise<Session | null> {
      if (!id) return null;
      const session = await store.find(hashSecret(id));
      if (!session) return null;
      const t = now().getTime();
      if (t - session.lastSeenAt.getTime() > limits.idleMs || t - session.createdAt.getTime() > limits.absoluteMs) {
        await store.delete(session.idHash);
        return null;
      }
      // At most one write a minute per session.
      if (t - session.lastSeenAt.getTime() > 60_000) await store.touch(session.idHash, now());
      return session;
    },
    end: (id: string) => store.delete(hashSecret(id)),
    endAll: (userId: string) => store.deleteAllOf(userId),
  };
}

export interface AuthToken { tokenHash: string; purpose: string; userId: string; familyId: string; expiresAt: Date; usedAt: Date | null }
export interface TokenStore {
  insert(token: AuthToken): Promise<void>;
  /**
   * One statement, so two requests cannot both win:
   *   UPDATE auth_tokens SET used_at = $3
   *   WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > $3 RETURNING *
   */
  consume(tokenHash: string, purpose: string, at: Date): Promise<AuthToken | null>;
  find(tokenHash: string): Promise<AuthToken | null>;
  deleteFamily(familyId: string): Promise<void>;
}

export function createTokens(store: TokenStore, onReuse: (token: AuthToken) => void, now = () => new Date()) {
  const issue = async (purpose: string, userId: string, ttlMs: number, familyId: string = randomUUID()) => {
    const secret = newSecret();
    await store.insert({ tokenHash: hashSecret(secret), purpose, userId, familyId, expiresAt: new Date(now().getTime() + ttlMs), usedAt: null });
    return secret;
  };
  return {
    issue,
    /** A one-time link: the user id once, then null. */
    async redeem(purpose: string, secret: string): Promise<string | null> {
      return (await store.consume(hashSecret(secret), purpose, now()))?.userId ?? null;
    },
    /** A refresh token for the next one. A used one that comes back ends the family. */
    async rotate(secret: string, ttlMs: number): Promise<{ userId: string; next: string } | null> {
      const hash = hashSecret(secret);
      const token = await store.consume(hash, "refresh", now());
      if (token) return { userId: token.userId, next: await issue("refresh", token.userId, ttlMs, token.familyId) };
      const known = await store.find(hash);
      if (known?.purpose === "refresh" && known.usedAt) {
        await store.deleteFamily(known.familyId);
        onReuse(known);
      }
      return null;
    },
  };
}
```

## Cross-site requests and return paths

```ts file=node-next/apps/api/src/request-guards.ts
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** For requests that a cookie authenticates. `ownOrigin` comes from the configuration, never from the Host header. */
export function isCrossSiteChange(method: string, headers: Record<string, string | string[] | undefined>, ownOrigin: string): boolean {
  if (SAFE.has(method.toUpperCase())) return false;
  const site = headers["sec-fetch-site"];
  if (site !== undefined) return site !== "same-origin" && site !== "none";
  return headers.origin !== ownOrigin;
}

/** Where to go after sign-in: a path of this site, or the fallback. */
export function safeReturnPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value) || /[\u0000-\u0020\\]/.test(value)) return fallback;
  const url = new URL(value, "http://own.invalid");
  // "/..//example.com" becomes "//example.com", which is another site.
  return url.origin === "http://own.invalid" && !url.pathname.startsWith("//") ? url.pathname + url.search : fallback;
}
```

## Fastify

```ts file=node-next/apps/api/src/auth-hook.ts
import cookie from "@fastify/cookie";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { isCrossSiteChange } from "./request-guards.ts";
import type { createSessions, Session } from "./sessions.ts";

declare module "fastify" {
  interface FastifyRequest { session: Session | null }
  interface FastifyContextConfig { public?: boolean }
}

const COOKIE = "__Host-session";
const cookieOptions = { path: "/", secure: true, httpOnly: true, sameSite: "lax", maxAge: 90 * 24 * 3600 } as const;

/**
 * Call it on the root instance before any route: a new route is then closed until it says `config: { public: true }`.
 * The `await` matters: without it this hook runs before the one that reads the cookies.
 */
export async function requireSessions(app: FastifyInstance, sessions: ReturnType<typeof createSessions>, publicOrigin: string) {
  await app.register(cookie);
  app.decorateRequest("session", null);
  app.addHook("onRequest", async (request, reply) => {
    const id = request.cookies[COOKIE];
    if (id && isCrossSiteChange(request.method, request.headers, publicOrigin)) return reply.code(403).send();
    request.session = await sessions.read(id);
    if (!request.session && !request.routeOptions.config?.public) return reply.code(401).send();
  });
  return {
    /** After verifyPassword or the OpenID Connect callback. The browser's old session ends. */
    async signIn(request: FastifyRequest, reply: FastifyReply, userId: string) {
      reply.setCookie(COOKIE, await sessions.start(userId, request.cookies[COOKIE]), cookieOptions);
    },
    async signOut(request: FastifyRequest, reply: FastifyReply) {
      const id = request.cookies[COOKIE];
      if (id) await sessions.end(id);
      reply.clearCookie(COOKIE, cookieOptions);
    },
  };
}
```

- The sign-in route itself also needs the cross-site check: without it somebody can sign the browser in to their own
  account. Call `isCrossSiteChange` there even without a cookie.
- Browsers accept `Secure` cookies on `http://localhost`; Safari does not. Use HTTPS locally for Safari, not a weaker
  cookie.
- `@fastify/rate-limit` on the sign-in, reset and refresh routes with a `keyGenerator` for the account, next to the one
  for the address. Set `trustProxy` to the proxy's address, or every client can choose its own.
- Test the default: collect the routes in an `onRoute` hook that is added first, and call each one without a cookie.
- An address that does not exist also answers 401 without a session.

**NestJS:** the same functions in a global guard (`APP_GUARD`) that reads a `@Public()` decorator with `Reflector`.

## OpenID Connect with `openid-client` 6

```ts
import * as oidc from "openid-client";
const provider = await oidc.discovery(new URL(config.OIDC_ISSUER), config.OIDC_CLIENT_ID, config.OIDC_CLIENT_SECRET);

// Start: keep verifier, state and nonce on the server or in a short-lived signed, HttpOnly cookie.
const verifier = oidc.randomPKCECodeVerifier();
const state = oidc.randomState();
const nonce = oidc.randomNonce();
const url = oidc.buildAuthorizationUrl(provider, {
  redirect_uri: `${config.PUBLIC_ORIGIN}/auth/callback`, scope: "openid email", state, nonce,
  code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: "S256",
});

// Callback: build the current URL from the configured origin, not from the Host header.
const tokens = await oidc.authorizationCodeGrant(provider, new URL(request.url, config.PUBLIC_ORIGIN), {
  pkceCodeVerifier: verifier, expectedState: state, expectedNonce: nonce, idTokenExpected: true,
});
const { iss, sub } = tokens.claims()!; // the account key
```

The cookie that carries `state` must be `SameSite=Lax`; `Strict` is not sent when the provider redirects back.
