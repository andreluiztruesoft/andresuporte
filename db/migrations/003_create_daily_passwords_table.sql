-- Migration 003: Create daily_access_passwords table for daily rotating access passwords (DDMMYYYY)
CREATE TABLE IF NOT EXISTS daily_access_passwords (
  id SERIAL PRIMARY KEY,
  access_date DATE NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_access_passwords_date
  ON daily_access_passwords (access_date);
