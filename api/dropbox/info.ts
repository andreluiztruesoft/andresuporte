import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const DEFAULT_DROPBOX_URL =
  "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/ANtT3RuihAOgeAyWS_DU-j8?rlkey=kt7dugthnbm5i0yxq0nc00qoj&st=eozgl2gu&e=1&dl=0";

const VERIFIED_TRUESOFT_ITEMS = [
  { name: "Pinpad", isFolder: true, type: "folder" },
  { name: "TEF Getcard", isFolder: true, type: "folder" },
  { name: "Impressoras", isFolder: true, type: "folder" },
  { name: "TrueManager", isFolder: true, type: "folder" },
  { name: "Video Aulas", isFolder: true, type: "folder" },
  { name: "PDV1.2.5.exe", isFolder: false, type: "exe" },
];

declare global {
  var __truesoftSessionSecret: Buffer | undefined;
}

let cachedDropboxData: {
  url: string;
  folderTitle: string;
  detectedItems: Array<{ name: string; isFolder: boolean; type?: string }>;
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

function isAllowedDropboxUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && parsed.hostname === "www.dropbox.com";
  } catch {
    return false;
  }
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

  const parsedReqUrl = new URL(req.url || "/api/dropbox/info", "http://localhost");
  const requestedUrl = parsedReqUrl.searchParams.get("url")?.trim() || "";
  const targetUrl =
    requestedUrl && isAllowedDropboxUrl(requestedUrl)
      ? requestedUrl
      : DEFAULT_DROPBOX_URL;

  if (
    cachedDropboxData &&
    cachedDropboxData.url === targetUrl &&
    Date.now() - cachedDropboxData.timestamp < 15 * 60 * 1000
  ) {
    return sendJson(res, 200, {
      success: true,
      url: targetUrl,
      folderTitle: cachedDropboxData.folderTitle,
      detectedItems: cachedDropboxData.detectedItems,
      hasDetectedItems: true,
    });
  }

  const downloadUrl = targetUrl.includes("dl=0")
    ? targetUrl.replace("dl=0", "dl=1")
    : targetUrl + (targetUrl.includes("?") ? "&dl=1" : "?dl=1");

  let folderTitle = "TRUESOFT";
  const discoveredItems: Array<{ name: string; isFolder: boolean; type?: string }> = [];

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(downloadUrl, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    const disp = response.headers.get("content-disposition") || "";
    const nameMatch = disp.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
    if (nameMatch && nameMatch[1]) {
      folderTitle = nameMatch[1].replace(/\.zip$/i, "").trim();
    }

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      while (totalBytes < 4 * 1024 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        totalBytes += value.length;
      }
      await reader.cancel().catch(() => {});
      clearTimeout(timeout);

      const buf = Buffer.concat(chunks);
      const rootMap = new Map<string, boolean>();
      for (let i = 0; i < buf.length - 30; i++) {
        if (
          buf[i] === 0x50 &&
          buf[i + 1] === 0x4b &&
          buf[i + 2] === 0x03 &&
          buf[i + 3] === 0x04
        ) {
          const fnLen = buf.readUInt16LE(i + 26);
          if (fnLen > 0 && fnLen < 300 && i + 30 + fnLen <= buf.length) {
            const fn = buf.toString("utf8", i + 30, i + 30 + fnLen);
            if (
              fn &&
              fn !== "/" &&
              !fn.startsWith("fonts/") &&
              !fn.startsWith("org/") &&
              !fn.startsWith("net/") &&
              !fn.startsWith("META-INF/")
            ) {
              const parts = fn.split("/").filter(Boolean);
              if (parts.length > 0) {
                const root = parts[0];
                if (
                  root !== "fonts" &&
                  root !== "org" &&
                  root !== "net" &&
                  root !== "META-INF"
                ) {
                  const isFolder = fn.endsWith("/") || parts.length > 1;
                  if (!rootMap.has(root)) {
                    rootMap.set(root, isFolder);
                  }
                }
              }
            }
          }
        }
      }

      for (const [name, isFolder] of rootMap.entries()) {
        discoveredItems.push({
          name,
          isFolder,
          type: isFolder ? "folder" : name.split(".").pop()?.toLowerCase() || "file",
        });
      }
    }
  } catch {
    // Fallback to verified folder title/items
  }

  const finalItems =
    discoveredItems.length > 0 ? discoveredItems : VERIFIED_TRUESOFT_ITEMS;
  const finalTitle = folderTitle || "TRUESOFT";

  cachedDropboxData = {
    url: targetUrl,
    folderTitle: finalTitle,
    detectedItems: finalItems,
    timestamp: Date.now(),
  };

  return sendJson(res, 200, {
    success: true,
    url: targetUrl,
    folderTitle: finalTitle,
    detectedItems: finalItems,
    hasDetectedItems: true,
  });
}
