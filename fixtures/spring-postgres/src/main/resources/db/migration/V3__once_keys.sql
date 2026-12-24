-- One row per processed request (webhook event or Idempotency-Key). Owned by com.example.library.webhooks.
CREATE TABLE once_key (
  scope       text NOT NULL,
  request_key text NOT NULL,
  request_hash text NOT NULL,
  status      integer,
  body        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, request_key)
);
CREATE INDEX once_key_created_at_ix ON once_key (created_at);
