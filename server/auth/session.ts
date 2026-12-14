import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

declare global {
  var __truesoftSessionSecret: Buffer | undefined;
}

export interface SessionPayload {
  d: string;
  iat: number;
  exp: number;
}

export function getTodayAccessInfo(now: Date = new Date()): {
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

export function createSessionToken(now: Date = new Date()): {
  token: string;
  accessDate: string;
} {
  const { accessDate } = getTodayAccessInfo(now);
  const nowMs = now.getTime();
  const payload: SessionPayload = {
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

export function verifySessionToken(
  authHeader: string | undefined,
  now: Date = new Date()
): SessionPayload | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) {
    return null;
  }

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) {
    return null;
  }

  const expectedSig = crypto
    .createHmac("sha256", getSigningKey())
    .update(encodedPayload)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const raw = Buffer.from(encodedPayload, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as Partial<SessionPayload>;
    const { accessDate } = getTodayAccessInfo(now);

    if (
      typeof parsed.d !== "string" ||
      parsed.d !== accessDate ||
      typeof parsed.exp !== "number" ||
      now.getTime() >= parsed.exp
    ) {
      return null;
    }

    return {
      d: parsed.d,
      iat: Number(parsed.iat ?? 0),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const session = verifySessionToken(req.headers.authorization);
  if (!session) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(401).json({
      success: false,
      error: "Acesso não autorizado. Digite a senha do dia para continuar.",
    });
  }
  return next();
}

// Simple per-IP failed login throttling
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 5 * 60 * 1000;

export function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return true;
  }
  return entry.count < MAX_ATTEMPTS;
}

export function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(ip: string): void {
  failedAttempts.delete(ip);
}
