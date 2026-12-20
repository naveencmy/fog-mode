import type { ApiResponseMeta } from "@/types/api";

const DEFAULT_TIMEOUT_MS = 12_000;
const BASE_URL_STORAGE_KEY = "kernelraise_api_base_url";

export const COMMUTER_OFFLINE_MESSAGE =
  "Live train schedules are currently unavailable. Please try again in a moment.";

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

export class ApiNetworkError extends Error {
  readonly url: string;
  readonly method: string;

  constructor(method: string, url: string, detail: string) {
    super(`Network or CORS failure on ${method} ${url}: ${detail}`);
    this.name = "ApiNetworkError";
    this.url = url;
    this.method = method;
  }
}

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    try {
      const sessionUrl = window.sessionStorage.getItem(BASE_URL_STORAGE_KEY)?.trim();
      if (sessionUrl) return sessionUrl.replace(/\/+$/, "");
    } catch {
      // Ignore sessionStorage access failures in restricted browsing contexts.
    }

    try {
      const localUrl = window.localStorage.getItem(BASE_URL_STORAGE_KEY)?.trim();
      if (localUrl) return localUrl.replace(/\/+$/, "");
    } catch {
      // Ignore localStorage access failures in restricted browsing contexts.
    }
  }

  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, "");

  return "";
}

export function setRuntimeApiBaseUrl(url: string): void {
  if (typeof window === "undefined") return;
  const cleaned = url.trim().replace(/\/+$/, "");

  try {
    if (cleaned) {
      window.sessionStorage.setItem(BASE_URL_STORAGE_KEY, cleaned);
    } else {
      window.sessionStorage.removeItem(BASE_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage errors.
  }

  if (!cleaned) {
    try {
      window.localStorage.removeItem(BASE_URL_STORAGE_KEY);
    } catch {
      // Ignore localStorage errors.
    }
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function nowMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

/**
 * Centralized HTTP client returning parsed response data alongside elapsed
 * latency (ms) and raw request/response payloads for Ops / AWS diagnostics.
 */
export async function apiRequestWithMeta<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponseMeta<T>> {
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

  const startedAt = nowMs();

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
      if (import.meta.env.DEV) {
        console.error(
          `[apiClient] HTTP ${response.status} on ${options.method ?? "GET"} ${url}:`,
          text.slice(0, 300),
        );
      }
      throw new ApiHttpError(
        response.status,
        `Backend responded with HTTP ${response.status}${text ? `: ${text.slice(0, 180)}` : ""}`,
        text,
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    let parsed: T;
    if (!contentType.includes("application/json")) {
      const text = await response.text();
      parsed = (!text.trim() ? {} : JSON.parse(text)) as T;
    } else {
      parsed = (await response.json()) as T;
    }

    const latencyMs = Math.max(0, Math.round(nowMs() - startedAt));
    return {
      data: parsed,
      latencyMs,
      rawRequest: options.body ?? null,
      rawResponse: parsed,
    };
  } catch (err) {
    if (
      err === "superseded" ||
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      if (controller.signal.reason === "timeout") {
        throw new ApiTimeoutError(timeoutMs);
      }
      throw err instanceof Error ? err : new DOMException(String(err), "AbortError");
    }
    if (err instanceof TypeError) {
      const netErr = new ApiNetworkError(
        options.method ?? "GET",
        url,
        err.message || "Failed to fetch",
      );
      if (import.meta.env.DEV) {
        console.error("[apiClient]", netErr.message);
      }
      throw netErr;
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Centralized HTTP client with timeout enforcement, AbortSignal chaining,
 * and structured error types. Never fabricates mock success responses.
 */
export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const result = await apiRequestWithMeta<T>(path, options);
  return result.data;
}
