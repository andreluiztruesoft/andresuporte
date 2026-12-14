import type { Express, Request, Response } from "express";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  createSessionToken,
  recordLoginFailure,
} from "../auth/session.ts";
import { DatabaseConfigurationError } from "../db/client.ts";
import {
  neonDailyPasswordRepository,
  type DailyPasswordRepository,
} from "../db/dailyPasswordRepository.ts";

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function registerAuthRoutes(
  app: Express,
  repository: DailyPasswordRepository = neonDailyPasswordRepository
) {
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

    const clientIp = getClientIp(req);
    if (!checkLoginRateLimit(clientIp)) {
      return res.status(429).json({
        success: false,
        error: "Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.",
      });
    }

    const body = req.body;
    const password =
      body && typeof body === "object" && typeof (body as { password?: unknown }).password === "string"
        ? (body as { password: string }).password
        : "";

    if (!password.trim() || password.length > 64) {
      return res.status(400).json({
        success: false,
        error: "Informe a senha de acesso.",
      });
    }

    try {
      const isValid = await repository.verifyPasswordForToday(password);
      if (!isValid) {
        recordLoginFailure(clientIp);
        return res.status(401).json({
          success: false,
          error: "Senha incorreta.",
        });
      }

      clearLoginFailures(clientIp);
      const session = createSessionToken();
      return res.json({
        success: true,
        token: session.token,
        accessDate: session.accessDate,
      });
    } catch (error) {
      if (error instanceof DatabaseConfigurationError) {
        return res.status(503).json({
          success: false,
          error: "Banco de dados não configurado no servidor.",
        });
      }
      return res.status(503).json({
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível validar o acesso.",
      });
    }
  });
}
