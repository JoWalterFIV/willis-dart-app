// IndexedDB-Wrapper (gekapselt), basiert auf idb
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AILevel, GameRecord, Player } from '../core/dart';

export interface AppSettings {
  inputMode: 'keypad' | 'board';
  sound: boolean;
  vibration: boolean;
  aiAnimation: boolean;
  theme: 'system' | 'dark' | 'light';
  magnifier: boolean;
  offlineReady: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  inputMode: 'keypad',
  sound: false,
  vibration: true,
  aiAnimation: true,
  theme: 'system',
  magnifier: true,
  offlineReady: false,
};

interface DartDB extends DBSchema {
  players: { key: string; value: Player };
  games: { key: string; value: GameRecord; indexes: { startedAt: number } };
  kv: { key: string; value: unknown };
}

const DB_NAME = 'willis-dart-app';
let dbp: Promise<IDBPDatabase<DartDB>> | null = null;

function db(): Promise<IDBPDatabase<DartDB>> {
  if (!dbp) {
    dbp = openDB<DartDB>(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('players', { keyPath: 'id' });
        const g = d.createObjectStore('games', { keyPath: 'id' });
        g.createIndex('startedAt', 'startedAt');
        d.createObjectStore('kv');
      },
    });
  }
  return dbp;
}

/** Nur für Tests: Verbindung schließen/zurücksetzen. */
export async function _resetConnection() {
  if (dbp) (await dbp).close();
  dbp = null;
}

export function uid(): string {
  return (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------- Spieler ----------
export async function listPlayers(includeAI = false): Promise<Player[]> {
  const all = await (await db()).getAll('players');
  return all.filter((p) => includeAI || !p.isAI).sort((a, b) => a.createdAt - b.createdAt);
}

export async function getPlayer(id: string): Promise<Player | undefined> {
  return (await db()).get('players', id);
}

export async function savePlayer(p: Player): Promise<void> {
  await (await db()).put('players', p);
}

export async function createPlayer(name: string, color: string): Promise<Player> {
  const p: Player = { id: uid(), name: name.trim(), color, isAI: false, createdAt: Date.now() };
  await savePlayer(p);
  return p;
}

/** Löscht einen Spieler. Spiele bleiben erhalten (Spieler-ID wird nicht mehr aufgelöst → anonym). */
export async function deletePlayer(id: string): Promise<void> {
  await (await db()).delete('players', id);
}

/** Feste KI-Spieler je Stärke (werden bei Bedarf angelegt). */
export async function getAIPlayer(level: AILevel): Promise<Player> {
  const id = `ai-${level}`;
  const existing = await getPlayer(id);
  if (existing) return existing;
  const p: Player = { id, name: `KI Stufe ${level}`, color: '#a371f7', isAI: true, aiLevel: level, createdAt: Date.now() };
  await savePlayer(p);
  return p;
}

// ---------- Spiele ----------
export async function saveGame(g: GameRecord): Promise<void> {
  await (await db()).put('games', g);
}

export async function getGame(id: string): Promise<GameRecord | undefined> {
  return (await db()).get('games', id);
}

export async function listGames(): Promise<GameRecord[]> {
  const all = await (await db()).getAllFromIndex('games', 'startedAt');
  return all;
}

export async function deleteGame(id: string): Promise<void> {
  await (await db()).delete('games', id);
}

/** Zuletzt begonnenes, nicht beendetes Spiel. */
export async function getOpenGame(): Promise<GameRecord | undefined> {
  const all = await listGames();
  return all.filter((g) => !g.finishedAt).sort((a, b) => b.startedAt - a.startedAt)[0];
}

// ---------- Einstellungen ----------
export async function getSettings(): Promise<AppSettings> {
  const s = (await (await db()).get('kv', 'settings')) as Partial<AppSettings> | undefined;
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export async function saveSettings(s: AppSettings): Promise<void> {
  await (await db()).put('kv', s, 'settings');
}

export async function getKV<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}

export async function setKV(key: string, value: unknown): Promise<void> {
  await (await db()).put('kv', value, key);
}

// ---------- Gesamt (für Backup) ----------
export interface DumpData {
  players: Player[];
  games: GameRecord[];
  kv: [string, unknown][];
}

export async function dumpAll(): Promise<DumpData> {
  const d = await db();
  const tx = d.transaction(['players', 'games', 'kv']);
  const players = await tx.objectStore('players').getAll();
  const games = await tx.objectStore('games').getAll();
  const kvStore = tx.objectStore('kv');
  const keys = await kvStore.getAllKeys();
  const kv: [string, unknown][] = [];
  for (const k of keys) kv.push([k, await kvStore.get(k)]);
  await tx.done;
  return { players, games, kv };
}

export async function clearAll(): Promise<void> {
  const d = await db();
  const tx = d.transaction(['players', 'games', 'kv'], 'readwrite');
  await Promise.all([tx.objectStore('players').clear(), tx.objectStore('games').clear(), tx.objectStore('kv').clear()]);
  await tx.done;
}

export async function restoreAll(data: DumpData): Promise<void> {
  const d = await db();
  const tx = d.transaction(['players', 'games', 'kv'], 'readwrite');
  await Promise.all([tx.objectStore('players').clear(), tx.objectStore('games').clear(), tx.objectStore('kv').clear()]);
  for (const p of data.players) await tx.objectStore('players').put(p);
  for (const g of data.games) await tx.objectStore('games').put(g);
  for (const [k, v] of data.kv) await tx.objectStore('kv').put(v, k);
  await tx.done;
}
