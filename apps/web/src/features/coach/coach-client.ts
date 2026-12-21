import {
  coachConfigSchema,
  coachResponseSchema,
  type CoachConfig,
  type CoachHistoryEntry,
  type CoachResponse,
} from "@hearty22/chess-contracts";
import type { GameReport } from "@hearty22/chess-core";

import { apiFetch, parseResponse } from "../../shared/api";

export type { CoachConfig, CoachHistoryEntry, CoachResponse };

export async function fetchCoachConfig(signal?: AbortSignal): Promise<CoachConfig> {
  const response = await apiFetch("/api/config", signal ? { signal } : {});
  return parseResponse(response, coachConfigSchema, "No se pudo leer la configuración del coach");
}

export async function askCoach(input: {
  apiKey: string;
  provider: string;
  model: string;
  reasoning: string;
  report: GameReport;
  plies: number[];
  question?: string;
  history?: CoachHistoryEntry[];
  signal?: AbortSignal;
}): Promise<CoachResponse> {
  const response = await apiFetch(
    "/api/coach",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(input.apiKey ? { "x-coach-key": input.apiKey } : {}),
      },
      body: JSON.stringify({
        provider: input.provider,
        model: input.model,
        reasoning: input.reasoning,
        report: input.report,
        plies: input.plies,
        language: "es",
        ...(input.question ? { question: input.question } : {}),
        ...(input.history ? { history: input.history } : {}),
      }),
      ...(input.signal ? { signal: input.signal } : {}),
    },
    // Un 401 acá es la key del proveedor que falta, no una sesión vencida.
    { endSessionOn401: false },
  );

  return parseResponse(response, coachResponseSchema, "El coach no pudo responder");
}
