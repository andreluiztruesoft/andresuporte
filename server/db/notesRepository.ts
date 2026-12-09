import { DatabaseConfigurationError, getPooledSql } from "./client.ts";
import { ensureNotesSchema } from "./migrate.ts";

export interface NoteRecord {
  id: number | null;
  content: string;
  version: number;
  updatedAt: string | null;
  exists: boolean;
}

export interface NoteHistoryRecord {
  id: number;
  content: string;
  version: number;
  createdAt: string;
}

export interface SaveNoteInput {
  content: string;
  sessionId?: string;
  clientSeq?: number;
  noteKey?: string;
}

export interface SaveNoteResult {
  note: NoteRecord;
  applied: boolean;
  historyEntry: NoteHistoryRecord | null;
}

export interface GetNoteResult {
  note: NoteRecord;
  history: NoteHistoryRecord[];
}

export interface NotesRepository {
  getNote(noteKey?: string): Promise<GetNoteResult>;
  saveNote(input: SaveNoteInput): Promise<SaveNoteResult>;
}

const DEFAULT_NOTE_KEY = "default";
export const MAX_HISTORY_ENTRIES = 100;

function mapRowToNote(row: {
  id: number;
  content: string;
  version: number;
  updated_at: string | Date;
}): NoteRecord {
  return {
    id: Number(row.id),
    content: row.content ?? "",
    version: Number(row.version ?? 1),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at),
    exists: true,
  };
}

function mapRowToHistory(row: {
  id: number;
  content: string;
  version: number;
  created_at: string | Date;
}): NoteHistoryRecord {
  return {
    id: Number(row.id),
    content: row.content ?? "",
    version: Number(row.version ?? 1),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

export const neonNotesRepository: NotesRepository = {
  async getNote(noteKey: string = DEFAULT_NOTE_KEY): Promise<GetNoteResult> {
    try {
      await ensureNotesSchema();
      const sql = getPooledSql();

      const rows = (await sql.query(
        `SELECT id, content, version, updated_at
         FROM notes
         WHERE note_key = $1
         LIMIT 1`,
        [noteKey]
      )) as Array<{
        id: number;
        content: string;
        version: number;
        updated_at: string | Date;
      }>;

      const historyRows = (await sql.query(
        `SELECT id, content, version, created_at
         FROM note_history
         WHERE note_key = $1
         ORDER BY id DESC
         LIMIT $2`,
        [noteKey, MAX_HISTORY_ENTRIES]
      )) as Array<{
        id: number;
        content: string;
        version: number;
        created_at: string | Date;
      }>;

      const history = (historyRows || []).map(mapRowToHistory);

      if (!rows || rows.length === 0) {
        return {
          note: {
            id: null,
            content: "",
            version: 0,
            updatedAt: null,
            exists: false,
          },
          history,
        };
      }

      return {
        note: mapRowToNote(rows[0]),
        history,
      };
    } catch (error) {
      if (error instanceof DatabaseConfigurationError) {
        throw error;
      }
      console.error("Erro ao consultar bloco de notas no Neon:", error);
      throw new Error("Não foi possível carregar o bloco de notas no banco de dados.", {
        cause: error,
      });
    }
  },

  async saveNote({
    content,
    sessionId,
    clientSeq,
    noteKey = DEFAULT_NOTE_KEY,
  }: SaveNoteInput): Promise<SaveNoteResult> {
    try {
      await ensureNotesSchema();
      const sql = getPooledSql();

      const safeSessionId =
        typeof sessionId === "string" && sessionId.trim().length > 0
          ? sessionId.trim().slice(0, 128)
          : null;
      const safeClientSeq =
        typeof clientSeq === "number" && Number.isInteger(clientSeq) && clientSeq > 0
          ? clientSeq
          : null;

      // Capture previous content so we only record history when content actually changes
      const existingRows = (await sql.query(
        `SELECT content FROM notes WHERE note_key = $1 LIMIT 1`,
        [noteKey]
      )) as Array<{ content: string }>;
      const hadRow = existingRows && existingRows.length > 0;
      const previousContent = hadRow ? existingRows[0].content : null;

      // Atomic upsert on note_key:
      // 1. Never creates duplicate rows for the same note_key.
      // 2. Prevents stale out-of-order requests from the same sessionId from overwriting newer writes.
      const rows = (await sql.query(
        `INSERT INTO notes (note_key, content, version, last_session_id, last_client_seq, updated_at)
         VALUES ($1, $2, 1, $3, $4, NOW())
         ON CONFLICT (note_key)
         DO UPDATE SET
           content = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.content
             ELSE EXCLUDED.content
           END,
           version = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.version
             ELSE notes.version + 1
           END,
           last_session_id = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.last_session_id
             ELSE EXCLUDED.last_session_id
           END,
           last_client_seq = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.last_client_seq
             ELSE EXCLUDED.last_client_seq
           END,
           updated_at = CASE
             WHEN notes.last_session_id IS NOT NULL
              AND EXCLUDED.last_session_id IS NOT NULL
              AND notes.last_session_id = EXCLUDED.last_session_id
              AND notes.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq IS NOT NULL
              AND EXCLUDED.last_client_seq <= notes.last_client_seq
             THEN notes.updated_at
             ELSE NOW()
           END
         RETURNING
           id,
           content,
           version,
           updated_at,
           (last_session_id IS NOT DISTINCT FROM $3 AND last_client_seq IS NOT DISTINCT FROM $4) AS was_applied`,
        [noteKey, content, safeSessionId, safeClientSeq]
      )) as Array<{
        id: number;
        content: string;
        version: number;
        updated_at: string | Date;
        was_applied: boolean;
      }>;

      const row = rows[0];
      const applied = Boolean(row.was_applied);
      const note = mapRowToNote(row);
      let historyEntry: NoteHistoryRecord | null = null;

      if (applied && (!hadRow || previousContent !== note.content)) {
        const insertedHistory = (await sql.query(
          `INSERT INTO note_history (note_key, content, version, created_at)
           VALUES ($1, $2, $3, $4)
           RETURNING id, content, version, created_at`,
          [noteKey, note.content, note.version, note.updatedAt]
        )) as Array<{
          id: number;
          content: string;
          version: number;
          created_at: string | Date;
        }>;

        if (insertedHistory && insertedHistory.length > 0) {
          historyEntry = mapRowToHistory(insertedHistory[0]);
        }

        // Keep only the latest 100 modifications for this note_key
        await sql.query(
          `DELETE FROM note_history
           WHERE note_key = $1
             AND id NOT IN (
               SELECT id FROM note_history
               WHERE note_key = $1
               ORDER BY id DESC
               LIMIT $2
             )`,
          [noteKey, MAX_HISTORY_ENTRIES]
        );
      }

      return {
        note,
        applied,
        historyEntry,
      };
    } catch (error) {
      if (error instanceof DatabaseConfigurationError) {
        throw error;
      }
      console.error("Erro ao salvar bloco de notas no Neon:", error);
      throw new Error("Não foi possível salvar o bloco de notas no banco de dados.", {
        cause: error,
      });
    }
  },
};
