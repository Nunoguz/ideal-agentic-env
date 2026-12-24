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
