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
