import { describe, expect, it } from "vitest";

import { gamePgn, pgnFileName } from "./pgn-download";

describe("PGN download", () => {
  it("names the file from both players and the date", () => {
    expect(pgnFileName("José Álvarez", "Ana", "2026-01-02T10:00:00.000Z")).toBe(
      "chess-coach-jose-alvarez-vs-ana-2026-01-02.pgn",
    );
    expect(pgnFileName(undefined, undefined, null)).toBe(
      "chess-coach-blancas-vs-negras-sin-fecha.pgn",
    );
  });

  it("builds the PGN with the shared helper", () => {
    const pgn = gamePgn({
      moves: [{ san: "e4" }, { san: "e5" }],
      white: "Ana",
      black: "Beto",
      playedAt: "2026-01-02T10:00:00.000Z",
      result: "1-0",
    });
    expect(pgn).toContain('[White "Ana"]');
    expect(pgn).toContain('[Black "Beto"]');
    expect(pgn).toContain('[Date "2026.01.02"]');
    expect(pgn).toContain("e4 e5");
    expect(pgn.trim().endsWith("1-0")).toBe(true);
  });
});
