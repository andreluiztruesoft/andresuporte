import type { Express, Request, Response } from "express";
import { requireAuth } from "../auth/session.ts";
import { getPortalContent } from "../data/portalContent.ts";

export function registerPortalRoutes(app: Express) {
  app.get("/api/portal", requireAuth, (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    return res.json({
      success: true,
      portal: getPortalContent(),
    });
  });
}
