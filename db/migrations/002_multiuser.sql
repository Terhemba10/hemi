-- Multi-user: every row of user data belongs to a user_id and is deleted with the user (ON DELETE CASCADE).
ALTER TABLE users ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_kind text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarded_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS free_consent_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS free_consent_version text;
DROP TABLE IF EXISTS drafts;
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS pasted_emails;
DELETE FROM analyses WHERE scope <> 'shared';
CREATE TABLE user_emails (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL,
  data text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);
CREATE TABLE user_analyses (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_id text NOT NULL,
  data text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, email_id)
);
CREATE TABLE drafts (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_id text NOT NULL,
  text text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, email_id)
);
CREATE TABLE settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS drafts_user_idx ON drafts(user_id);
