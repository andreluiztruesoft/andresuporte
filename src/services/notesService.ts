import { NoteData, NoteHistoryEntry } from '../types';
import { UnauthorizedError } from './authService';

export interface NoteApiResponse {
  success: boolean;
  note?: NoteData;
  history?: NoteHistoryEntry[];
  historyEntry?: NoteHistoryEntry | null;
  applied?: boolean;
  clientSeq?: number | null;
  error?: unknown;
  message?: unknown;
}

function extractErrorMessage(data: unknown, fallback: string): string {
  if (!data) return fallback;
  if (typeof data === 'string' && data.trim()) {
    return data.trim();
  }
  if (typeof data !== 'object') return fallback;

  const record = data as Record<string, unknown>;

  if (typeof record.error === 'string' && record.error.trim()) {
    return record.error.trim();
  }

  if (record.error && typeof record.error === 'object') {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.message === 'string' && nested.message.trim()) {
      return nested.message.trim();
    }
    if (typeof nested.code === 'string' && nested.code.trim()) {
      return `${fallback} (${nested.code.trim()})`;
    }
  }

  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }

  return fallback;
}

export async function fetchNote(token?: string): Promise<{
  note: NoteData;
  history: NoteHistoryEntry[];
}> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch('/api/notes', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });

  const data = (await response.json().catch(() => null)) as NoteApiResponse | null;

  if (response.status === 401) {
    throw new UnauthorizedError(
      extractErrorMessage(data, 'Sessão expirada. Digite a senha do dia novamente.')
    );
  }

  if (!response.ok || !data?.success || !data.note) {
    throw new Error(
      extractErrorMessage(
        data,
        'Não foi possível carregar o bloco de notas do servidor.'
      )
    );
  }

  return {
    note: data.note,
    history: Array.isArray(data.history) ? data.history : [],
  };
}

export async function persistNote(params: {
  content: string;
  sessionId: string;
  clientSeq: number;
  token?: string;
}): Promise<{
  note: NoteData;
  applied: boolean;
  historyEntry: NoteHistoryEntry | null;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (params.token) {
    headers.Authorization = `Bearer ${params.token}`;
  }

  const response = await fetch('/api/notes', {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      content: params.content,
      sessionId: params.sessionId,
      clientSeq: params.clientSeq,
    }),
  });

  const data = (await response.json().catch(() => null)) as NoteApiResponse | null;

  if (response.status === 401) {
    throw new UnauthorizedError(
      extractErrorMessage(data, 'Sessão expirada. Digite a senha do dia novamente.')
    );
  }

  if (!response.ok || !data?.success || !data.note) {
    throw new Error(
      extractErrorMessage(
        data,
        'Não foi possível salvar o bloco de notas no servidor.'
      )
    );
  }

  return {
    note: data.note,
    applied: data.applied !== false,
    historyEntry: data.historyEntry ?? null,
  };
}

export function keepaliveSaveNote(params: {
  content: string;
  sessionId: string;
  clientSeq: number;
  token: string;
}): void {
  if (typeof fetch !== 'function' || !params.token) {
    return;
  }

  void fetch('/api/notes', {
    method: 'PUT',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      content: params.content,
      sessionId: params.sessionId,
      clientSeq: params.clientSeq,
    }),
  }).catch(() => {});
}
