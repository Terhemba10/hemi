-- Hemi schema. Plain SQL, one statement per ";" + newline. Applied in file-name order by scripts/migrate.mts.
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  google_sub text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash text PRIMARY KEY,
  email text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE TABLE IF NOT EXISTS analyses (
  scope text NOT NULL,
  email_id text NOT NULL,
  kind text NOT NULL,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, email_id, kind)
);
CREATE TABLE IF NOT EXISTS drafts (
  owner text NOT NULL,
  email_id text NOT NULL,
  text text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, email_id)
);
CREATE TABLE IF NOT EXISTS settings (
  owner text PRIMARY KEY,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pasted_emails (
  owner text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, id)
);
CREATE TABLE IF NOT EXISTS usage_counters (
  day date NOT NULL,
  scope text NOT NULL,
  key text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, scope, key)
);
CREATE INDEX IF NOT EXISTS drafts_updated_idx ON drafts (updated_at);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at)
