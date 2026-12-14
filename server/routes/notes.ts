import type { Express, NextFunction, Request, Response } from "express";
import { requireAuth } from "../auth/session.ts";
import { DatabaseConfigurationError } from "../db/client.ts";
import { neonNotesRepository, type NotesRepository } from "../db/notesRepository.ts";

const MAX_CONTENT_LENGTH = 1_000_000; // 1M characters

export function registerNotesRoutes(
  app: Express,
  repository: NotesRepository = neonNotesRepository,
  options: { requireAuthentication?: boolean } = { requireAuthentication: true }
) {
  const authMiddleware =
    options.requireAuthentication === false
      ? (_req: Request, _res: Response, next: NextFunction) => next()
      : requireAuth;

  app.get("/api/notes", authMiddleware, async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const result = await repository.getNote();
      return res.json({
        success: true,
        note: result.note,
        history: result.history,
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
            : "Não foi possível carregar o bloco de notas.",
      });
    }
  });

  const handleSaveNote = async (req: Request, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== "object") {
      return res.status(400).json({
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
      return res.status(400).json({
        success: false,
        error: "O campo 'content' deve ser um texto válido.",
      });
    }

    if (content.length > MAX_CONTENT_LENGTH) {
      return res.status(413).json({
        success: false,
        error: "O conteúdo excede o tamanho máximo permitido.",
      });
    }

    if (sessionId !== undefined && typeof sessionId !== "string") {
      return res.status(400).json({
        success: false,
        error: "Identificador de sessão inválido.",
      });
    }

    if (
      clientSeq !== undefined &&
      (typeof clientSeq !== "number" || !Number.isInteger(clientSeq) || clientSeq < 1)
    ) {
      return res.status(400).json({
        success: false,
        error: "Número de sequência inválido.",
      });
    }

    try {
      const result = await repository.saveNote({
        content,
        sessionId: typeof sessionId === "string" ? sessionId : undefined,
        clientSeq: typeof clientSeq === "number" ? clientSeq : undefined,
      });

      return res.json({
        success: true,
        note: result.note,
        applied: result.applied,
        historyEntry: result.historyEntry,
        clientSeq: typeof clientSeq === "number" ? clientSeq : null,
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
            : "Não foi possível salvar o bloco de notas.",
      });
    }
  };

  app.put("/api/notes", authMiddleware, handleSaveNote);
  app.post("/api/notes", authMiddleware, handleSaveNote);
}
