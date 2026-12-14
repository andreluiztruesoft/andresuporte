import type { Express, Request, Response } from "express";
import { requireAuth } from "../auth/session.ts";

export interface DropboxBrowseEntry {
  name: string;
  isDir: boolean;
  sizeBytes: number | null;
  updatedAt: number | null;
  extension: string;
  href: string;
  downloadUrl: string;
}

export interface DropboxBrowseResult {
  folderTitle: string;
  currentPath: string;
  folderUrl: string;
  zipDownloadUrl: string;
  items: DropboxBrowseEntry[];
}

const DEFAULT_DROPBOX_URL =
  "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/ANtT3RuihAOgeAyWS_DU-j8?rlkey=kt7dugthnbm5i0yxq0nc00qoj&st=eozgl2gu&e=1&dl=0";
const ALLOWED_LINK_KEY = "8a4q1l47w88ytfyxpn8em";

const CACHE_TTL_MS = 5 * 60 * 1000;
const browseCache = new Map<string, { data: DropboxBrowseResult; timestamp: number }>();

const VERIFIED_FALLBACK_ENTRIES: DropboxBrowseEntry[] = [
  {
    name: "Como configurar TEF - DLL",
    isDir: true,
    sizeBytes: null,
    updatedAt: null,
    extension: "folder",
    href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AM5F-LXyExkhDpYhBjJt-0c/Como%20configurar%20TEF%20-%20DLL?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
    downloadUrl: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AM5F-LXyExkhDpYhBjJt-0c/Como%20configurar%20TEF%20-%20DLL?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
  },
  {
    name: "Impressoras",
    isDir: true,
    sizeBytes: null,
    updatedAt: null,
    extension: "folder",
    href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AK7mKJvfOo0N4w9qEqmmHHg/Impressoras?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
    downloadUrl: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AK7mKJvfOo0N4w9qEqmmHHg/Impressoras?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
  },
  {
    name: "Pinpad",
    isDir: true,
    sizeBytes: null,
    updatedAt: null,
    extension: "folder",
    href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AAuCKtQ-IeM4vHICL1uYyv8/Pinpad?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
    downloadUrl: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AAuCKtQ-IeM4vHICL1uYyv8/Pinpad?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
  },
  {
    name: "TEF Getcard",
    isDir: true,
    sizeBytes: null,
    updatedAt: null,
    extension: "folder",
    href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AKsSXVa6vY2wna73TGcRGJ4/TEF%20Getcard?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
    downloadUrl: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AKsSXVa6vY2wna73TGcRGJ4/TEF%20Getcard?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
  },
  {
    name: "TrueManager",
    isDir: true,
    sizeBytes: null,
    updatedAt: null,
    extension: "folder",
    href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/ALfM9C4EB4-ymwkmn-AxJIs/TrueManager?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
    downloadUrl: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/ALfM9C4EB4-ymwkmn-AxJIs/TrueManager?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
  },
  {
    name: "PDV1.2.5.exe",
    isDir: false,
    sizeBytes: 151081750,
    updatedAt: null,
    extension: "exe",
    href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AGSPnyaNUB7Q1zptS5rrnD4/PDV1.2.5.exe?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
    downloadUrl: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AGSPnyaNUB7Q1zptS5rrnD4/PDV1.2.5.exe?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
  },
];

export function isAllowedDropboxFolderUrl(rawUrl: string): boolean {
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

export function sanitizeDropboxHref(rawUrl: string): string | null {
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

export function buildZipDownloadUrl(folderUrl: string): string {
  const parsed = new URL(folderUrl);
  parsed.searchParams.set("dl", "1");
  return parsed.toString();
}

export function parseDropboxFolderParts(folderUrl: string): {
  linkKey: string;
  secureHash: string;
  subPath: string;
  rlkey: string;
} {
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

interface DropboxRawEntry {
  filename?: string;
  is_dir?: boolean;
  bytes?: number;
  ts?: number;
  href?: string;
}

interface DropboxListResponse {
  entries?: DropboxRawEntry[];
  has_more_entries?: boolean;
  next_request_voucher?: string;
  folder?: { filename?: string };
}

export async function fetchDropboxFolderContents(
  folderUrl: string,
  forceRefresh = false
): Promise<DropboxBrowseResult> {
  const targetUrl = isAllowedDropboxFolderUrl(folderUrl)
    ? folderUrl
    : DEFAULT_DROPBOX_URL;

  const cached = browseCache.get(targetUrl);
  if (!forceRefresh && cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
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
    const cookies = typeof getSetCookie === "function" ? getSetCookie.call(pageRes.headers) : [];
    const cookieHeader = cookies.map((c) => c.split(";")[0]).join("; ");
    const tCookie =
      cookies
        .find((c) => c.startsWith("t="))
        ?.split(";")[0]
        .slice(2) || "";

    if (!tCookie) {
      throw new Error("Não foi possível iniciar sessão de leitura no Dropbox.");
    }

    const collected: DropboxRawEntry[] = [];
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

      const data = (await listRes.json()) as DropboxListResponse;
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
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

export function registerDropboxRoutes(
  app: Express,
  fetcher: typeof fetchDropboxFolderContents = fetchDropboxFolderContents
) {
  app.get("/api/dropbox/browse", requireAuth, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

    const requestedUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    const forceRefresh = req.query.force === "true";

    if (requestedUrl && !isAllowedDropboxFolderUrl(requestedUrl)) {
      return res.status(400).json({
        success: false,
        error: "Endereço de pasta inválido.",
      });
    }

    const targetUrl = requestedUrl || DEFAULT_DROPBOX_URL;

    try {
      const result = await fetcher(targetUrl, forceRefresh);
      return res.json({
        success: true,
        ...result,
      });
    } catch (error) {
      if (!requestedUrl) {
        return res.json({
          success: true,
          folderTitle: "TRUESOFT",
          currentPath: "",
          folderUrl: DEFAULT_DROPBOX_URL,
          zipDownloadUrl: buildZipDownloadUrl(DEFAULT_DROPBOX_URL),
          items: VERIFIED_FALLBACK_ENTRIES,
          fallback: true,
        });
      }

      return res.status(502).json({
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível carregar o conteúdo da pasta no Dropbox.",
      });
    }
  });
}
