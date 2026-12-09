-- Migration 001: Create notes table safely without modifying or deleting existing data
CREATE TABLE IF NOT EXISTS notes (
  id SERIAL PRIMARY KEY,
  note_key TEXT NOT NULL UNIQUE DEFAULT 'default',
  content TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  last_session_id TEXT,
  last_client_seq INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe additive column guards in case an earlier table version exists
ALTER TABLE notes ADD COLUMN IF NOT EXISTS note_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE notes ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notes ADD COLUMN IF NOT EXISTS last_session_id TEXT;
ALTER TABLE notes ADD COLUMN IF NOT EXISTS last_client_seq INTEGER;
ALTER TABLE notes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE notes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_note_key ON notes (note_key);
