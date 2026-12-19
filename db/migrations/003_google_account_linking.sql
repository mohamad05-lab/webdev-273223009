ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_subject text;

CREATE UNIQUE INDEX IF NOT EXISTS users_google_subject_idx
  ON users (google_subject)
  WHERE google_subject IS NOT NULL;

CREATE TABLE IF NOT EXISTS google_link_challenges (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email text NOT NULL,
  google_subject text NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS google_link_challenges_expires_at_idx
  ON google_link_challenges (expires_at);
