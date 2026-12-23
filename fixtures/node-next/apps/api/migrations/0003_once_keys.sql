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
