import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 5 * 60 * 1000;

declare global {
  var __truesoftSessionSecret: Buffer | undefined;
}

let pooledSqlInstance: NeonQueryFunction<false, false> | null = null;
let unpooledSqlInstance: NeonQueryFunction<false, false> | null = null;
let schemaReadyPromise: Promise<void> | null = null;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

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

const MIGRATIONS: Array<{ name: string; statements: string[] }> = [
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
    `SELECT name FROM _migrations`
  )) as Array<{ name: string }>;
  const appliedSet = new Set((appliedRows || []).map((row) => row.name));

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

async function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = runSafeMigrations().catch((error) => {
      schemaReadyPromise = null;
      throw error;
    });
  }
  return schemaReadyPromise;
}

function getTodayAccessInfo(now: Date = new Date()): {
  accessDate: string;
  expectedPassword: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";

  return {
    accessDate: `${year}-${month}-${day}`,
    expectedPassword: `${day}${month}${year}`,
  };
}

function getSigningKey(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    return crypto.createHash("sha256").update(configured).digest();
  }

  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    return crypto
      .createHmac("sha256", "truesoft-session-key-v1")
      .update(dbUrl)
      .digest();
  }

  if (!globalThis.__truesoftSessionSecret) {
    globalThis.__truesoftSessionSecret = crypto.randomBytes(32);
  }
  return globalThis.__truesoftSessionSecret;
}

function createSessionToken(now: Date = new Date()): {
  token: string;
  accessDate: string;
} {
  const { accessDate } = getTodayAccessInfo(now);
  const nowMs = now.getTime();
  const payload = {
    d: accessDate,
    iat: nowMs,
    exp: nowMs + SESSION_TTL_MS,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = crypto
    .createHmac("sha256", getSigningKey())
    .update(encodedPayload)
    .digest("base64url");

  return {
    token: `${encodedPayload}.${signature}`,
    accessDate,
  };
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(submitted: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derivedBuf = crypto.scryptSync(submitted, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (derivedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return true;
  }
  return entry.count < MAX_ATTEMPTS;
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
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

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  const method = (req.method || "GET").toUpperCase();
  if (method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, {
      success: false,
      error: "Método não permitido.",
    });
  }

  const clientIp = getClientIp(req);
  if (!checkLoginRateLimit(clientIp)) {
    return sendJson(res, 429, {
      success: false,
      error: "Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.",
    });
  }

  let body: unknown;
  try {
    body = await parseJsonBody(req);
  } catch {
    return sendJson(res, 400, {
      success: false,
      error: "Corpo da requisição JSON inválido.",
    });
  }

  const password =
    body &&
    typeof body === "object" &&
    typeof (body as { password?: unknown }).password === "string"
      ? (body as { password: string }).password.trim()
      : "";

  if (!password || password.length > 64) {
    return sendJson(res, 400, {
      success: false,
      error: "Informe a senha de acesso.",
    });
  }

  const { accessDate, expectedPassword } = getTodayAccessInfo();

  try {
    const hasDb = Boolean(process.env.DATABASE_URL?.trim());
    let isValid = false;

    if (!hasDb && process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
      const a = Buffer.from(password, "utf8");
      const b = Buffer.from(expectedPassword, "utf8");
      isValid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      await ensureSchema();
      const sql = getPooledSql();

      const existing = (await sql.query(
        `SELECT password_hash FROM daily_access_passwords WHERE access_date = $1 LIMIT 1`,
        [accessDate]
      )) as Array<{ password_hash: string }>;

      let storedHash: string;
      if (existing && existing.length > 0 && existing[0].password_hash) {
        storedHash = existing[0].password_hash;
      } else {
        const generatedHash = hashPasswordScrypt(expectedPassword);
        await sql.query(
          `INSERT INTO daily_access_passwords (access_date, password_hash)
           VALUES ($1, $2)
           ON CONFLICT (access_date) DO NOTHING`,
          [accessDate, generatedHash]
        );
        const reloaded = (await sql.query(
          `SELECT password_hash FROM daily_access_passwords WHERE access_date = $1 LIMIT 1`,
          [accessDate]
        )) as Array<{ password_hash: string }>;
        if (!reloaded || reloaded.length === 0) {
          throw new Error("Falha ao registrar senha diária.");
        }
        storedHash = reloaded[0].password_hash;
      }

      isValid = verifyPasswordScrypt(password, storedHash);
    }

    if (!isValid) {
      recordLoginFailure(clientIp);
      return sendJson(res, 401, {
        success: false,
        error: "Senha incorreta.",
      });
    }

    failedAttempts.delete(clientIp);
    const session = createSessionToken();
    return sendJson(res, 200, {
      success: true,
      token: session.token,
      accessDate: session.accessDate,
    });
  } catch (error) {
    if (error instanceof DatabaseConfigurationError) {
      return sendJson(res, 503, {
        success: false,
        error: error.message,
      });
    }
    console.error("Erro ao validar senha diária no Neon:", error);
    return sendJson(res, 503, {
      success: false,
      error: "Não foi possível validar a senha no banco de dados.",
    });
  }
}
