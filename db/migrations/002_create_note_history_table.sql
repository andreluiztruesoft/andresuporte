-- Migration 002: Create note_history table safely to store up to the last 100 modifications
CREATE TABLE IF NOT EXISTS note_history (
  id SERIAL PRIMARY KEY,
  note_key TEXT NOT NULL DEFAULT 'default',
  content TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_note_history_key_id_desc
  ON note_history (note_key, id DESC);

-- Safely backfill initial snapshot if an existing note already exists and has no history yet
INSERT INTO note_history (note_key, content, version, created_at)
SELECT n.note_key, n.content, n.version, n.updated_at
FROM notes n
WHERE NOT EXISTS (
  SELECT 1 FROM note_history h WHERE h.note_key = n.note_key
);
