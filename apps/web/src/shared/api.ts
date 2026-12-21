import { apiErrorSchema } from "@hearty22/chess-contracts";
import type { z } from "zod";

import { notifyUnauthorized } from "./unauthorized";

export const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

export function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  for (const part of document.cookie.split("; ")) {
    if (part.startsWith(prefix)) {
      return decodeURIComponent(part.slice(prefix.length));
    }
  }
  return null;
}

export interface ApiFetchOptions {
  /**
   * Por defecto un 401 se trata como sesión terminada. Los endpoints donde un
   * 401 significa otra cosa (falta la key del coach, credenciales inválidas en
   * el login) pueden desactivarlo.
   */
  endSessionOn401?: boolean;
}

/**
 * Fetch contra la API con cookies de sesión y CSRF automático en métodos
 * unsafe. En desarrollo y producción el navegador pega a `/api` del mismo
 * origen; Vite y nginx/Vercel hacen de proxy.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
  options: ApiFetchOptions = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  const method = (init.method ?? "GET").toUpperCase();

  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const token = readCookie("cc_csrf");
    if (token) {
      headers.set("x-csrf-token", token);
    }
  }

  const response = await fetch(apiUrl(path), {
    credentials: "include",
    ...init,
    headers,
  });
  if (response.status === 401 && options.endSessionOn401 !== false) {
    notifyUnauthorized();
  }
  return response;
}

/** Error de API con status HTTP, mensaje y issues de validación opcionales. */
export class ApiError extends Error {
  readonly status: number;
  readonly issues: string[] | undefined;

  constructor(status: number, message: string, issues?: string[]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.issues = issues;
  }
}

async function readPayload(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function errorFromPayload(status: number, payload: unknown, fallback: string): ApiError {
  const parsed = apiErrorSchema.safeParse(payload);
  if (!parsed.success) {
    return new ApiError(status, fallback);
  }
  const issues = parsed.data.issues;
  return new ApiError(status, issues?.[0] ?? parsed.data.error, issues);
}

/** Valida la respuesta contra el contrato Zod y tira ApiError si no cumple. */
export async function parseResponse<T extends z.ZodType>(
  response: Response,
  schema: T,
  fallback: string,
): Promise<z.infer<T>> {
  const payload = await readPayload(response);

  if (!response.ok) {
    throw errorFromPayload(response.status, payload, fallback);
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      "Respuesta inválida del servidor",
      parsed.error.issues.map((issue) => issue.message),
    );
  }
  return parsed.data;
}

/** Para endpoints sin cuerpo de respuesta (204): tira ApiError si no fue 2xx. */
export async function expectOk(response: Response, fallback: string): Promise<void> {
  if (response.ok) {
    return;
  }
  const payload = await readPayload(response);
  throw errorFromPayload(response.status, payload, fallback);
}
