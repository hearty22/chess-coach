import { useCallback, useRef, useState } from "react";

import { useEngine } from "../entities/engine/useEngine";
import { useAuth } from "../features/auth/auth-context";
import { AnalyzeView } from "../features/analyze/AnalyzeView";
import { PlayView } from "../features/play/PlayView";
import { ProgressPage } from "../features/progress/ProgressPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { navigate, usePathname } from "../shared/router";
import styles from "./AppShell.module.css";

type Tab = "analyze" | "play" | "progress" | "settings";

const TABS: Array<{ id: Tab; label: string; path: string }> = [
  { id: "analyze", label: "Analizar", path: "/analizar" },
  { id: "play", label: "Jugar", path: "/jugar" },
  { id: "progress", label: "Progreso", path: "/progreso" },
  { id: "settings", label: "Ajustes", path: "/ajustes" },
];

function tabFromPath(pathname: string): Tab {
  if (pathname.startsWith("/jugar")) return "play";
  if (pathname.startsWith("/progreso") || pathname.startsWith("/progress")) return "progress";
  if (pathname.startsWith("/ajustes") || pathname.startsWith("/settings")) return "settings";
  return "analyze";
}

export function AppShell() {
  const pathname = usePathname();
  const tab = tabFromPath(pathname);
  const { analyzer, status, error, retry } = useEngine();
  const { user, loading, logout } = useAuth();
  const [importSignal, setImportSignal] = useState(0);
  const [openGame, setOpenGame] = useState<{ id: string; nonce: number } | null>(null);
  const [playStatus, setPlayStatus] = useState({ started: false, active: false });
  const nonce = useRef(0);

  const go = useCallback((next: Tab) => {
    const target = TABS.find((entry) => entry.id === next);
    if (target) {
      navigate(target.path);
    }
  }, []);

  const requestImport = useCallback(() => {
    go("analyze");
    setImportSignal((current) => current + 1);
  }, [go]);

  const handlePlayStatus = useCallback((status: { started: boolean; active: boolean }) => {
    setPlayStatus(status);
  }, []);

  const requestAnalysis = useCallback(
    (gameId: string) => {
      nonce.current += 1;
      setOpenGame({ id: gameId, nonce: nonce.current });
      go("analyze");
    },
    [go],
  );

  function handleTabKey(event: React.KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
      return;
    }
    event.preventDefault();
    const offset = event.key === "ArrowRight" ? 1 : -1;
    const next = TABS[(index + offset + TABS.length) % TABS.length];
    if (next) {
      go(next.id);
    }
  }

  async function handleLogout(): Promise<void> {
    await logout();
    navigate("/login");
  }

  const engineLabel =
    status === "ready" ? "Motor listo" : status === "loading" ? "Cargando motor" : "Motor caído";

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <button type="button" className={styles.brand} onClick={() => go("analyze")}>
          <span className={styles.mark} aria-hidden="true">
            ♞
          </span>
          <span>
            <span className={styles.kicker}>Chess Coach</span>
            <span className={styles.brandTitle}>Laboratorio de análisis</span>
          </span>
        </button>

        <div className={styles.tabs} role="tablist" aria-label="Secciones">
          {TABS.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className={tab === entry.id ? styles.tabActive : styles.tab}
              onClick={() => go(entry.id)}
              onKeyDown={(event) => handleTabKey(event, index)}
            >
              {entry.label}
              {entry.id === "play" && playStatus.started && playStatus.active && (
                <span className={styles.tabDot} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>

        <div className={styles.actions}>
          <span className={`${styles.engine} ${styles[status]}`}>{engineLabel}</span>
          <button type="button" className={styles.import} onClick={requestImport}>
            Importar PGN
          </button>
          {loading ? null : user ? (
            <div className={styles.account}>
              <span className={styles.email} title={user.email}>
                {user.email}
              </span>
              <button type="button" className={styles.ghost} onClick={() => void handleLogout()}>
                Salir
              </button>
            </div>
          ) : (
            <button type="button" className={styles.ghost} onClick={() => navigate("/login")}>
              Entrar
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className={styles.engineError}>
          <span>{error}</span>
          <button type="button" onClick={retry}>
            Reintentar motor
          </button>
        </div>
      )}

      {tab !== "play" && playStatus.started && playStatus.active && (
        <div className={styles.gameBanner}>
          <span>
            <strong>Partida en curso.</strong> El reloj está pausado.
          </span>
          <button type="button" onClick={() => go("play")}>
            Volver a jugar →
          </button>
        </div>
      )}

      <main className={styles.content}>
        <div className={tab === "analyze" ? styles.viewActive : styles.viewHidden}>
          <AnalyzeView
            analyzer={analyzer}
            engineStatus={status}
            importSignal={importSignal}
            openGame={openGame}
            active={tab === "analyze"}
          />
        </div>
        <div className={tab === "play" ? styles.viewActive : styles.viewHidden}>
          <PlayView
            analyzer={analyzer}
            engineStatus={status}
            active={tab === "play"}
            onAnalyzeGame={requestAnalysis}
            onGameStatusChange={handlePlayStatus}
          />
        </div>
        {tab === "progress" && <ProgressPage embedded />}
        {tab === "settings" && <SettingsPage embedded />}
      </main>

      <footer className={styles.footer}>
        <span>Stockfish 19 · lite single-threaded · GPL-3.0</span>
        <span>Partidas en IndexedDB y Postgres · la API key nunca se persiste</span>
      </footer>
    </div>
  );
}
