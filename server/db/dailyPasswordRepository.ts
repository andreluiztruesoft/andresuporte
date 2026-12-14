import crypto from "node:crypto";
import { DatabaseConfigurationError, getPooledSql } from "./client.ts";
import { ensureNotesSchema } from "./migrate.ts";
import { getTodayAccessInfo } from "../auth/session.ts";

export interface DailyPasswordRepository {
  verifyPasswordForToday(submittedPassword: string): Promise<boolean>;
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

export const neonDailyPasswordRepository: DailyPasswordRepository = {
  async verifyPasswordForToday(submittedPassword: string): Promise<boolean> {
    const cleanSubmitted = submittedPassword.trim();
    if (!cleanSubmitted) {
      return false;
    }

    const { accessDate, expectedPassword } = getTodayAccessInfo();

    // In local non-production preview without DATABASE_URL configured, verify using timing-safe daily check
    const hasDb = Boolean(process.env.DATABASE_URL?.trim());
    if (!hasDb && process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
      const a = Buffer.from(cleanSubmitted, "utf8");
      const b = Buffer.from(expectedPassword, "utf8");
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    }

    try {
      await ensureNotesSchema();
      const sql = getPooledSql();

      // Ensure a fresh hashed password record exists in Neon for today's date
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

      return verifyPasswordScrypt(cleanSubmitted, storedHash);
    } catch (error) {
      if (error instanceof DatabaseConfigurationError) {
        throw error;
      }
      console.error("Erro ao validar senha diária no Neon:", error);
      throw new Error("Não foi possível validar a senha no banco de dados.", {
        cause: error,
      });
    }
  },
};
