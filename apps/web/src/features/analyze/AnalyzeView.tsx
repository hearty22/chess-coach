import { useEffect, useMemo, useRef, useState } from "react";
import {
  createGameFromPgn,
  type Color,
  type GameMeta,
  type GameReport,
  type GameState,
  type PlyAnalysis,
} from "@hearty22/chess-core";
import type { WasmAnalyzer } from "@hearty22/chess-engine";

import { useAuth } from "../auth/auth-context";
import { analyzeGame } from "../../entities/analysis/analyze-game";
import type { EngineStatus } from "../../entities/engine/useEngine";
import { CoachPanel } from "../coach/CoachPanel";
import { ImportPgnDialog, type ImportPgnInput } from "../import/ImportPgnDialog";
import { formatDate, formatEvalCp, formatLoss, formatResult } from "../../shared/format";
import {
  evalCache,
  gameRepository,
  LOCAL_OWNER,
  reportRepository,
  type SavedGame,
} from "../../shared/db";
import { pullReport, pushGame, pushReport } from "../../shared/games-api";
import { useGameLibrary } from "./use-game-library";
import { AnalysisBoard } from "./AnalysisBoard";
import { EvalBar } from "./EvalBar";
import { downloadPgn } from "./pgn-download";
import { LibraryRail } from "./LibraryRail";
import { MoveTable } from "./MoveTable";
import { ReportSummary } from "./ReportSummary";
import styles from "./AnalyzeView.module.css";

interface AnalyzeViewProps {
  analyzer: React.RefObject<WasmAnalyzer | null>;
  engineStatus: EngineStatus;
  importSignal: number;
  openGame: { id: string; nonce: number } | null;
  active: boolean;
}

type Panel = "summary" | "moves" | "coach";

const SAMPLE_PGN = `[Event "Partida de ejemplo"]
[White "Ana"]
[Black "Beto"]
[Result "1-0"]
[Date "2026.01.01"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`;

const CLASS_LABEL: Record<PlyAnalysis["classification"], string> = {
  best: "Mejor jugada",
  good: "Buena",
  inaccuracy: "Inexactitud",
  mistake: "Error",
  blunder: "Error grave",
};

function dateFromPgn(value: string | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})[-.](\d{2})[-.](\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function AnalyzeView({
  analyzer,
  engineStatus,
  importSignal,
  openGame,
  active,
}: AnalyzeViewProps) {
  const { user } = useAuth();
  const ownerId = user?.id ?? LOCAL_OWNER;
  const {
    history,
    reportIds,
    localCount,
    notice,
    setNotice,
    setReportIds,
    importing,
    refresh,
    importLocal,
  } = useGameLibrary();
  const [importOpen, setImportOpen] = useState(false);

  const [game, setGame] = useState<GameState | null>(null);
  const [gameId, setGameId] = useState<string | null>(null);
  const [currentPgn, setCurrentPgn] = useState<string | null>(null);
  const [players, setPlayers] = useState<{ white?: string; black?: string }>({});
  const [finishedAt, setFinishedAt] = useState<string | null>(null);
  const [playerColor, setPlayerColor] = useState<Color>("white");
  const [source, setSource] = useState<"played" | "imported">("imported");
  const [report, setReport] = useState<GameReport | null>(null);
  const [selectedPly, setSelectedPly] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel>("summary");
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{
    phase: "base" | "deep";
    done: number;
    total: number;
  } | null>(null);

  const analysisAbort = useRef<AbortController | null>(null);
  const lastImportSignal = useRef(0);
  const lastOpenGame = useRef(0);

  useEffect(() => {
    if (importSignal > lastImportSignal.current) {
      lastImportSignal.current = importSignal;
      setImportOpen(true);
    }
  }, [importSignal]);

  useEffect(() => {
    if (openGame && openGame.nonce > lastOpenGame.current) {
      lastOpenGame.current = openGame.nonce;
      void openRecord(openGame.id);
    }
  }, [openGame]);

  useEffect(() => {
    return () => analysisAbort.current?.abort();
  }, []);

  const selected = useMemo<PlyAnalysis | null>(() => {
    if (!report || selectedPly === null) return null;
    return report.plies.find((ply) => ply.ply === selectedPly) ?? null;
  }, [report, selectedPly]);

  const displayFen = report && selected ? selected.fenAfter : (game?.fen ?? "");
  const currentEval =
    report && selected ? selected.evalAfter : report && report.plies.length === 0 ? 0 : undefined;

  async function showGame(record: SavedGame, loaded: GameState, meta: GameMeta): Promise<void> {
    setGame(loaded);
    setGameId(record.id);
    setCurrentPgn(record.pgn);
    setPlayers({ white: meta.white, black: meta.black });
    setFinishedAt(record.finishedAt);
    setPlayerColor(record.playerColor);
    setSource(record.levelId === "imported" ? "imported" : "played");
    setReport(null);
    setSelectedPly(null);
    setPanel("summary");
    setNotice(null);

    let stored = await reportRepository.get(record.id);
    if (!stored && user) {
      try {
        const remote = await pullReport(record.id);
        if (remote) {
          stored = {
            gameId: record.id,
            report: remote,
            createdAt: new Date().toISOString(),
          };
          await reportRepository.save(stored);
          setReportIds((current) => new Set(current).add(record.id));
        }
      } catch {
        // Sin red: la partida se abre igual.
      }
    }

    if (stored) {
      setReport(stored.report);
      setSelectedPly(stored.report.plies.length > 0 ? stored.report.plies.length - 1 : null);
    }
  }

  async function openRecord(id: string): Promise<void> {
    const record = await gameRepository.get(id);
    if (!record) {
      setNotice("No se encontró la partida");
      return;
    }
    try {
      const { game: loaded, meta } = createGameFromPgn(record.pgn);
      await showGame(record, loaded, meta);
      await refresh();
    } catch {
      setNotice("No se pudo abrir la partida");
    }
  }

  async function handleSample(): Promise<void> {
    const { game: sampleGame, meta } = createGameFromPgn(SAMPLE_PGN);
    await handleImport({ pgn: SAMPLE_PGN, playerColor: "white", game: sampleGame, meta });
  }

  async function handleImport(input: ImportPgnInput): Promise<void> {
    const normalized = input.pgn.trim();
    const existing = history.find((entry) => entry.pgn.trim() === normalized);
    if (existing) {
      await openRecord(existing.id);
      setNotice("Esa partida ya estaba importada.");
      return;
    }

    const finishedAt = dateFromPgn(input.meta.headers.Date) ?? new Date().toISOString();
    const record: SavedGame = {
      id: crypto.randomUUID(),
      createdAt: finishedAt,
      finishedAt,
      result: input.game.result,
      pgn: normalized,
      levelId: "imported",
      timeControlId: "imported",
      playerColor: input.playerColor,
      moveCount: input.game.moves.length,
      ownerId,
    };

    await gameRepository.save(record);
    if (user) {
      await pushGame(record)
        .then(() => gameRepository.markSynced(record.id, new Date().toISOString()))
        .catch(() => undefined);
    }

    await refresh();
    await showGame(record, input.game, input.meta);
    setNotice("Partida importada. Analizala cuando quieras.");
  }

  async function handleAnalyze(): Promise<void> {
    const instance = analyzer.current;
    if (!instance || !game || !gameId || analyzing) return;

    const controller = new AbortController();
    analysisAbort.current = controller;
    setAnalyzing(true);
    setProgress(null);
    setNotice(null);

    try {
      const next = await analyzeGame({
        game,
        ...(currentPgn ? { pgn: currentPgn } : {}),
        analyzer: instance,
        cache: evalCache,
        depth: 12,
        deepDepth: 18,
        deepCount: 8,
        signal: controller.signal,
        onProgress: setProgress,
      });
      if (controller.signal.aborted) return;

      setReport(next);
      setSelectedPly(next.plies.length > 0 ? next.plies.length - 1 : null);
      setPanel("summary");
      await reportRepository.save({
        gameId,
        report: next,
        createdAt: new Date().toISOString(),
      });
      setReportIds((current) => new Set(current).add(gameId));
      if (user) {
        await pushReport(gameId, next).catch(() => {
          setNotice("Reporte guardado localmente. Se sincroniza al volver a entrar.");
        });
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setNotice(cause instanceof Error ? cause.message : "No se pudo analizar la partida");
      }
    } finally {
      setAnalyzing(false);
      setProgress(null);
      analysisAbort.current = null;
    }
  }

  function selectPly(ply: number): void {
    setSelectedPly(ply);
  }

  function step(delta: number): void {
    if (!report || report.plies.length === 0) return;
    const current = selectedPly ?? report.plies.length - 1;
    const next = Math.min(report.plies.length - 1, Math.max(0, current + delta));
    setSelectedPly(next);
  }

  const selectedMove = selected;
  const canAnalyze = Boolean(game && gameId && engineStatus === "ready" && !analyzing);

  function exportPgnFile(): void {
    if (!game) return;
    downloadPgn({
      moves: game.moves,
      white: players.white,
      black: players.black,
      playedAt: finishedAt,
      result: game.result,
    });
  }

  if (!game) {
    return (
      <section className={styles.emptyPage}>
        <div className={styles.emptyHero}>
          <p className={styles.kicker}>Analizar</p>
          <h1 className={styles.emptyTitle}>Poné una partida sobre la mesa.</h1>
          <p className={styles.emptyText}>
            Importá un PGN de Lichess, Chess.com o de esta app. Stockfish analiza en dos pasadas y
            el coach te explica los errores con evidencia.
          </p>
          <div className={styles.emptyActions}>
            <button type="button" className={styles.primary} onClick={() => setImportOpen(true)}>
              Importar PGN
            </button>
            <button type="button" className={styles.secondary} onClick={() => void handleSample()}>
              Probar con una partida de ejemplo
            </button>
          </div>
        </div>

        <div className={styles.emptyGrid}>
          <div className={styles.emptyCard}>
            <span className={styles.step}>01</span>
            <h2>Importá</h2>
            <p>Pegá el PGN o subí el archivo. Se conservan jugadores, resultado y fecha.</p>
          </div>
          <div className={styles.emptyCard}>
            <span className={styles.step}>02</span>
            <h2>Analizá</h2>
            <p>Dos pasadas: profundidad 12 en todo y 18 en los peores errores.</p>
          </div>
          <div className={styles.emptyCard}>
            <span className={styles.step}>03</span>
            <h2>Preguntá</h2>
            <p>El coach explica cada error y cita la jugada. No inventa.</p>
          </div>
        </div>

        {history.length > 0 && (
          <div className={styles.emptyLibrary}>
            <LibraryRail
              games={history}
              reportGameIds={reportIds}
              localCount={user ? localCount : 0}
              importing={importing}
              onImport={() => setImportOpen(true)}
              onImportLocal={() => void importLocal()}
              onOpenGame={(id) => void openRecord(id)}
            />
          </div>
        )}

        <ImportPgnDialog
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImport={handleImport}
        />
      </section>
    );
  }

  return (
    <section className={styles.layout} data-active={active}>
      <aside className={styles.rail}>
        <LibraryRail
          games={history}
          reportGameIds={reportIds}
          localCount={user ? localCount : 0}
          importing={importing}
          onImport={() => setImportOpen(true)}
          onImportLocal={() => void importLocal()}
          onOpenGame={(id) => void openRecord(id)}
        />
      </aside>

      <div className={styles.center}>
        <header className={styles.gameHead}>
          <div>
            <p className={styles.kicker}>
              {source === "imported" ? "Partida importada" : "Partida jugada"}
              {finishedAt ? ` · ${formatDate(finishedAt)}` : ""}
            </p>
            <h1 className={styles.gameTitle}>
              {players.white ?? "Blancas"} <span>vs</span> {players.black ?? "Negras"}
            </h1>
          </div>
          <div className={styles.gameMeta}>
            <span className={styles.resultBadge}>{formatResult(game.result)}</span>
            <span>{game.moves.length} jugadas</span>
            <span>{playerColor === "white" ? "Blancas" : "Negras"}</span>
            <button
              type="button"
              className={styles.secondary}
              onClick={exportPgnFile}
              aria-label="Exportar la partida en PGN"
            >
              Exportar PGN
            </button>
          </div>
        </header>

        <div className={styles.boardRow}>
          <EvalBar cp={currentEval ?? 0} />
          <div className={styles.boardColumn}>
            <AnalysisBoard
              fen={displayFen}
              orientation={playerColor}
              whiteName={players.white}
              blackName={players.black}
              bestUci={selectedMove?.bestUci}
              playedUci={selectedMove?.uci}
            />

            <div className={styles.nav}>
              <button type="button" onClick={() => setSelectedPly(0)} disabled={!report}>
                ⏮
              </button>
              <button type="button" onClick={() => step(-1)} disabled={!report}>
                ←
              </button>
              <span className={styles.navLabel}>
                {selectedMove
                  ? `${selectedMove.moveNumber}${selectedMove.color === "white" ? "." : "..."} ${selectedMove.san}`
                  : "Posición final"}
              </span>
              <button type="button" onClick={() => step(1)} disabled={!report}>
                →
              </button>
              <button
                type="button"
                onClick={() => setSelectedPly(report ? report.plies.length - 1 : null)}
                disabled={!report}
              >
                ⏭
              </button>
            </div>

            {selectedMove && (
              <div className={styles.moveCard}>
                <div className={styles.moveCardTop}>
                  <strong>
                    {selectedMove.moveNumber}
                    {selectedMove.color === "white" ? "." : "..."} {selectedMove.san}
                  </strong>
                  <span className={styles[selectedMove.classification]}>
                    {CLASS_LABEL[selectedMove.classification]}
                  </span>
                </div>
                <div className={styles.moveCardData}>
                  <span>Evaluación {formatEvalCp(selectedMove.evalAfter)}</span>
                  <span>Pérdida {formatLoss(selectedMove.cpLoss)}</span>
                  {selectedMove.bestLineSan[0] && <span>Mejor: {selectedMove.bestLineSan[0]}</span>}
                </div>
                {selectedMove.bestLineSan.length > 0 && (
                  <p className={styles.bestLine}>
                    {selectedMove.bestLineSan.slice(0, 5).join(" ")}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={styles.analysisBar}>
          {analyzing ? (
            <>
              <span className={styles.progress}>
                {progress
                  ? `${progress.phase === "deep" ? "Profundizando" : "Analizando"} ${progress.done}/${progress.total}`
                  : "Preparando análisis…"}
              </span>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => analysisAbort.current?.abort()}
              >
                Cancelar
              </button>
            </>
          ) : report ? (
            <>
              <span className={styles.progress}>
                Reporte listo · {report.engine.name} · profundidad {report.engine.depth}
                {report.engine.deepDepth ? `/${report.engine.deepDepth}` : ""}
              </span>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => void handleAnalyze()}
              >
                Reanalizar
              </button>
            </>
          ) : (
            <>
              <span className={styles.progress}>
                {engineStatus === "ready"
                  ? "Analizá esta partida con Stockfish en dos pasadas."
                  : "Esperando al motor…"}
              </span>
              <button
                type="button"
                className={styles.primary}
                onClick={() => void handleAnalyze()}
                disabled={!canAnalyze}
              >
                Analizar partida
              </button>
            </>
          )}
        </div>

        {notice && <p className={styles.notice}>{notice}</p>}
      </div>

      <aside className={styles.panel}>
        <div className={styles.panelTabs} role="tablist" aria-label="Análisis">
          {(
            [
              ["summary", "Resumen"],
              ["moves", "Jugadas"],
              ["coach", "Coach"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={panel === id}
              className={panel === id ? styles.panelTabActive : styles.panelTab}
              onClick={() => setPanel(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {panel === "summary" &&
          (report ? (
            <ReportSummary report={report} />
          ) : (
            <p className={styles.panelEmpty}>Analizá la partida para ver el resumen.</p>
          ))}

        {panel === "moves" &&
          (report ? (
            <MoveTable report={report} selectedPly={selectedPly} onSelectPly={selectPly} />
          ) : (
            <p className={styles.panelEmpty}>Todavía no hay jugadas analizadas.</p>
          ))}

        {panel === "coach" &&
          (report ? (
            <CoachPanel report={report} selectedPly={selectedPly} onSelectPly={selectPly} />
          ) : (
            <p className={styles.panelEmpty}>
              Analizá la partida y después pedile al coach que explique un error.
            </p>
          ))}
      </aside>

      <ImportPgnDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImport}
      />
    </section>
  );
}
