let accessToken = '';
let refreshPromise: Promise<boolean> | null = null;

export function clearSession() {
  accessToken = '';
}

async function refresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async response => {
        if (!response.ok) return false;
        const data = await response.json() as { token: string };
        accessToken = data.token;
        return true;
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export async function api<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (response.status === 401 && retry && !path.startsWith('/api/auth/login')) {
    if (await refresh()) return api<T>(path, options, false);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: string };
    const statusMessages: Record<number, string> = {
      429: 'Please wait a few minutes and try again.',
      502: 'Court service is not responding, please try again later.',
      503: 'Court data service is not set up.',
    };
    throw new Error(statusMessages[response.status] || body.message || 'Something went wrong. Please try again.');
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function setAccessToken(token: string) {
  accessToken = token;
}
