import "dotenv/config";
import { getUnpooledSql } from "./client.ts";

interface MigrationDefinition {
  name: string;
  statements: string[];
}

const MIGRATIONS: MigrationDefinition[] = [
  {
    name: "001_create_notes_table",
    statements: [
      `CREATE TABLE IF NOT EXISTS notes (
        id SERIAL PRIMARY KEY,
        note_key TEXT NOT NULL UNIQUE DEFAULT 'default',
        content TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1,
        last_session_id TEXT,
        last_client_seq INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `ALTER TABLE notes ADD COLUMN IF NOT EXISTS note_key TEXT NOT NULL DEFAULT 'default'`,
      `ALTER TABLE notes ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE notes ADD COLUMN IF NOT EXISTS last_session_id TEXT`,
      `ALTER TABLE notes ADD COLUMN IF NOT EXISTS last_client_seq INTEGER`,
      `ALTER TABLE notes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
      `ALTER TABLE notes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_note_key ON notes (note_key)`,
    ],
  },
  {
    name: "002_create_note_history_table",
    statements: [
      `CREATE TABLE IF NOT EXISTS note_history (
        id SERIAL PRIMARY KEY,
        note_key TEXT NOT NULL DEFAULT 'default',
        content TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_note_history_key_id_desc ON note_history (note_key, id DESC)`,
      `INSERT INTO note_history (note_key, content, version, created_at)
       SELECT n.note_key, n.content, n.version, n.updated_at
       FROM notes n
       WHERE NOT EXISTS (
         SELECT 1 FROM note_history h WHERE h.note_key = n.note_key
       )`,
    ],
  },
  {
    name: "003_create_daily_passwords_table",
    statements: [
      `CREATE TABLE IF NOT EXISTS daily_access_passwords (
        id SERIAL PRIMARY KEY,
        access_date DATE NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_access_passwords_date ON daily_access_passwords (access_date)`,
    ],
  },
];

/**
 * Runs pending schema migrations safely and idempotently using DATABASE_URL_UNPOOLED.
 * Never drops or modifies existing note records.
 */
export async function runMigrations(): Promise<void> {
  const sql = getUnpooledSql();

  await sql.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRows = (await sql.query(
    `SELECT name FROM _migrations`
  )) as Array<{ name: string }>;
  const appliedSet = new Set(appliedRows.map((row) => row.name));

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.name)) {
      continue;
    }

    for (const statement of migration.statements) {
      await sql.query(statement);
    }

    await sql.query(
      `INSERT INTO _migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
      [migration.name]
    );
  }
}

let schemaReadyPromise: Promise<void> | null = null;

/**
 * Lazily ensures the notes schema exists once per server lifecycle.
 * Resets on failure so transient connection issues can recover on retry.
 */
export async function ensureNotesSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = runMigrations().catch((error) => {
      schemaReadyPromise = null;
      throw error;
    });
  }
  return schemaReadyPromise;
}

// Allow running directly via: npm run db:migrate
const isMainModule =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith("migrate.ts");

if (isMainModule) {
  runMigrations()
    .then(() => {
      console.log("Migrations aplicadas com sucesso no Neon PostgreSQL.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Erro ao aplicar migrations:", err);
      process.exit(1);
    });
}
