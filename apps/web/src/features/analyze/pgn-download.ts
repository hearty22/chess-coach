import { exportPgn } from "@hearty22/chess-core";

export interface PgnDownloadInput {
  moves: readonly { san: string }[];
  white?: string;
  black?: string;
  playedAt: string | null;
  result: string;
}

function slug(name: string | undefined): string {
  return (name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** A file name that names both players and the game's date, without path separators. */
export function pgnFileName(
  white: string | undefined,
  black: string | undefined,
  playedAt: string | null,
): string {
  const players = `${slug(white) || "blancas"}-vs-${slug(black) || "negras"}`;
  return `chess-coach-${players}-${playedAt?.slice(0, 10) ?? "sin-fecha"}.pgn`;
}

/** Build the PGN with the shared core helper, so Analyze exports the same shape as Play. */
export function gamePgn(input: PgnDownloadInput): string {
  const date = input.playedAt?.slice(0, 10).replace(/-/g, ".") || "????.??.??";
  return exportPgn({
    moves: input.moves,
    headers: {
      Event: "Chess Coach",
      White: input.white || "Blancas",
      Black: input.black || "Negras",
      Date: date,
    },
    result: input.result,
  });
}

export function downloadPgn(input: PgnDownloadInput): void {
  const blob = new Blob([gamePgn(input)], { type: "application/x-chess-pgn" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pgnFileName(input.white, input.black, input.playedAt);
  link.click();
  URL.revokeObjectURL(url);
}
