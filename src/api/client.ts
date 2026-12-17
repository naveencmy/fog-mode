const DEFAULT_TIMEOUT_MS = 10_000;
const BASE_URL_STORAGE_KEY = "kernelraise_api_base_url";

export class ApiConfigurationError extends Error {
  constructor(message = "Backend API base URL is not configured.") {
    super(message);
    this.name = "ApiConfigurationError";
  }
}

export class ApiHttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, message: string, body = "") {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.body = body;
  }
}

export class ApiTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
    this.name = "ApiTimeoutError";
  }
}

export function getApiBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, "");

  if (typeof window !== "undefined") {
    try {
      const stored = window.sessionStorage.getItem(BASE_URL_STORAGE_KEY)?.trim();
      if (stored) return stored.replace(/\/+$/, "");
    } catch {
      // Ignore storage access failures in restricted browsing contexts.
    }
  }
  return "";
}

export function setRuntimeApiBaseUrl(url: string): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = url.trim().replace(/\/+$/, "");
    if (cleaned) {
      window.sessionStorage.setItem(BASE_URL_STORAGE_KEY, cleaned);
    } else {
      window.sessionStorage.removeItem(BASE_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * Centralized HTTP client with timeout enforcement, AbortSignal chaining,
 * and structured error types. Never fabricates mock success responses.
 */
export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new ApiConfigurationError(
      "No backend API URL configured. Set VITE_API_BASE_URL or enter your API Gateway URL in Backend Connection settings.",
    );
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort("timeout"), timeoutMs);

  const onParentAbort = () => controller.abort("superseded");
  if (options.signal) {
    if (options.signal.aborted) {
      globalThis.clearTimeout(timeoutId);
      throw new DOMException("Aborted", "AbortError");
    }
    options.signal.addEventListener("abort", onParentAbort, { once: true });
  }

  try {
    const response = await fetch(url, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new ApiHttpError(
        response.status,
        `Backend responded with HTTP ${response.status}${text ? `: ${text.slice(0, 180)}` : ""}`,
        text,
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      const text = await response.text();
      if (!text.trim()) return {} as T;
      return JSON.parse(text) as T;
    }

    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      if (controller.signal.reason === "timeout") {
        throw new ApiTimeoutError(timeoutMs);
      }
      throw err;
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", onParentAbort);
  }
}
