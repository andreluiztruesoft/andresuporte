import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

const DEFAULT_TIMEZONE = "America/Sao_Paulo";

declare global {
  var __truesoftSessionSecret: Buffer | undefined;
}

interface VimeoRawVideo {
  id: number | string;
  title?: string;
  url?: string;
  description?: string;
  duration?: number;
  thumbnail_medium?: string;
  thumbnail_large?: string;
  thumbnail_small?: string;
  upload_date?: string;
}

interface FormattedVideo {
  id: string;
  number: number;
  title: string;
  module: string;
  url: string;
  description: string;
  duration: string;
  thumbnail: string;
  uploadDate: string;
}

let cachedVimeoData: {
  videos: FormattedVideo[];
  timestamp: number;
} | null = null;

function getTodayDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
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

function verifySessionToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return false;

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
    return false;
  }

  try {
    const raw = Buffer.from(encodedPayload, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { d?: unknown; exp?: unknown };
    return (
      typeof parsed.d === "string" &&
      parsed.d === getTodayDateString() &&
      typeof parsed.exp === "number" &&
      Date.now() < parsed.exp
    );
  } catch {
    return false;
  }
}

function categorizeVimeoVideo(title: string): string {
  const t = title.toUpperCase();
  if (t.includes("ROMANEIO") || t.includes("ENTREGA")) return "Entregas & Romaneio";
  if (t.includes("GRADE") || t.includes("ATRIBUTO") || t.includes("PERFIL")) return "Grades & Variantes";
  if (t.includes("ETIQUETA") || t.includes("IMPRESSÃO") || t.includes("IMPRESSORA")) return "Impressão & Etiquetas";
  if (t.includes("DEVOLUÇÃO") || t.includes("COMPRA") || t.includes("XML")) return "Compras & Devolução";
  if (t.includes("FINANCEIR") || t.includes("BANCARI") || t.includes("CAIXA") || t.includes("CONTA") || t.includes("BOLETO") || t.includes("PLANO DE CONTAS") || t.includes("CENTRO DE CUSTO")) return "Financeiro & Contas";
  if (t.includes("CLIENTE") || t.includes("FORNECEDOR") || t.includes("VENDEDOR") || t.includes("CADASTRO") || t.includes("TRANSPORTADOR")) return "Cadastros";
  if (t.includes("PDV") || t.includes("VENDA") || t.includes("ORÇAMENTO") || t.includes("PEDIDO") || t.includes("DESCONTO") || t.includes("DEVOLUÇÃO DE VENDA")) return "Vendas & PDV";
  if (t.includes("FISCAL") || t.includes("NFE") || t.includes("NF-E") || t.includes("NFCE") || t.includes("TRIBUT") || t.includes("CFOP") || t.includes("ICMS") || t.includes("CSON") || t.includes("CST")) return "Fiscal & Tributário";
  if (t.includes("ESTOQUE") || t.includes("PRODUTO") || t.includes("INVENTÁRIO") || t.includes("BALANÇO")) return "Estoque & Produtos";
  if (t.includes("ORDEM DE SERVIÇO") || t.includes("OS")) return "Ordem de Serviço";
  return "Geral";
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if ((req.method || "GET").toUpperCase() !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, { success: false, error: "Método não permitido." });
  }

  if (!verifySessionToken(req.headers.authorization)) {
    return sendJson(res, 401, {
      success: false,
      error: "Acesso não autorizado. Digite a senha do dia para continuar.",
    });
  }

  const parsedUrl = new URL(req.url || "/api/vimeo/videos", "http://localhost");
  const forceRefresh = parsedUrl.searchParams.get("force") === "true";
  const cacheAge = 30 * 60 * 1000;

  if (
    !forceRefresh &&
    cachedVimeoData &&
    Date.now() - cachedVimeoData.timestamp < cacheAge
  ) {
    return sendJson(res, 200, {
      success: true,
      source: "cache",
      count: cachedVimeoData.videos.length,
      videos: cachedVimeoData.videos,
      lastUpdated: cachedVimeoData.timestamp,
    });
  }

  try {
    const fetchedVideos: VimeoRawVideo[] = [];
    let page = 1;

    while (page <= 10) {
      const vimeoApiUrl = `https://vimeo.com/api/v2/powergestor/videos.json?page=${page}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      try {
        const response = await fetch(vimeoApiUrl, {
          signal: controller.signal,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
        });
        clearTimeout(timeout);

        if (!response.ok) break;
        const data = (await response.json()) as unknown;
        if (!Array.isArray(data) || data.length === 0) break;

        fetchedVideos.push(...(data as VimeoRawVideo[]));
        page++;
      } catch {
        clearTimeout(timeout);
        break;
      }
    }

    if (fetchedVideos.length > 0) {
      const formatted: FormattedVideo[] = fetchedVideos.map((v, index) => {
        const mins = v.duration ? Math.round(v.duration / 60) : 0;
        const durationStr = mins > 0 ? `${mins} min` : "Vídeo";
        return {
          id: String(v.id),
          number: index + 1,
          title: (v.title || `Aula ${index + 1}`).trim(),
          module: categorizeVimeoVideo(v.title || ""),
          url: v.url || `https://vimeo.com/${v.id}`,
          description: (v.description || "")
            .replace(/[\r\n]+/g, " ")
            .trim()
            .slice(0, 200),
          duration: durationStr,
          thumbnail:
            v.thumbnail_medium || v.thumbnail_large || v.thumbnail_small || "",
          uploadDate: v.upload_date || "",
        };
      });

      cachedVimeoData = {
        videos: formatted,
        timestamp: Date.now(),
      };

      return sendJson(res, 200, {
        success: true,
        source: "live",
        count: formatted.length,
        videos: formatted,
        lastUpdated: cachedVimeoData.timestamp,
      });
    }

    if (cachedVimeoData && cachedVimeoData.videos.length > 0) {
      return sendJson(res, 200, {
        success: true,
        source: "stale_cache",
        count: cachedVimeoData.videos.length,
        videos: cachedVimeoData.videos,
        lastUpdated: cachedVimeoData.timestamp,
      });
    }

    return sendJson(res, 200, {
      success: false,
      source: "empty",
      count: 0,
      videos: [],
    });
  } catch (err) {
    console.error("Erro ao buscar vídeos do Vimeo:", err);
    if (cachedVimeoData && cachedVimeoData.videos.length > 0) {
      return sendJson(res, 200, {
        success: true,
        source: "error_fallback_cache",
        count: cachedVimeoData.videos.length,
        videos: cachedVimeoData.videos,
        lastUpdated: cachedVimeoData.timestamp,
      });
    }
    return sendJson(res, 500, {
      success: false,
      error: "Não foi possível consultar vídeos no Vimeo.",
    });
  }
}
