CREATE TABLE IF NOT EXISTS dayflow_items (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  course text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('task','exam','event')),
  date date NOT NULL,
  time text NOT NULL,
  details text NOT NULL,
  author_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dayflow_items_date ON dayflow_items(date);
CREATE INDEX IF NOT EXISTS dayflow_items_author ON dayflow_items(author_key, created_at);
CREATE TABLE IF NOT EXISTS dayflow_push (
  endpoint text PRIMARY KEY,
  subscription jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS dayflow_private (
  id uuid PRIMARY KEY,
  secret text NOT NULL,
  confirmed boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now(),
  last_step bigint NOT NULL DEFAULT -1,
  session_hash text,
  session_until timestamptz,
  data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
