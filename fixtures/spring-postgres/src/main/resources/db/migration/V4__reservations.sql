-- The lending module's reservations. book_id is the id of a catalog book; no foreign key across modules.
CREATE TABLE lending_reservation (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reader text NOT NULL,
  book_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reader, book_id)
);
CREATE INDEX lending_reservation_reader_id_idx ON lending_reservation (reader, id);
