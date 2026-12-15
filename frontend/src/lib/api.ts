/* Minimal Sanctum-aware API client. Cookies only: no tokens in the bundle. */

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errors: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;

  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const cookie = part.trim();
    if (cookie.startsWith(prefix)) {
      try {
        return decodeURIComponent(cookie.slice(prefix.length));
      } catch {
        return cookie.slice(prefix.length);
      }
    }
  }
  return null;
}

/**
 * Ask Laravel to set the XSRF-TOKEN cookie. Called before every mutating
 * request so a regenerated session (login/logout) never leaves a stale token.
 */
export async function ensureCsrfCookie(): Promise<void> {
  await fetch(apiUrl('/sanctum/csrf-cookie'), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
}

export function csrfHeaders(): Record<string, string> {
  const token = readCookie('XSRF-TOKEN');
  return token ? { 'X-XSRF-TOKEN': token } : {};
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  json?: unknown;
  headers?: Record<string, string>;
  /** Abort the request after this many milliseconds (optional). */
  timeout?: number;
}

function errorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const obj = data as { message?: unknown; errors?: Record<string, unknown> };

    if (obj.errors && typeof obj.errors === 'object') {
      for (const value of Object.values(obj.errors)) {
        if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
        if (typeof value === 'string') return value;
      }
    }

    if (typeof obj.message === 'string' && obj.message) return obj.message;
  }

  return fallback;
}

function validationErrors(data: unknown): Record<string, string[]> {
  if (data && typeof data === 'object') {
    const errors = (data as { errors?: unknown }).errors;
    if (errors && typeof errors === 'object') {
      return errors as Record<string, string[]>;
    }
  }
  return {};
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  if (mutating) await ensureCsrfCookie();

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...csrfHeaders(),
    ...(options.headers ?? {}),
  };

  const init: RequestInit = {
    method,
    credentials: 'include',
    headers,
  };

  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.json);
  }

  const controller = options.timeout ? new AbortController() : undefined;
  const timer = options.timeout ? setTimeout(() => controller?.abort(), options.timeout) : undefined;

  try {
    const response = await fetch(apiUrl(path), {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
    const text = await response.text();

    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!response.ok) {
      throw new ApiError(
        errorMessage(data, `Request failed (${response.status} ${response.statusText}).`),
        response.status,
        validationErrors(data),
      );
    }

    return data as T;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The request timed out. Check your connection and try again.');
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
