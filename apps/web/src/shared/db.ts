import Dexie, { type Table } from "dexie";
import type { GameReport, PgnResult } from "@hearty22/chess-core";

export interface SavedGame {
  id: string;
  createdAt: string;
  finishedAt: string;
  result: PgnResult;
  pgn: string;
  levelId: string;
  timeControlId: string;
  playerColor: "white" | "black";
  moveCount: number;
  /** Usuario dueño en el servidor; `undefined` es una partida anónima local. */
  ownerId?: string;
  /** Marca de sincronización exitosa con el servidor. */
  syncedAt?: string;
}

export interface CachedEval {
  key: string;
  fen: string;
  engine: string;
  depth: number;
  cp?: number;
  mate?: number;
  bestUci?: string;
  bestLineSan: string[];
  createdAt: string;
}

export interface SavedReport {
  gameId: string;
  report: GameReport;
  createdAt: string;
}

export interface GameRepository {
  save(game: SavedGame): Promise<void>;
  /** `ownerId` es el id del usuario o "local" para las anónimas. */
  list(ownerId: string, limit?: number): Promise<SavedGame[]>;
  listUnsynced(ownerId: string): Promise<SavedGame[]>;
  markSynced(id: string, at: string): Promise<void>;
  get(id: string): Promise<SavedGame | null>;
}

export const LOCAL_OWNER = "local";

export interface EvalCache {
  get(key: string): Promise<CachedEval | null>;
  set(entry: CachedEval): Promise<void>;
}

export interface ReportRepository {
  save(entry: SavedReport): Promise<void>;
  get(gameId: string): Promise<SavedReport | null>;
  list(): Promise<SavedReport[]>;
  clear(): Promise<void>;
}

export interface SecretRepository {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export function evalKey(engine: string, depth: number, fen: string): string {
  return `${engine}:${depth}:${fen}`;
}

class ChessCoachDatabase extends Dexie {
  games!: Table<SavedGame, string>;
  evals!: Table<CachedEval, string>;
  reports!: Table<SavedReport, string>;
  secrets!: Table<{ key: string; value: string }, string>;

  constructor() {
    super("chess-coach");
    this.version(1).stores({
      games: "id, finishedAt, result",
    });
    this.version(2).stores({
      games: "id, finishedAt, result",
      evals: "key, fen",
      reports: "gameId, createdAt",
      secrets: "key",
    });
    this.version(3).stores({
      games: "id, finishedAt, result, ownerId, syncedAt",
    });
    this.version(4)
      .stores({
        secrets: "key",
      })
      .upgrade(async (transaction) => {
        // Las API keys ya no se persisten: se borran las que quedaron guardadas.
        await transaction.table("secrets").delete("coach.key");
      });
  }
}

export const db = new ChessCoachDatabase();

export class DexieGameRepository implements GameRepository {
  constructor(private readonly database: ChessCoachDatabase = db) {}

  async save(game: SavedGame): Promise<void> {
    await this.database.games.put(game);
  }

  async list(ownerId: string, limit = 10): Promise<SavedGame[]> {
    return this.database.games
      .orderBy("finishedAt")
      .reverse()
      .filter((game) => (game.ownerId ?? LOCAL_OWNER) === ownerId)
      .limit(limit)
      .toArray();
  }

  async listUnsynced(ownerId: string): Promise<SavedGame[]> {
    return this.database.games
      .filter((game) => (game.ownerId ?? LOCAL_OWNER) === ownerId && !game.syncedAt)
      .toArray();
  }

  async markSynced(id: string, at: string): Promise<void> {
    await this.database.games.update(id, { syncedAt: at });
  }

  async get(id: string): Promise<SavedGame | null> {
    return (await this.database.games.get(id)) ?? null;
  }
}

export class MemoryGameRepository implements GameRepository {
  private readonly games = new Map<string, SavedGame>();

  async save(game: SavedGame): Promise<void> {
    this.games.set(game.id, game);
  }

  async list(ownerId: string, limit = 10): Promise<SavedGame[]> {
    return [...this.games.values()]
      .filter((game) => (game.ownerId ?? LOCAL_OWNER) === ownerId)
      .sort((left, right) => right.finishedAt.localeCompare(left.finishedAt))
      .slice(0, limit);
  }

  async listUnsynced(ownerId: string): Promise<SavedGame[]> {
    return [...this.games.values()].filter(
      (game) => (game.ownerId ?? LOCAL_OWNER) === ownerId && !game.syncedAt,
    );
  }

  async markSynced(id: string, at: string): Promise<void> {
    const game = this.games.get(id);
    if (game) {
      this.games.set(id, { ...game, syncedAt: at });
    }
  }

  async get(id: string): Promise<SavedGame | null> {
    return this.games.get(id) ?? null;
  }
}

export class DexieEvalCache implements EvalCache {
  constructor(private readonly database: ChessCoachDatabase = db) {}

  async get(key: string): Promise<CachedEval | null> {
    return (await this.database.evals.get(key)) ?? null;
  }

  async set(entry: CachedEval): Promise<void> {
    await this.database.evals.put(entry);
  }
}

export class MemoryEvalCache implements EvalCache {
  private readonly entries = new Map<string, CachedEval>();

  async get(key: string): Promise<CachedEval | null> {
    return this.entries.get(key) ?? null;
  }

  async set(entry: CachedEval): Promise<void> {
    this.entries.set(entry.key, entry);
  }
}

export class DexieReportRepository implements ReportRepository {
  constructor(private readonly database: ChessCoachDatabase = db) {}

  async save(entry: SavedReport): Promise<void> {
    await this.database.reports.put(entry);
  }

  async get(gameId: string): Promise<SavedReport | null> {
    return (await this.database.reports.get(gameId)) ?? null;
  }

  async list(): Promise<SavedReport[]> {
    return this.database.reports.orderBy("createdAt").reverse().toArray();
  }

  async clear(): Promise<void> {
    await this.database.reports.clear();
  }
}

export class MemoryReportRepository implements ReportRepository {
  private readonly entries = new Map<string, SavedReport>();

  async save(entry: SavedReport): Promise<void> {
    this.entries.set(entry.gameId, entry);
  }

  async get(gameId: string): Promise<SavedReport | null> {
    return this.entries.get(gameId) ?? null;
  }

  async list(): Promise<SavedReport[]> {
    return [...this.entries.values()].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    );
  }

  async clear(): Promise<void> {
    this.entries.clear();
  }
}

export class DexieSecretRepository implements SecretRepository {
  constructor(private readonly database: ChessCoachDatabase = db) {}

  async get(key: string): Promise<string | null> {
    return (await this.database.secrets.get(key))?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.database.secrets.put({ key, value });
  }

  async remove(key: string): Promise<void> {
    await this.database.secrets.delete(key);
  }
}

export const gameRepository: GameRepository = new DexieGameRepository();
export const evalCache: EvalCache = new DexieEvalCache();
export const reportRepository: ReportRepository = new DexieReportRepository();
export const secretRepository: SecretRepository = new DexieSecretRepository();
