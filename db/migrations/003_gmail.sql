-- Gmail beta (read-only). Everything cascades with the user. The refresh token is stored encrypted (AES-256-GCM, ENCRYPTION_KEY).
ALTER TABLE users ADD COLUMN IF NOT EXISTS gmail_first_connected_at timestamptz;
CREATE TABLE IF NOT EXISTS gmail_connections (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  google_email text NOT NULL,
  refresh_token text NOT NULL,
  history_id text,
  last_synced_at timestamptz,
  status text NOT NULL DEFAULT 'ok',
  created_at timestamptz NOT NULL DEFAULT now()
);
