import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const DEFAULT_DROPBOX_URL =
  "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/ANtT3RuihAOgeAyWS_DU-j8?rlkey=kt7dugthnbm5i0yxq0nc00qoj&st=eozgl2gu&e=1&dl=0";
const ALLOWED_LINK_KEY = "8a4q1l47w88ytfyxpn8em";
const CACHE_TTL_MS = 5 * 60 * 1000;

declare global {
  var __truesoftSessionSecret: Buffer | undefined;
}

interface DropboxBrowseEntry {
  name: string;
  isDir: boolean;
  sizeBytes: number | null;
  updatedAt: number | null;
  extension: string;
  href: string;
  downloadUrl: string;
}

interface DropboxBrowseResult {
  folderTitle: string;
  currentPath: string;
  folderUrl: string;
  zipDownloadUrl: string;
  items: DropboxBrowseEntry[];
}

const browseCache = new Map<string, { data: DropboxBrowseResult; timestamp: number }>();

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

function isAllowedDropboxFolderUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || parsed.hostname !== "www.dropbox.com") {
      return false;
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    return (
      parts.length >= 4 &&
      parts[0] === "scl" &&
      parts[1] === "fo" &&
      parts[2] === ALLOWED_LINK_KEY
    );
  } catch {
    return false;
  }
}

function sanitizeDropboxHref(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || parsed.hostname !== "www.dropbox.com") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildZipDownloadUrl(folderUrl: string): string {
  const parsed = new URL(folderUrl);
  parsed.searchParams.set("dl", "1");
  return parsed.toString();
}

function parseDropboxFolderParts(folderUrl: string) {
  const parsed = new URL(folderUrl);
  const parts = parsed.pathname.split("/").filter(Boolean);
  const linkKey = parts[2] || ALLOWED_LINK_KEY;
  const secureHash = parts[3] || "";
  const subPath = parts
    .slice(4)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join("/");
  const rlkey = parsed.searchParams.get("rlkey") || "";
  return { linkKey, secureHash, subPath, rlkey };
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

  const parsedReqUrl = new URL(req.url || "/api/dropbox/browse", "http://localhost");
  const requestedUrl = parsedReqUrl.searchParams.get("url")?.trim() || "";
  const forceRefresh = parsedReqUrl.searchParams.get("force") === "true";

  if (requestedUrl && !isAllowedDropboxFolderUrl(requestedUrl)) {
    return sendJson(res, 400, {
      success: false,
      error: "Endereço de pasta inválido.",
    });
  }

  const targetUrl = requestedUrl || DEFAULT_DROPBOX_URL;
  const cached = browseCache.get(targetUrl);
  if (!forceRefresh && cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return sendJson(res, 200, { success: true, ...cached.data });
  }

  const { linkKey, secureHash, subPath, rlkey } = parseDropboxFolderParts(targetUrl);
  const userAgent =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const pageRes = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": userAgent,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
      },
    });

    const getSetCookie = (
      pageRes.headers as unknown as { getSetCookie?: () => string[] }
    ).getSetCookie;
    const cookies =
      typeof getSetCookie === "function" ? getSetCookie.call(pageRes.headers) : [];
    const cookieHeader = cookies.map((c) => c.split(";")[0]).join("; ");
    const tCookie =
      cookies
        .find((c) => c.startsWith("t="))
        ?.split(";")[0]
        .slice(2) || "";

    if (!tCookie) {
      throw new Error("Não foi possível iniciar sessão de leitura no Dropbox.");
    }

    const collected: Array<{
      filename?: string;
      is_dir?: boolean;
      bytes?: number;
      ts?: number;
      href?: string;
    }> = [];
    let folderTitle = subPath ? subPath.split("/").pop() || "TRUESOFT" : "TRUESOFT";
    let voucher: string | undefined;
    let pageCount = 0;

    while (pageCount < 5) {
      pageCount++;
      const form = new URLSearchParams({
        link_key: linkKey,
        link_type: "s",
        secure_hash: secureHash,
        rlkey,
        sub_path: subPath,
        t: tCookie,
        is_xhr: "true",
      });
      if (voucher) {
        form.set("voucher", voucher);
      }

      const listRes = await fetch(
        "https://www.dropbox.com/list_shared_link_folder_entries",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            Cookie: cookieHeader,
            "X-Requested-With": "XMLHttpRequest",
            Origin: "https://www.dropbox.com",
            Referer: targetUrl,
            "User-Agent": userAgent,
          },
          body: form.toString(),
        }
      );

      if (!listRes.ok) {
        throw new Error(`Dropbox respondeu com status ${listRes.status}`);
      }

      const contentType = listRes.headers.get("content-type") || "";
      if (!contentType.includes("json")) {
        throw new Error("Resposta inesperada ao listar arquivos do Dropbox.");
      }

      const data = (await listRes.json()) as {
        entries?: Array<{
          filename?: string;
          is_dir?: boolean;
          bytes?: number;
          ts?: number;
          href?: string;
        }>;
        has_more_entries?: boolean;
        next_request_voucher?: string;
        folder?: { filename?: string };
      };

      if (data.folder?.filename && !subPath) {
        folderTitle = data.folder.filename;
      }
      if (Array.isArray(data.entries)) {
        collected.push(...data.entries);
      }
      if (data.has_more_entries && data.next_request_voucher) {
        voucher = data.next_request_voucher;
      } else {
        break;
      }
    }

    const items: DropboxBrowseEntry[] = collected
      .map((entry) => {
        const name = typeof entry.filename === "string" ? entry.filename.trim() : "";
        const safeHref = entry.href ? sanitizeDropboxHref(entry.href) : null;
        if (!name || !safeHref) return null;

        const isDir = Boolean(entry.is_dir);
        const ext = isDir
          ? "folder"
          : name.includes(".")
            ? name.split(".").pop()?.toLowerCase() || "file"
            : "file";

        return {
          name,
          isDir,
          sizeBytes:
            !isDir && typeof entry.bytes === "number" && Number.isFinite(entry.bytes)
              ? entry.bytes
              : null,
          updatedAt:
            typeof entry.ts === "number" && Number.isFinite(entry.ts)
              ? entry.ts
              : null,
          extension: ext,
          href: safeHref,
          downloadUrl: buildZipDownloadUrl(safeHref),
        };
      })
      .filter((item): item is DropboxBrowseEntry => item !== null)
      .sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
      });

    const result: DropboxBrowseResult = {
      folderTitle,
      currentPath: subPath,
      folderUrl: targetUrl,
      zipDownloadUrl: buildZipDownloadUrl(targetUrl),
      items,
    };

    browseCache.set(targetUrl, { data: result, timestamp: Date.now() });
    return sendJson(res, 200, { success: true, ...result });
  } catch (error) {
    return sendJson(res, 502, {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível carregar o conteúdo da pasta no Dropbox.",
    });
  } finally {
    clearTimeout(timeout);
  }
}
