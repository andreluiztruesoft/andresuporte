import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import crypto from "node:crypto";
import {
  createSessionToken,
  getTodayAccessInfo,
  verifySessionToken,
} from "../server/auth/session.ts";
import { registerAuthRoutes } from "../server/routes/auth.ts";
import { registerPortalRoutes } from "../server/routes/portal.ts";
import { registerNotesRoutes } from "../server/routes/notes.ts";
import {
  isAllowedDropboxFolderUrl,
  registerDropboxRoutes,
} from "../server/routes/dropbox.ts";
import { DatabaseConfigurationError } from "../server/db/client.ts";
import type { DailyPasswordRepository } from "../server/db/dailyPasswordRepository.ts";
import {
  MAX_HISTORY_ENTRIES,
  type GetNoteResult,
  type NoteHistoryRecord,
  type NotesRepository,
  type SaveNoteInput,
  type SaveNoteResult,
} from "../server/db/notesRepository.ts";

class InMemoryTestNotesRepository implements NotesRepository {
  private row: {
    id: number;
    content: string;
    version: number;
    updatedAt: string;
    lastSessionId: string | null;
    lastClientSeq: number | null;
  } | null = null;

  private history: NoteHistoryRecord[] = [];
  private nextHistoryId = 1;

  public shouldFail = false;

  async getNote(): Promise<GetNoteResult> {
    if (this.shouldFail) {
      throw new Error("Não foi possível carregar o bloco de notas no banco de dados.");
    }
    const recentHistory = this.history.slice(0, MAX_HISTORY_ENTRIES);
    if (!this.row) {
      return {
        note: {
          id: null,
          content: "",
          version: 0,
          updatedAt: null,
          exists: false,
        },
        history: recentHistory,
      };
    }
    return {
      note: {
        id: this.row.id,
        content: this.row.content,
        version: this.row.version,
        updatedAt: this.row.updatedAt,
        exists: true,
      },
      history: recentHistory,
    };
  }

  async saveNote(input: SaveNoteInput): Promise<SaveNoteResult> {
    if (this.shouldFail) {
      throw new Error("Não foi possível salvar o bloco de notas no banco de dados.");
    }

    const sessionId = input.sessionId ?? null;
    const clientSeq = input.clientSeq ?? null;
    const nowIso = new Date().toISOString();

    if (!this.row) {
      this.row = {
        id: 1,
        content: input.content,
        version: 1,
        updatedAt: nowIso,
        lastSessionId: sessionId,
        lastClientSeq: clientSeq,
      };
      const entry: NoteHistoryRecord = {
        id: this.nextHistoryId++,
        content: input.content,
        version: 1,
        createdAt: nowIso,
      };
      this.history = [entry, ...this.history].slice(0, MAX_HISTORY_ENTRIES);
      return {
        note: {
          id: this.row.id,
          content: this.row.content,
          version: this.row.version,
          updatedAt: this.row.updatedAt,
          exists: true,
        },
        applied: true,
        historyEntry: entry,
      };
    }

    const isStaleFromSameSession =
      this.row.lastSessionId !== null &&
      sessionId !== null &&
      this.row.lastSessionId === sessionId &&
      this.row.lastClientSeq !== null &&
      clientSeq !== null &&
      clientSeq <= this.row.lastClientSeq;

    if (isStaleFromSameSession) {
      return {
        note: {
          id: this.row.id,
          content: this.row.content,
          version: this.row.version,
          updatedAt: this.row.updatedAt,
          exists: true,
        },
        applied: false,
        historyEntry: null,
      };
    }

    const previousContent = this.row.content;
    this.row = {
      id: this.row.id,
      content: input.content,
      version: this.row.version + 1,
      updatedAt: nowIso,
      lastSessionId: sessionId,
      lastClientSeq: clientSeq,
    };

    let historyEntry: NoteHistoryRecord | null = null;
    if (previousContent !== input.content) {
      historyEntry = {
        id: this.nextHistoryId++,
        content: input.content,
        version: this.row.version,
        createdAt: nowIso,
      };
      this.history = [historyEntry, ...this.history].slice(0, MAX_HISTORY_ENTRIES);
    }

    return {
      note: {
        id: this.row.id,
        content: this.row.content,
        version: this.row.version,
        updatedAt: this.row.updatedAt,
        exists: true,
      },
      applied: true,
      historyEntry,
    };
  }
}

async function createTestServer(repo: NotesRepository) {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  registerNotesRoutes(app, repo, { requireAuthentication: false });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

test("GET /api/notes returns empty note and empty history when none exists without creating records", async () => {
  const repo = new InMemoryTestNotesRepository();
  const { server, baseUrl } = await createTestServer(repo);
  try {
    const res1 = await fetch(`${baseUrl}/api/notes`);
    assert.equal(res1.status, 200);
    const data1 = await res1.json();
    assert.equal(data1.success, true);
    assert.equal(data1.note.exists, false);
    assert.equal(data1.note.content, "");
    assert.equal(data1.note.version, 0);
    assert.deepEqual(data1.history, []);

    const res2 = await fetch(`${baseUrl}/api/notes`);
    const data2 = await res2.json();
    assert.equal(data2.note.exists, false);
  } finally {
    server.close();
  }
});

test("PUT /api/notes persists multiline text, empty string, and records non-duplicate modification history", async () => {
  const repo = new InMemoryTestNotesRepository();
  const { server, baseUrl } = await createTestServer(repo);
  try {
    const sampleText = "Linha 1: Olá Truesoft!\nLinha 2: R$ 1.250,90 & @#%\n\nLinha 4";
    const saveRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: sampleText, sessionId: "s1", clientSeq: 1 }),
    });
    assert.equal(saveRes.status, 200);
    const saveData = await saveRes.json();
    assert.equal(saveData.success, true);
    assert.equal(saveData.note.id, 1);
    assert.equal(saveData.note.version, 1);
    assert.equal(saveData.note.content, sampleText);
    assert.equal(saveData.historyEntry.content, sampleText);
    assert.ok(saveData.historyEntry.createdAt);

    // Saving identical content manually does not create duplicate history entry
    const sameSaveRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: sampleText, sessionId: "s1", clientSeq: 2 }),
    });
    const sameSaveData = await sameSaveRes.json();
    assert.equal(sameSaveData.historyEntry, null);

    // Clear all content (empty string) updates same row and records empty modification in history
    const clearRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "", sessionId: "s1", clientSeq: 3 }),
    });
    assert.equal(clearRes.status, 200);
    const clearData = await clearRes.json();
    assert.equal(clearData.note.content, "");
    assert.equal(clearData.historyEntry.content, "");

    const reloadRes = await fetch(`${baseUrl}/api/notes`);
    const reloadData = await reloadRes.json();
    assert.equal(reloadData.history.length, 2);
    assert.equal(reloadData.history[0].content, "");
    assert.equal(reloadData.history[1].content, sampleText);
  } finally {
    server.close();
  }
});

test("History retains only the latest 100 modifications ordered newest-first", async () => {
  const repo = new InMemoryTestNotesRepository();
  const { server, baseUrl } = await createTestServer(repo);
  try {
    for (let i = 1; i <= 105; i++) {
      const res = await fetch(`${baseUrl}/api/notes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: `Modificação ${i}`,
          sessionId: "s1",
          clientSeq: i,
        }),
      });
      assert.equal(res.status, 200);
    }

    const reloadRes = await fetch(`${baseUrl}/api/notes`);
    const reloadData = await reloadRes.json();
    assert.equal(reloadData.history.length, 100);
    assert.equal(reloadData.history[0].content, "Modificação 105");
    assert.equal(reloadData.history[99].content, "Modificação 6");
  } finally {
    server.close();
  }
});

test("Out-of-order stale request from same session does not overwrite newer write or add history", async () => {
  const repo = new InMemoryTestNotesRepository();
  const { server, baseUrl } = await createTestServer(repo);
  try {
    const newerRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Versão mais recente", sessionId: "tab-A", clientSeq: 5 }),
    });
    const newerData = await newerRes.json();
    assert.equal(newerData.note.content, "Versão mais recente");
    assert.equal(newerData.applied, true);

    const staleRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Versão antiga atrasada", sessionId: "tab-A", clientSeq: 3 }),
    });
    const staleData = await staleRes.json();
    assert.equal(staleData.applied, false);
    assert.equal(staleData.historyEntry, null);
    assert.equal(staleData.note.content, "Versão mais recente");

    const newTabRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Nova aba editou", sessionId: "tab-B", clientSeq: 1 }),
    });
    const newTabData = await newTabRes.json();
    assert.equal(newTabData.applied, true);
    assert.equal(newTabData.note.content, "Nova aba editou");
  } finally {
    server.close();
  }
});

test("Validation rejects invalid payloads and returns 503 on database errors without leaking internals", async () => {
  const repo = new InMemoryTestNotesRepository();
  const { server, baseUrl } = await createTestServer(repo);
  try {
    const badRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: 12345 }),
    });
    assert.equal(badRes.status, 400);

    repo.shouldFail = true;
    const failRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Teste erro", sessionId: "s1", clientSeq: 1 }),
    });
    assert.equal(failRes.status, 503);
    const failData = await failRes.json();
    assert.equal(failData.success, false);
    assert.ok(typeof failData.error === "string");

    repo.shouldFail = false;
    const retryRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Recuperado", sessionId: "s1", clientSeq: 2 }),
    });
    assert.equal(retryRes.status, 200);
    const retryData = await retryRes.json();
    assert.equal(retryData.note.content, "Recuperado");
  } finally {
    server.close();
  }
});

test("Missing DATABASE_URL returns clean 503 error", async () => {
  const unconfiguredRepo: NotesRepository = {
    async getNote() {
      throw new DatabaseConfigurationError("DATABASE_URL não configurada.");
    },
    async saveNote() {
      throw new DatabaseConfigurationError("DATABASE_URL não configurada.");
    },
  };
  const { server, baseUrl } = await createTestServer(unconfiguredRepo);
  try {
    const res = await fetch(`${baseUrl}/api/notes`);
    assert.equal(res.status, 503);
    const data = await res.json();
    assert.equal(data.success, false);
    assert.equal(data.error, "Banco de dados não configurado no servidor.");
  } finally {
    server.close();
  }
});

test("Vercel api/notes handler enforces 401 without token and handles GET/PUT/DELETE with valid token", async () => {
  const { default: vercelNotesHandler } = await import("../api/notes.ts");
  const server = http.createServer((req, res) => {
    void vercelNotesHandler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const { token } = createSessionToken();

  try {
    const unauthGet = await fetch(`${baseUrl}/api/notes`);
    assert.equal(unauthGet.status, 401);

    const getRes = await fetch(`${baseUrl}/api/notes`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(getRes.status, 503);
    const getData = await getRes.json();
    assert.equal(getData.success, false);
    assert.equal(typeof getData.error, "string");

    const badPutRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ content: 999 }),
    });
    assert.equal(badPutRes.status, 400);
    const badPutData = await badPutRes.json();
    assert.equal(badPutData.success, false);
    assert.equal(typeof badPutData.error, "string");

    const delRes = await fetch(`${baseUrl}/api/notes`, { method: "DELETE" });
    assert.equal(delRes.status, 405);
  } finally {
    server.close();
  }
});

test("notesService never produces [object Object] when backend returns nested error object", async () => {
  const { fetchNote } = await import("../src/services/notesService.ts");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        error: {
          code: "NOT_FOUND",
          message: "The page could not be found.",
        },
      }),
      { status: 404, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;

  try {
    await assert.rejects(
      () => fetchNote("dummy-token"),
      (err: unknown) => {
        assert(err instanceof Error);
        assert.notEqual(err.message, "[object Object]");
        assert.equal(err.message, "The page could not be found.");
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Daily rotating password uses DDMMYYYY format in America/Sao_Paulo and rejects previous day tokens", () => {
  const dec14 = new Date("2026-12-14T15:00:00.000Z");
  const dec15 = new Date("2026-12-15T15:00:00.000Z");

  const info14 = getTodayAccessInfo(dec14);
  const info15 = getTodayAccessInfo(dec15);

  assert.equal(info14.accessDate, "2026-12-14");
  assert.equal(info14.expectedPassword, "14122026");
  assert.equal(info15.accessDate, "2026-12-15");
  assert.equal(info15.expectedPassword, "15122026");

  const yesterdaySession = createSessionToken(dec14);
  assert.ok(verifySessionToken(`Bearer ${yesterdaySession.token}`, dec14));
  assert.equal(verifySessionToken(`Bearer ${yesterdaySession.token}`, dec15), null);
});

test("Auth gate blocks portal and notes before login, issues token for today's password, and rate-limits brute force", async () => {
  const notesRepo = new InMemoryTestNotesRepository();
  const dailyPasswordsByDate = new Map<string, string>();

  const dailyRepo: DailyPasswordRepository = {
    async verifyPasswordForToday(submitted: string) {
      const { accessDate, expectedPassword } = getTodayAccessInfo();
      if (!dailyPasswordsByDate.has(accessDate)) {
        const salt = crypto.randomBytes(8).toString("hex");
        const hash = crypto.scryptSync(expectedPassword, salt, 32).toString("hex");
        dailyPasswordsByDate.set(accessDate, `${salt}:${hash}`);
      }
      const [salt, expectedHex] = dailyPasswordsByDate.get(accessDate)!.split(":");
      const derived = crypto.scryptSync(submitted.trim(), salt, 32);
      const expected = Buffer.from(expectedHex, "hex");
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    },
  };

  const app = express();
  app.use(express.json({ limit: "2mb" }));
  registerAuthRoutes(app, dailyRepo);
  registerPortalRoutes(app);
  registerNotesRoutes(app, notesRepo, { requireAuthentication: true });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated requests to portal and notes must fail with 401
    const unauthPortal = await fetch(`${baseUrl}/api/portal`);
    assert.equal(unauthPortal.status, 401);
    const unauthNotes = await fetch(`${baseUrl}/api/notes`);
    assert.equal(unauthNotes.status, 401);

    // 2. Wrong password returns 401
    const wrongLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
      body: JSON.stringify({ password: "01012020" }),
    });
    assert.equal(wrongLogin.status, 401);

    // 3. Today's DDMMYYYY password generates DB hash entry and returns token
    const { expectedPassword, accessDate } = getTodayAccessInfo();
    const okLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
      body: JSON.stringify({ password: expectedPassword }),
    });
    assert.equal(okLogin.status, 200);
    const loginData = await okLogin.json();
    assert.equal(loginData.success, true);
    assert.equal(loginData.accessDate, accessDate);
    assert.ok(typeof loginData.token === "string" && loginData.token.includes("."));
    assert.ok(dailyPasswordsByDate.has(accessDate));

    // 4. Authenticated requests succeed
    const portalRes = await fetch(`${baseUrl}/api/portal`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    });
    assert.equal(portalRes.status, 200);
    const portalData = await portalRes.json();
    assert.equal(portalData.success, true);
    assert.ok(portalData.portal.dropbox.url.includes("dropbox.com"));
    assert.equal(portalData.portal.videoLessons.length, 50);

    const notesRes = await fetch(`${baseUrl}/api/notes`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    });
    assert.equal(notesRes.status, 200);

    // 5. Rate limiting kicks in after 10 wrong attempts from another IP
    for (let i = 0; i < 10; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.99" },
        body: JSON.stringify({ password: "99999999" }),
      });
      assert.equal(r.status, 401);
    }
    const throttled = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.99" },
      body: JSON.stringify({ password: expectedPassword }),
    });
    assert.equal(throttled.status, 429);
  } finally {
    server.close();
  }
});

test("Vercel api/auth/login and api/portal handlers enforce auth and serve portal content after login", async () => {
  const { default: vercelLoginHandler } = await import("../api/auth/login.ts");
  const { default: vercelPortalHandler } = await import("../api/portal.ts");

  const server = http.createServer((req, res) => {
    if (req.url?.startsWith("/api/auth/login")) {
      void vercelLoginHandler(req, res);
    } else {
      void vercelPortalHandler(req, res);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const unauthPortal = await fetch(`${baseUrl}/api/portal`);
    assert.equal(unauthPortal.status, 401);

    const { expectedPassword } = getTodayAccessInfo();
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: expectedPassword }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.ok(loginData.token);

    const portalRes = await fetch(`${baseUrl}/api/portal`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    });
    assert.equal(portalRes.status, 200);
    const portalData = await portalRes.json();
    assert.equal(portalData.portal.videoLessons.length, 50);
    assert.ok(portalData.portal.manual.text.includes("TRUESOFT SISTEMAS"));
  } finally {
    server.close();
  }
});

test("GET /api/dropbox/browse enforces auth, validates allowed Dropbox share URL, and returns folder contents", async () => {
  assert.equal(
    isAllowedDropboxFolderUrl(
      "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AK7mKJvfOo0N4w9qEqmmHHg/Impressoras?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0"
    ),
    true
  );
  assert.equal(isAllowedDropboxFolderUrl("http://127.0.0.1:3000/secret"), false);
  assert.equal(
    isAllowedDropboxFolderUrl("https://www.dropbox.com/scl/fo/otherkey/hash/folder"),
    false
  );
  assert.equal(isAllowedDropboxFolderUrl("https://evil.example.com/scl/fo/8a4q1l47w88ytfyxpn8em/x"), false);

  const app = express();
  registerDropboxRoutes(app, async (folderUrl) => ({
    folderTitle: "Impressoras",
    currentPath: "Impressoras",
    folderUrl,
    zipDownloadUrl: `${folderUrl}&dl=1`,
    items: [
      {
        name: "Etiqueta",
        isDir: true,
        sizeBytes: null,
        updatedAt: null,
        extension: "folder",
        href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AAqT2OKviMrMnqLjx0ZTedo/Impressoras/Etiqueta?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
        downloadUrl:
          "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AAqT2OKviMrMnqLjx0ZTedo/Impressoras/Etiqueta?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
      },
      {
        name: "Epson TM-T20.zip",
        isDir: false,
        sizeBytes: 61242720,
        updatedAt: 1700000000,
        extension: "zip",
        href: "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AFpe3GtrqlT4VPZ57F-wSi4/Impressoras/Epson%20TM-T20.zip?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=0",
        downloadUrl:
          "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/AFpe3GtrqlT4VPZ57F-wSi4/Impressoras/Epson%20TM-T20.zip?rlkey=kt7dugthnbm5i0yxq0nc00qoj&dl=1",
      },
    ],
  }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const { token } = createSessionToken();

  try {
    const unauth = await fetch(`${baseUrl}/api/dropbox/browse`);
    assert.equal(unauth.status, 401);

    const invalidTarget = await fetch(
      `${baseUrl}/api/dropbox/browse?url=${encodeURIComponent("https://evil.example.com/foo")}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(invalidTarget.status, 400);

    const okRes = await fetch(`${baseUrl}/api/dropbox/browse`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.success, true);
    assert.equal(data.items.length, 2);
    assert.equal(data.items[0].isDir, true);
    assert.equal(data.items[1].name, "Epson TM-T20.zip");

    // Also verify Vercel handler blocks unauthenticated and invalid URLs
    const { default: vercelBrowseHandler } = await import("../api/dropbox/browse.ts");
    const vServer = http.createServer((req, res) => {
      void vercelBrowseHandler(req, res);
    });
    await new Promise<void>((resolve) => vServer.listen(0, "127.0.0.1", resolve));
    const vAddr = vServer.address();
    assert(vAddr && typeof vAddr !== "string");
    const vBase = `http://127.0.0.1:${vAddr.port}`;
    try {
      const vUnauth = await fetch(`${vBase}/api/dropbox/browse`);
      assert.equal(vUnauth.status, 401);

      const vBad = await fetch(
        `${vBase}/api/dropbox/browse?url=${encodeURIComponent("http://169.254.169.254/latest/meta-data/")}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      assert.equal(vBad.status, 400);
    } finally {
      vServer.close();
    }
  } finally {
    server.close();
  }
});
