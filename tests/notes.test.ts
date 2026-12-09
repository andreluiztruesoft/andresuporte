import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { registerNotesRoutes } from "../server/routes/notes.ts";
import { DatabaseConfigurationError } from "../server/db/client.ts";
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
  registerNotesRoutes(app, repo);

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

test("Vercel api/notes handler handles GET, PUT validation, and unsupported methods cleanly", async () => {
  const { default: vercelNotesHandler } = await import("../api/notes.ts");
  const server = http.createServer((req, res) => {
    void vercelNotesHandler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const getRes = await fetch(`${baseUrl}/api/notes`);
    assert.equal(getRes.status, 503);
    const getData = await getRes.json();
    assert.equal(getData.success, false);
    assert.equal(typeof getData.error, "string");

    const badPutRes = await fetch(`${baseUrl}/api/notes`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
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
      () => fetchNote(),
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
