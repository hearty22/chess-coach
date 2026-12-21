import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiError, apiFetch, expectOk, parseResponse } from "./api";
import { onUnauthorized } from "./unauthorized";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("parseResponse", () => {
  it("devuelve el payload validado contra el esquema", async () => {
    const data = await parseResponse(json({ ok: true }), z.object({ ok: z.boolean() }), "fallback");
    expect(data.ok).toBe(true);
  });

  it("expone el error de la API con su status e issues", async () => {
    const response = json({ error: "Datos inválidos", issues: ["Email inválido"] }, 400);

    await expect(
      parseResponse(response, z.object({ ok: z.boolean() }), "fallback"),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 400,
      message: "Email inválido",
      issues: ["Email inválido"],
    });
  });

  it("usa el fallback si el error no tiene el envelope esperado", async () => {
    const response = new Response("<html>bad gateway</html>", { status: 502 });

    await expect(
      parseResponse(response, z.object({ ok: z.boolean() }), "El servicio no respondió"),
    ).rejects.toMatchObject({ status: 502, message: "El servicio no respondió" });
  });

  it("rechaza respuestas 200 que no cumplen el contrato", async () => {
    const response = json({ ok: "no" });

    const error = await parseResponse(response, z.object({ ok: z.boolean() }), "fallback").catch(
      (cause: unknown) => cause,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 200,
      message: "Respuesta inválida del servidor",
    });
  });
});

describe("expectOk", () => {
  it("no hace nada con una respuesta 2xx", async () => {
    await expect(
      expectOk(new Response(null, { status: 204 }), "fallback"),
    ).resolves.toBeUndefined();
  });

  it("tira ApiError con el mensaje del servidor", async () => {
    await expect(
      expectOk(json({ error: "La partida ya existe" }, 409), "fallback"),
    ).rejects.toMatchObject({ status: 409, message: "La partida ya existe" });
  });
});

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubUnauthorized(): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
  }

  it("cierra la sesión ante un 401 por defecto", async () => {
    stubUnauthorized();
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    try {
      await apiFetch("/api/games");
    } finally {
      off();
    }
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("no cierra la sesión si el caller desactiva el handler", async () => {
    stubUnauthorized();
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    try {
      await apiFetch("/api/coach", {}, { endSessionOn401: false });
    } finally {
      off();
    }
    expect(listener).not.toHaveBeenCalled();
  });
});
