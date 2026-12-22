ALTER TABLE events
  ADD COLUMN IF NOT EXISTS owner_user_id uuid
  REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS events_owner_user_id_idx
  ON events(owner_user_id);
