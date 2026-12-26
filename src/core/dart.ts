// Grundtypen für Pfeile, Spieler und Spiele (reine Logik, kein DOM)

export type Ring = 'S' | 'D' | 'T' | 'SB' | 'DB' | 'MISS'; // SB = Single Bull (25), DB = Bull (50)

export interface Dart {
  ring: Ring;
  number: number | null; // 1–20, null bei Bull/Miss
}

export type AILevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export const AI_LEVELS: AILevel[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export interface Player {
  id: string;
  name: string;
  color: string;
  isAI: boolean;
  aiLevel?: AILevel;
  createdAt: number;
}

export type GameMode = 'x01' | 'doubleRound' | 'bobs27' | 'cricket';

export interface Turn {
  playerId: string;
  darts: Dart[];
  meta?: Record<string, unknown>;
}

export interface GameRecord {
  id: string;
  mode: GameMode;
  settings: object;
  playerIds: string[];
  /** Quelle der Wahrheit: Eingabe-Ereignisse in Reihenfolge (Undo = letztes entfernen). */
  events: unknown[];
  /** Abgeleitet aus events: pfeilgenaue Aufnahmen. */
  turns: Turn[];
  startedAt: number;
  finishedAt?: number;
  winnerId?: string;
  result: object;
  /** Ergebnis-Profil; fehlend oder unbekannt = „Just for fun“ (storage/profiles.ts). */
  profileId?: string;
}

export const MISS: Dart = { ring: 'MISS', number: null };

export function S(n: number): Dart { return { ring: 'S', number: n }; }
export function D(n: number): Dart { return { ring: 'D', number: n }; }
export function T(n: number): Dart { return { ring: 'T', number: n }; }
export const SB: Dart = { ring: 'SB', number: null };
export const DB: Dart = { ring: 'DB', number: null };

export function dartValue(d: Dart): number {
  switch (d.ring) {
    case 'S': return d.number ?? 0;
    case 'D': return 2 * (d.number ?? 0);
    case 'T': return 3 * (d.number ?? 0);
    case 'SB': return 25;
    case 'DB': return 50;
    default: return 0;
  }
}

/** Doppel inkl. Bull (DB). */
export function isDouble(d: Dart): boolean {
  return d.ring === 'D' || d.ring === 'DB';
}

export function isTriple(d: Dart): boolean {
  return d.ring === 'T';
}

export function dartLabel(d: Dart): string {
  switch (d.ring) {
    case 'S': return String(d.number);
    case 'D': return `D${d.number}`;
    case 'T': return `T${d.number}`;
    case 'SB': return '25';
    case 'DB': return 'Bull';
    default: return 'Miss';
  }
}

export function sameDart(a: Dart, b: Dart): boolean {
  return a.ring === b.ring && a.number === b.number;
}

/** Ziel-Double: 1–20 oder 25 für Bull. */
export type DoubleTarget = number;
export const BULL_TARGET = 25;

export function doubleTargetLabel(t: DoubleTarget): string {
  return t === BULL_TARGET ? 'Bull' : `D${t}`;
}

export function doubleTargetValue(t: DoubleTarget): number {
  return t === BULL_TARGET ? 50 : 2 * t;
}

export function doubleTargetDart(t: DoubleTarget): Dart {
  return t === BULL_TARGET ? DB : D(t);
}

/** Trifft der Pfeil das Ziel-Double? sbCounts: Single-Bull zählt bei Bull-Ziel. */
export function hitsDoubleTarget(d: Dart, t: DoubleTarget, sbCounts = false): boolean {
  if (t === BULL_TARGET) return d.ring === 'DB' || (sbCounts && d.ring === 'SB');
  return d.ring === 'D' && d.number === t;
}
