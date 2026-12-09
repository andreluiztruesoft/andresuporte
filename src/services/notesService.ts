import { NoteData } from '../types';

export interface NoteApiResponse {
  success: boolean;
  note?: NoteData;
  applied?: boolean;
  clientSeq?: number | null;
  error?: string;
}

export async function fetchNote(): Promise<NoteData> {
  const response = await fetch('/api/notes', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  const data = (await response.json().catch(() => null)) as NoteApiResponse | null;

  if (!response.ok || !data?.success || !data.note) {
    throw new Error(
      data?.error || 'Não foi possível carregar o bloco de notas do servidor.'
    );
  }

  return data.note;
}

export async function persistNote(params: {
  content: string;
  sessionId: string;
  clientSeq: number;
}): Promise<{ note: NoteData; applied: boolean }> {
  const response = await fetch('/api/notes', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      content: params.content,
      sessionId: params.sessionId,
      clientSeq: params.clientSeq,
    }),
  });

  const data = (await response.json().catch(() => null)) as NoteApiResponse | null;

  if (!response.ok || !data?.success || !data.note) {
    throw new Error(
      data?.error || 'Não foi possível salvar o bloco de notas no servidor.'
    );
  }

  return {
    note: data.note,
    applied: data.applied !== false,
  };
}

export function beaconSaveNote(params: {
  content: string;
  sessionId: string;
  clientSeq: number;
}): void {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return;
  }
  const payload = JSON.stringify({
    content: params.content,
    sessionId: params.sessionId,
    clientSeq: params.clientSeq,
  });
  const blob = new Blob([payload], { type: 'application/json' });
  navigator.sendBeacon('/api/notes', blob);
}
