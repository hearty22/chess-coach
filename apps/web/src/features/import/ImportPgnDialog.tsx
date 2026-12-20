import { useEffect, useMemo, useState } from "react";
import { createGameFromPgn, type Color, type GameMeta, type GameState } from "@hearty22/chess-core";

import styles from "./ImportPgnDialog.module.css";

export interface ImportPgnInput {
  pgn: string;
  playerColor: Color;
  game: GameState;
  meta: GameMeta;
}

interface ImportPgnDialogProps {
  open: boolean;
  onClose: () => void;
  onImport: (input: ImportPgnInput) => Promise<void>;
}

type Preview = { ok: true; game: GameState; meta: GameMeta } | { ok: false; error: string };

export function ImportPgnDialog({ open, onClose, onImport }: ImportPgnDialogProps) {
  const [pgn, setPgn] = useState("");
  const [playerColor, setPlayerColor] = useState<Color>("white");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = useMemo<Preview | null>(() => {
    if (pgn.trim().length === 0) {
      return null;
    }
    try {
      const { game, meta } = createGameFromPgn(pgn);
      return { ok: true, game, meta };
    } catch (cause) {
      return { ok: false, error: cause instanceof Error ? cause.message : "PGN inválido" };
    }
  }, [pgn]);

  useEffect(() => {
    if (!open) {
      setPgn("");
      setPlayerColor("white");
      setBusy(false);
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  async function handleImport(): Promise<void> {
    if (!preview?.ok || busy) {
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onImport({ pgn: pgn.trim(), playerColor, game: preview.game, meta: preview.meta });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo importar la partida");
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(file: File | undefined): Promise<void> {
    if (!file) return;
    try {
      setPgn(await file.text());
      setError(null);
    } catch {
      setError("No se pudo leer el archivo");
    }
  }

  return (
    // A click on the backdrop closes the dialog; the Close button is the keyboard path.
    <div
      className={styles.overlay}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
      >
        <header className={styles.header}>
          <div>
            <p className={styles.kicker}>Partida ya jugada</p>
            <h2 id="import-title" className={styles.title}>
              Importar PGN
            </h2>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </header>

        <p className={styles.hint}>
          Pegá el PGN o subí un archivo. Se importa la línea principal; las variantes y los
          comentarios se ignoran.
        </p>

        <label className={styles.file}>
          <span>Archivo .pgn</span>
          <input
            type="file"
            accept=".pgn,text/plain,application/x-chess-pgn"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
        </label>

        <label className={styles.field}>
          <span>O pegá el PGN</span>
          <textarea
            rows={8}
            value={pgn}
            maxLength={200_000}
            placeholder={
              '[Event "..."]\n[White "..."]\n[Black "..."]\n[Result "1-0"]\n\n1. e4 e5 ...'
            }
            onChange={(event) => setPgn(event.target.value)}
          />
        </label>

        {preview && !preview.ok && (
          <p className={styles.error} role="alert">
            {preview.error}
          </p>
        )}

        {preview?.ok && (
          <div className={styles.preview}>
            <p className={styles.matchup}>
              {preview.meta.white ?? "Blancas"} <span>vs</span> {preview.meta.black ?? "Negras"}
            </p>
            <p className={styles.meta}>
              {preview.meta.result} · {preview.game.moves.length} jugadas
              {preview.meta.headers.Date ? ` · ${preview.meta.headers.Date}` : ""}
            </p>
          </div>
        )}

        <label className={styles.field}>
          <span>Jugás con</span>
          <select
            value={playerColor}
            onChange={(event) => setPlayerColor(event.target.value as Color)}
          >
            <option value="white">Blancas</option>
            <option value="black">Negras</option>
          </select>
        </label>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={() => void handleImport()}
            disabled={!preview?.ok || busy}
          >
            {busy ? "Importando…" : "Importar partida"}
          </button>
        </div>
      </section>
    </div>
  );
}
