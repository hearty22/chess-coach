import type { GameReport } from "@hearty22/chess-core";
import { describe, expect, it } from "vitest";

import { MemoryReportRepository, type SavedReport } from "./db";

function report(gameId: string): SavedReport {
  return {
    gameId,
    report: {
      version: 1,
      engine: { name: "stockfish-19-lite", version: "19.0.2", depth: 12 },
      game: { headers: {}, result: "*", plies: 0 },
      plies: [],
      metrics: {
        white: { accuracy: 100, acpl: 0, moves: 0 },
        black: { accuracy: 100, acpl: 0, moves: 0 },
      },
      weaknesses: [],
      generatedAt: "2026-01-01T10:06:00.000Z",
    } satisfies GameReport,
    createdAt: "2026-01-01T10:06:00.000Z",
  };
}

describe("MemoryReportRepository", () => {
  it("clears every saved report", async () => {
    const repository = new MemoryReportRepository();
    await repository.save(report("game-1"));
    await repository.save(report("game-2"));
    expect(await repository.list()).toHaveLength(2);

    await repository.clear();

    expect(await repository.list()).toEqual([]);
    expect(await repository.get("game-1")).toBeNull();
    expect(await repository.get("game-2")).toBeNull();
  });
});
