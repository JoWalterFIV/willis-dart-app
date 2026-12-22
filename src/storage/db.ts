// IndexedDB-Wrapper (gekapselt), basiert auf idb
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AILevel, GameRecord, Player } from '../core/dart';
import { migrateKVV1, migratePlayerV1 } from './migrate';

export interface AppSettings {
  /** Signaltöne bei Ereignissen (Bust, Checkout …). */
  sound: boolean;
  /** Kurzer Klick-Ton bei jedem Tipp. */
  clickTone: boolean;
  /** „Plopp" bei jedem KI-Pfeil auf der animierten Scheibe. */
  plopSound: boolean;
  vibration: boolean;
  vibrationStrength: 'weak' | 'normal' | 'strong';
  /** iOS: Haptik-Tick beim Berühren (schneller) oder beim Loslassen (zuverlässiger). */
  iosHapticOn: 'down' | 'up';
  /** KI-Würfe: aus (sofort), schnell, realistisch (animierte Scheibe, ca. 3 s pro Pfeil). */
  aiAnim: 'off' | 'fast' | 'realistic';
  /** Flugtempo der animierten KI-Pfeile: Zeitlupe (0,42 s) oder echt (~0,15 s). */
  flightTempo: 'slowmo' | 'real';
  /** Start-Animation beim Öffnen der App (T20, T20, Bouncer). */
  splash: boolean;
  theme: 'system' | 'dark' | 'light';
  offlineReady: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  sound: false,
  clickTone: false,
  plopSound: true,
  vibration: true,
  vibrationStrength: 'normal',
  iosHapticOn: 'down',
  aiAnim: 'realistic',
  flightTempo: 'slowmo',
  splash: true,
  theme: 'system',
  offlineReady: false,
};

interface DartDB extends DBSchema {
  players: { key: string; value: Player };
  games: { key: string; value: GameRecord; indexes: { startedAt: number } };
  kv: { key: string; value: unknown };
}

export const DB_NAME = 'willis-dart-app';
/** Schema-Version: 1 = Erstversion, 2 = KI-Stufen 1–10. */
export const DB_VERSION = 2;
let dbp: Promise<IDBPDatabase<DartDB>> | null = null;

function db(): Promise<IDBPDatabase<DartDB>> {
  if (!dbp) {
    dbp = openDB<DartDB>(DB_NAME, DB_VERSION, {
      async upgrade(d, oldVersion, _newVersion, tx) {
        if (oldVersion < 1) {
          d.createObjectStore('players', { keyPath: 'id' });
          const g = d.createObjectStore('games', { keyPath: 'id' });
          g.createIndex('startedAt', 'startedAt');
          d.createObjectStore('kv');
        }
        if (oldVersion >= 1 && oldVersion < 2) {
          // Migration KI-Stufen: alte Skala 1–5 → neue Skala (1→4, 2→6, 3→7, 4→8, 5→9)
          const ps = tx.objectStore('players');
          for (const p of await ps.getAll()) {
            const m = migratePlayerV1(p);
            if (m !== p) await ps.put(m);
          }
          const kv = tx.objectStore('kv');
          for (const k of await kv.getAllKeys()) {
            const v = await kv.get(k);
            const m = migrateKVV1(String(k), v);
            if (m !== v) await kv.put(m, k);
          }
        }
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

let lastCreated = 0;
/** Streng steigender Zeitstempel (Reihenfolge bleibt auch bei Anlage in derselben Millisekunde eindeutig). */
function createdStamp(): number {
  lastCreated = Math.max(Date.now(), lastCreated + 1);
  return lastCreated;
}

export async function createPlayer(name: string, color: string): Promise<Player> {
  const p: Player = { id: uid(), name: name.trim(), color, isAI: false, createdAt: createdStamp() };
  await savePlayer(p);
  return p;
}

/** Löscht einen Spieler. Spiele bleiben erhalten (Spieler-ID wird nicht mehr aufgelöst → anonym). */
export async function deletePlayer(id: string): Promise<void> {
  await (await db()).delete('players', id);
}

/**
 * Feste KI-Spieler je Stufe (werden bei Bedarf angelegt).
 * Migrierte KI-Spieler der alten Skala (IDs ai-1 … ai-5) werden über ihre neue Stufe wiederverwendet;
 * neue bekommen die ID ai-L<Stufe>, damit es keine Verwechslung mit den alten IDs gibt.
 */
export async function getAIPlayer(level: AILevel): Promise<Player> {
  const all = await (await db()).getAll('players');
  const existing = all.filter((p) => p.isAI && p.aiLevel === level).sort((a, b) => a.createdAt - b.createdAt)[0];
  if (existing) return existing;
  const id = `ai-L${level}`;
  const p: Player = { id, name: `KI Stufe ${level}`, color: '#a371f7', isAI: true, aiLevel: level, createdAt: createdStamp() };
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

/**
 * Es gibt höchstens ein offenes Spiel: löscht alle nicht beendeten Spiele außer keepId
 * (ohne keepId bleibt das neueste). Nicht beendete Spiele zählen in keiner Statistik.
 * Liefert die Anzahl gelöschter Spiele.
 */
export async function pruneOpenGames(keepId?: string): Promise<number> {
  const open = (await listGames()).filter((g) => !g.finishedAt).sort((a, b) => b.startedAt - a.startedAt);
  const keep = keepId ?? open[0]?.id;
  const drop = open.filter((g) => g.id !== keep);
  const d = await db();
  for (const g of drop) await d.delete('games', g.id);
  return drop.length;
}

// ---------- Einstellungen ----------
export async function getSettings(): Promise<AppSettings> {
  const s = (await (await db()).get('kv', 'settings')) as (Partial<AppSettings> & Record<string, unknown>) | undefined;
  return normalizeSettings(s);
}

/** Übernimmt alte Einstellungen: aiAnimation (an/aus) → aiAnim; inputMode/magnifier (Scheiben-Eingabe) entfallen. */
export function normalizeSettings(s: (Partial<AppSettings> & Record<string, unknown>) | undefined): AppSettings {
  const { inputMode: _i, magnifier: _m, aiAnimation, ...rest } = s ?? {};
  const out: AppSettings = { ...DEFAULT_SETTINGS, ...(rest as Partial<AppSettings>) };
  if (!rest.aiAnim && aiAnimation === false) out.aiAnim = 'off';
  return out;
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
