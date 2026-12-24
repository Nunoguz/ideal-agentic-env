-- What today's model calls cost, in millionths of a dollar. scope: 'all', or 'user:<id>'.
CREATE TABLE ai_spend (
  day       date NOT NULL,
  feature   text NOT NULL,
  scope     text NOT NULL,
  micro_usd bigint NOT NULL,
  PRIMARY KEY (day, feature, scope)
);

-- What a model proposed and a person has not approved yet.
CREATE TABLE ai_actions (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  feature    text NOT NULL,
  tool       text NOT NULL,
  arguments  text NOT NULL,
  expires_at timestamptz NOT NULL,
  done_at    timestamptz
);
CREATE INDEX ai_actions_user_id_idx ON ai_actions (user_id);
