import type { IncomingMessage, ServerResponse } from "node:http";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

const DEFAULT_NOTE_KEY = "default";
const MAX_CONTENT_LENGTH = 1_000_000;

let pooledSqlInstance: NeonQueryFunction<false, false> | null = null;
let unpooledSqlInstance: NeonQueryFunction<false, false> | null = null;
let schemaReadyPromise: Promise<void> | null = null;

class DatabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigurationError";
  }
}

function getPooledSql(): NeonQueryFunction<false, false> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new DatabaseConfigurationError(
      "Banco de dados não configurado no servidor."
    );
  }
  if (!pooledSqlInstance) {
    pooledSqlInstance = neon(connectionString);
  }
  return pooledSqlInstance;
}

function getUnpooledSql(): NeonQueryFunction<false, false> {
  const connectionString =
    process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new DatabaseConfigurationError(
      "Banco de dados não configurado no servidor."
    );
  }
  if (!unpooledSqlInstance) {
    unpooledSqlInstance = neon(connectionString);
  }
  return unpooledSqlInstance;
}

async function runSafeMigrations(): Promise<void> {
  const sql = getUnpooledSql();

  await sql.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRows = (await sql.query(
    `SELECT name FROM _migrations WHERE name = $1 LIMIT 1`,
    ["001_create_notes_table"]
  )) as Array<{ name: string }>;

  if (appliedRows && appliedRows.length > 0) {
    return;
  }

  const statements = [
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
  ];

  for (const statement of statements) {
    await sql.query(statement);
  }

  await sql.query(
    `INSERT INTO _migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
    ["001_create_notes_table"]
  );
}

async function ensureNotesSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = runSafeMigrations().catch((error) => {
      schemaReadyPromise = null;
      throw error;
    });
  }
  return schemaReadyPromise;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.end(JSON.stringify(payload));
}

async function parseJsonBody(
  req: IncomingMessage & { body?: unknown }
): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") {
      return JSON.parse(req.body);
    }
    if (Buffer.isBuffer(req.body)) {
      return JSON.parse(req.body.toString("utf8"));
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return null;
  }
  return JSON.parse(raw);
}

function mapRow(row: {
  id: number;
  content: string;
  version: number;
  updated_at: string | Date;
}) {
  return {
    id: Number(row.id),
    content: row.content ?? "",
    version: Number(row.version ?? 1),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at),
    exists: true,
  };
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  const method = (req.method || "GET").toUpperCase();

  if (method === "GET") {
    try {
      await ensureNotesSchema();
      const sql = getPooledSql();
      const rows = (await sql.query(
        `SELECT id, content, version, updated_at
         FROM notes
         WHERE note_key = $1
         LIMIT 1`,
        [DEFAULT_NOTE_KEY]
      )) as Array<{
        id: number;
        content: string;
        version: number;
        updated_at: string | Date;
      }>;

      if (!rows || rows.length === 0) {
        return sendJson(res, 200, {
          success: true,
          note: {
            id: null,
            content: "",
            version: 0,
            updatedAt: null,
            exists: false,
          },
        });
      }

      return sendJson(res, 200, {
        success: true,
        note: mapRow(rows[0]),
      });
    } catch (error) {
      if (error instanceof DatabaseConfigurationError) {
        return sendJson(res, 503, {
          success: false,
          error: error.message,
        });
      }
      console.error("Erro ao consultar bloco de notas no Neon:", error);
      return sendJson(res, 503, {
        success: false,
        error: "Não foi possível carregar o bloco de notas no banco de dados.",
      });
    }
  }

  if (method === "PUT" || method === "POST") {
    let body: unknown;
    try {
      body = await parseJsonBody(req);
    } catch {
      return sendJson(res, 400, {
        success: false,
        error: "Corpo da requisição JSON inválido.",
      });
    }

    if (!body || typeof body !== "object") {
      return sendJson(res, 400, {
        success: false,
        error: "Corpo da requisição inválido.",
      });
    }

    const { content, sessionId, clientSeq } = body as {
      content?: unknown;
      sessionId?: unknown;
      clientSeq?: unknown;
    };

    if (typeof content !== "string") {
      return sendJson(res, 400, {
        success: false,
        error: "O campo 'content' deve ser um texto válido.",
      });
    }

    if (content.length > MAX_CONTENT_LENGTH) {
      return sendJson(res, 413, {
        success: false,
        error: "O conteúdo excede o tamanho máximo permitido.",
      });
    }

    if (sessionId !== undefined && typeof sessionId !== "string") {
      return sendJson(res, 400, {
        success: false,
        error: "Identificador de sessão inválido.",
      });
    }

    if (
      clientSeq !== undefined &&
      (typeof clientSeq !== "number" ||
        !Number.isInteger(clientSeq) ||
        clientSeq < 1)
    ) {
      return sendJson(res, 400, {
        success: false,
        error: "Número de sequência inválido.",
      });
    }

    try {
      await ensureNotesSchema();
      const sql = getPooledSql();

      const safeSessionId =
        typeof sessionId === "string" && sessionId.trim().length > 0
          ? sessionId.trim().slice(0, 128)
          : null;
      const safeClientSeq =
        typeof clientSeq === "number" && Number.isInteger(clientSeq) && clientSeq > 0
          ? clientSeq
          : null;

      const rows = (await sql.query(
        `INSERT INTO notes (note_key, content, version, last_session_id, last_client_seq, updated_at)
         VALUES ($1, $2, 1, $3, $4, NOW())
         ON CONFLICT (note_key)
         DO UPDATE SET
           content = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.content
             ELSE EXCLUDED.content
           END,
           version = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.version
             ELSE notes.version + 1
           END,
           last_session_id = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.last_session_id
             ELSE EXCLUDED.last_session_id
           END,
           last_client_seq = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.last_client_seq
             ELSE EXCLUDED.last_client_seq
           END,
           updated_at = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.updated_at
             ELSE NOW()
           END
         RETURNING
           id,
           content,
           version,
           updated_at,
           (last_session_id IS NOT DISTINCT FROM $3 AND last_client_seq IS NOT DISTINCT FROM $4) AS was_applied`,
        [DEFAULT_NOTE_KEY, content, safeSessionId, safeClientSeq]
      )) as Array<{
        id: number;
        content: string;
        version: number;
        updated_at: string | Date;
        was_applied: boolean;
      }>;

      const row = rows[0];
      return sendJson(res, 200, {
        success: true,
        note: mapRow(row),
        applied: Boolean(row.was_applied),
        clientSeq: safeClientSeq,
      });
    } catch (error) {
      if (error instanceof DatabaseConfigurationError) {
        return sendJson(res, 503, {
          success: false,
          error: error.message,
        });
      }
      console.error("Erro ao salvar bloco de notas no Neon:", error);
      return sendJson(res, 503, {
        success: false,
        error: "Não foi possível salvar o bloco de notas no banco de dados.",
      });
    }
  }

  res.setHeader("Allow", "GET, PUT, POST");
  return sendJson(res, 405, {
    success: false,
    error: "Método não permitido.",
  });
}
