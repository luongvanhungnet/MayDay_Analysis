import type { User } from "./types";
import type { NativeTable } from "./native-model";

export interface Session {
  token: string;
  user: User;
}
const SESSION_KEY = "mayday.session";
const SCHEMA_CACHE_KEY = "mayday.native-schema.v1";
let session: Session | null = null;
function clearSchemaCache() {
  try {
    sessionStorage.removeItem(SCHEMA_CACHE_KEY);
  } catch {
    // Schema loading still works without browser storage.
  }
}
function expireSession(requestToken?: string) {
  if (!requestToken || session?.token !== requestToken) return;
  storeSession(null);
  window.dispatchEvent(new Event("mayday:unauthorized"));
}
export function restoreSession(): Session | null {
  try {
    const parsed = JSON.parse(
      sessionStorage.getItem(SESSION_KEY) || "null",
    ) as Session | null;
    session =
      typeof parsed?.token === "string" &&
      parsed.token.length > 0 &&
      typeof parsed.user?.id === "string" &&
      typeof parsed.user?.full_name === "string" &&
      parsed.user?.role
        ? parsed
        : null;
  } catch {
    session = null;
  }
  if (!session) clearSchemaCache();
  return session;
}
export function storeSession(value: Session | null) {
  if (
    !value ||
    session?.token !== value.token ||
    session?.user.id !== value.user.id ||
    session?.user.role !== value.user.role
  ) {
    clearSchemaCache();
  }
  session = value;
  if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
  else sessionStorage.removeItem(SESSION_KEY);
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: number,
  ) {
    super(message);
  }
}

export function getApiUrl(path: string): string {
  const envUrl = import.meta.env.VITE_API_URL;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;

  if (!envUrl) {
    return `/api/v1${cleanPath}`;
  }

  // Remove trailing slashes: e.g. "https://api.vercel.app/" -> "https://api.vercel.app"
  let base = envUrl.trim().replace(/\/+$/, "");

  // If the base URL does not end with /api/v1 and path doesn't start with /api/v1, append /api/v1
  if (!base.endsWith("/api/v1") && !cleanPath.startsWith("/api/v1")) {
    base = `${base}/api/v1`;
  }

  return `${base}${cleanPath}`;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ data: T; meta?: PageMeta }> {
  const headers = new Headers(options.headers);
  const requestToken = session?.token;
  if (requestToken) headers.set("Authorization", `Bearer ${requestToken}`);
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(getApiUrl(path), { ...options, headers });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError(
      "Không kết nối được máy chủ. Vui lòng kiểm tra kết nối và thử lại.",
      0,
    );
  }
  const envelope = (await response.json().catch(() => null)) as {
    code?: number;
    message?: string | string[];
    data?: T;
    meta?: PageMeta;
  } | null;
  if (
    !response.ok ||
    (envelope?.code && envelope.code !== 1000 && envelope.code !== 1001)
  ) {
    if (response.status === 401) {
      expireSession(requestToken);
    }
    const message = Array.isArray(envelope?.message)
      ? envelope.message.join("; ")
      : envelope?.message;
    throw new ApiError(
      message || `Yêu cầu thất bại (${response.status}).`,
      response.status,
      envelope?.code,
    );
  }
  return { data: envelope?.data as T, meta: envelope?.meta };
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  return (await request<T>(path, options)).data;
}
export async function loadNativeSchema(
  path: string,
  options: RequestInit,
): Promise<NativeTable[]> {
  const owner = session;
  if (owner) {
    try {
      const cached: unknown = JSON.parse(sessionStorage.getItem(SCHEMA_CACHE_KEY) ?? "null");
      if (Array.isArray(cached)) return cached as NativeTable[];
    } catch {
      clearSchemaCache();
    }
  }
  const tables = await api<NativeTable[]>(path, options);
  if (owner && session === owner && !options.signal?.aborted && Array.isArray(tables)) {
    try {
      sessionStorage.setItem(SCHEMA_CACHE_KEY, JSON.stringify(tables));
    } catch {
      // A full or unavailable cache must not hide the loaded schema.
    }
  }
  return tables;
}
export const post = <T>(path: string, data: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(data) });
export const put = <T>(path: string, data: unknown) =>
  api<T>(path, { method: "PUT", body: JSON.stringify(data) });
export const patch = <T>(path: string, data: unknown) =>
  api<T>(path, { method: "PATCH", body: JSON.stringify(data) });
export const remove = (path: string) => api(path, { method: "DELETE" });
export async function apiBlob(
  path: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const requestToken = session?.token;
  let response: Response;
  try {
    response = await fetch(getApiUrl(path), {
      signal,
      headers: requestToken ? { Authorization: `Bearer ${requestToken}` } : {},
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("Không tải được ảnh. Vui lòng kiểm tra kết nối.", 0);
  }
  if (!response.ok) {
    if (response.status === 401) {
      expireSession(requestToken);
    }
    const error = (await response.json().catch(() => null)) as {
      message?: string;
      code?: number;
    } | null;
    throw new ApiError(
      error?.message ?? "Không tải được ảnh.",
      response.status,
      error?.code,
    );
  }
  return response.blob();
}
export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  total_pages?: number;
  pages?: number;
}
export async function apiPage<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ items: T[]; meta?: PageMeta }> {
  const envelope = await request<T[]>(path, options);
  return { items: envelope.data, meta: envelope.meta };
}
