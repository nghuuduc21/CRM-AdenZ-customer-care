/** Thin client for the class server's API (same shape as the AdenZ Care client). */

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

let onUnauthorized: () => void = () => undefined;
export function setUnauthorizedHandler(handler: () => void) { onUnauthorized = handler; }

export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Care': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const isJson = (response.headers.get('content-type') || '').includes('json');
  const data = isJson ? await response.json() : await response.text();
  if (response.status === 401 && url !== '/api/login') onUnauthorized();
  if (!response.ok) {
    const message = isJson && data && typeof data === 'object' && 'error' in data ? String((data as { error: unknown }).error) : `Lỗi ${response.status}`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export const get = <T,>(url: string) => api<T>('GET', url);
export const post = <T,>(url: string, body?: unknown) => api<T>('POST', url, body ?? {});
export const patch = <T,>(url: string, body?: unknown) => api<T>('PATCH', url, body ?? {});
export const del = <T,>(url: string) => api<T>('DELETE', url);
