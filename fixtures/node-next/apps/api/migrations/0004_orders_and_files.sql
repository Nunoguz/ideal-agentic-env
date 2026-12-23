CREATE TABLE orders (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  item    text NOT NULL
);
CREATE INDEX orders_user_id_idx ON orders (user_id);

CREATE TABLE partner_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type text NOT NULL
);

CREATE TABLE receipts (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  file_name  text NOT NULL,
  media_type text NOT NULL,
  size       integer NOT NULL,
  sha256     text NOT NULL
);
CREATE INDEX receipts_user_id_idx ON receipts (user_id);
