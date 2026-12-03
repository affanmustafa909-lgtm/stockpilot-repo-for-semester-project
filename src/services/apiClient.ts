import { auth } from '../lib/firebase.ts';

let memoryAccessToken: string | null = null;

export function setSessionAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }
  if (memoryAccessToken) {
    return {
      Authorization: `Bearer ${memoryAccessToken}`,
      'Content-Type': 'application/json',
    };
  }
  throw new ApiError('Your session has expired. Please sign in again.', 401);
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = await getAuthHeaders();
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: {
        ...headers,
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError('Network error. Please check your connection and try again.', 0);
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export async function fetchAdminBlob(path: string): Promise<Blob> {
  const authHeaders = await getAuthHeaders();
  const headers: Record<string, string> = {
    Authorization: authHeaders.Authorization,
  };
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      headers,
    });
  } catch {
    throw new ApiError('Network error while loading file.', 0);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Failed to fetch file (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return response.blob();
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const DATA_CHANGED_EVENT = 'stockpilot:data-changed';

export function notifyDataChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT));
  }
}
