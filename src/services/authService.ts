import {
  DropboxBrowseResponse,
  DropboxInfoResponse,
  PortalContentPayload,
  VideoLesson,
} from '../types';

export class UnauthorizedError extends Error {
  constructor(message = 'Sessão expirada. Digite a senha do dia novamente.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

function extractApiError(data: unknown, fallback: string): string {
  if (!data) return fallback;
  if (typeof data === 'string' && data.trim()) return data.trim();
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
  }
  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }
  return fallback;
}

export async function loginWithDailyPassword(password: string): Promise<{
  token: string;
  accessDate: string;
}> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ password }),
    cache: 'no-store',
  });

  const data = (await response.json().catch(() => null)) as {
    success?: boolean;
    token?: string;
    accessDate?: string;
    error?: unknown;
  } | null;

  if (!response.ok || !data?.success || !data.token) {
    throw new Error(
      extractApiError(data, 'Não foi possível validar a senha de acesso.')
    );
  }

  return {
    token: data.token,
    accessDate: data.accessDate || '',
  };
}

export async function fetchPortalContent(
  token: string
): Promise<PortalContentPayload> {
  const response = await fetch('/api/portal', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });

  const data = (await response.json().catch(() => null)) as {
    success?: boolean;
    portal?: PortalContentPayload;
    error?: unknown;
  } | null;

  if (response.status === 401) {
    throw new UnauthorizedError(
      extractApiError(data, 'Sessão expirada. Digite a senha do dia novamente.')
    );
  }

  if (!response.ok || !data?.success || !data.portal) {
    throw new Error(
      extractApiError(data, 'Não foi possível carregar o conteúdo do portal.')
    );
  }

  return data.portal;
}

export async function fetchProtectedVimeoVideos(
  token: string,
  force = false
): Promise<VideoLesson[]> {
  const response = await fetch(
    `/api/vimeo/videos${force ? '?force=true' : ''}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    }
  );

  const data = (await response.json().catch(() => null)) as {
    success?: boolean;
    videos?: VideoLesson[];
    error?: unknown;
  } | null;

  if (response.status === 401) {
    throw new UnauthorizedError(
      extractApiError(data, 'Sessão expirada. Digite a senha do dia novamente.')
    );
  }

  if (!response.ok || !data?.success || !Array.isArray(data.videos)) {
    throw new Error(
      extractApiError(data, 'Não foi possível sincronizar as aulas.')
    );
  }

  return data.videos;
}

export async function fetchProtectedDropboxInfo(
  token: string,
  url: string
): Promise<DropboxInfoResponse | null> {
  const response = await fetch(
    `/api/dropbox/info?url=${encodeURIComponent(url)}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    }
  );

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    return null;
  }

  return (await response.json().catch(() => null)) as DropboxInfoResponse | null;
}

export async function fetchDropboxFolder(
  token: string,
  url?: string,
  force = false
): Promise<DropboxBrowseResponse> {
  const params = new URLSearchParams();
  if (url) params.set('url', url);
  if (force) params.set('force', 'true');
  const query = params.toString();

  const response = await fetch(`/api/dropbox/browse${query ? `?${query}` : ''}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });

  const data = (await response.json().catch(() => null)) as DropboxBrowseResponse | null;

  if (response.status === 401) {
    throw new UnauthorizedError(
      extractApiError(data, 'Sessão expirada. Digite a senha do dia novamente.')
    );
  }

  if (!response.ok || !data?.success || !Array.isArray(data.items)) {
    throw new Error(
      extractApiError(data, 'Não foi possível carregar os arquivos do Dropbox.')
    );
  }

  return data;
}
