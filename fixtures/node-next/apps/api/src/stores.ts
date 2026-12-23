// The stores of the service-feature references on PostgreSQL.
import type { Pool } from "pg";
import type { AuthToken, Session, SessionStore, TokenStore } from "./sessions.ts";
import type { ReceiptStore } from "./upload-routes.ts";

export function sessionStore(pool: Pool): SessionStore {
  return {
    async insert(s) {
      await pool.query("INSERT INTO sessions (id_hash, user_id, created_at, last_seen_at) VALUES ($1, $2, $3, $4)", [s.idHash, s.userId, s.createdAt, s.lastSeenAt]);
    },
    async find(idHash) {
      const { rows } = await pool.query<Session>('SELECT id_hash AS "idHash", user_id AS "userId", created_at AS "createdAt", last_seen_at AS "lastSeenAt" FROM sessions WHERE id_hash = $1', [idHash]);
      return rows[0] ?? null;
    },
    async touch(idHash, at) {
      await pool.query("UPDATE sessions SET last_seen_at = $2 WHERE id_hash = $1", [idHash, at]);
    },
    async delete(idHash) {
      await pool.query("DELETE FROM sessions WHERE id_hash = $1", [idHash]);
    },
    async deleteAllOf(userId) {
      await pool.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    },
  };
}

const TOKEN = 'token_hash AS "tokenHash", purpose, user_id AS "userId", family_id AS "familyId", expires_at AS "expiresAt", used_at AS "usedAt"';
export function tokenStore(pool: Pool): TokenStore {
  return {
    async insert(t) {
      await pool.query("INSERT INTO auth_tokens (token_hash, purpose, user_id, family_id, expires_at, used_at) VALUES ($1, $2, $3, $4, $5, $6)", [t.tokenHash, t.purpose, t.userId, t.familyId, t.expiresAt, t.usedAt]);
    },
    async consume(tokenHash, purpose, at) {
      const { rows } = await pool.query<AuthToken>(`UPDATE auth_tokens SET used_at = $3 WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > $3 RETURNING ${TOKEN}`, [tokenHash, purpose, at]);
      return rows[0] ?? null;
    },
    async find(tokenHash) {
      const { rows } = await pool.query<AuthToken>(`SELECT ${TOKEN} FROM auth_tokens WHERE token_hash = $1`, [tokenHash]);
      return rows[0] ?? null;
    },
    async deleteFamily(familyId) {
      await pool.query("DELETE FROM auth_tokens WHERE family_id = $1", [familyId]);
    },
  };
}

export function receiptStore(pool: Pool): ReceiptStore {
  return {
    async insert(ownerId, file, name) {
      await pool.query("INSERT INTO receipts (id, user_id, file_name, media_type, size, sha256) VALUES ($1, $2, $3, $4, $5, $6)", [file.id, ownerId, name, file.type, file.size, file.sha256]);
    },
    async find(ownerId, id) {
      const { rows } = await pool.query<{ id: string; type: string; size: number; name: string }>("SELECT id, media_type AS type, size, file_name AS name FROM receipts WHERE id = $1 AND user_id = $2", [id, ownerId]);
      return rows[0] ?? null;
    },
  };
}
