// Cricket-Spiellogik als reiner Reducer über Eingabe-Ereignisse (Standard, Cut-Throat, Ohne Punkte)
import { type Dart, MISS, type Turn } from './dart';

export type CricketVariant = 'standard' | 'cutthroat' | 'noscore';

export interface CricketSettings {
  variant: CricketVariant;
  /** First to N Legs. */
  legs: number;
  /** Index des Anwerfers im ersten Leg (Anwurf wechselt pro Leg). */
  startingPlayer: number;
}

export const DEFAULT_CRICKET: CricketSettings = { variant: 'standard', legs: 1, startingPlayer: 0 };

/** Cricket-Felder von oben nach unten; 25 = Bull. */
export const CRICKET_FIELDS = [20, 19, 18, 17, 16, 15, 25] as const;
export type CricketField = (typeof CRICKET_FIELDS)[number];
export const BULL_FIELD = 25;

export type CricketEvent =
  | { type: 'dart'; dart: Dart; /** „Andere Zahl" (1–14): zählt wie Miss, wird aber als Wurf vermerkt. */ other?: boolean }
  /** Aufnahme beenden: restliche Pfeile der Aufnahme sind Fehlwürfe. */
  | { type: 'endVisit' };

export interface CricketTurnMeta {
  leg: number;
  /** Zählende Marks der Aufnahme (Schließen + punktende Marks; tote Felder zählen nicht). */
  marks: number;
  /** Getroffene Marks auf Cricket-Feldern (roh, auch auf toten Feldern). */
  rawMarks: number;
  points: number;
  dartsThrown: number;
  /** In dieser Aufnahme geschlossene Felder. */
  closed: number[];
  /** Treffer je Feld (roh) in dieser Aufnahme. */
  fieldHits: Record<string, number>;
  triples: number;
  /** Verschiedene Triple-Felder (15–20) in der Aufnahme. */
  tripleFields: number[];
  other: number;
  legWon: boolean;
  partial?: boolean;
}

export interface CricketTurn extends Turn {
  meta: CricketTurnMeta & Record<string, unknown>;
}

export interface CricketPlayerState {
  id: string;
  marks: Record<number, number>; // 0–3 je Feld
  points: number;
  legsWon: number;
}

export interface CricketState {
  settings: CricketSettings;
  players: CricketPlayerState[];
  current: number;
  visitDarts: Dart[];
  visitMeta: CricketTurnMeta;
  legIndex: number;
  legStarter: number;
  finished: boolean;
  winnerId?: string;
  legWinners: string[];
  turns: CricketTurn[];
  /** Letzter Pfeil hat ein Feld geschlossen (für Haptik). */
  lastClosed: boolean;
  /** Letzter Pfeil hat ein Leg entschieden. */
  lastLegWon: boolean;
}

const emptyMarks = (): Record<number, number> => Object.fromEntries(CRICKET_FIELDS.map((f) => [f, 0]));

function emptyVisit(leg: number): CricketTurnMeta {
  return { leg, marks: 0, rawMarks: 0, points: 0, dartsThrown: 0, closed: [], fieldHits: {}, triples: 0, tripleFields: [], other: 0, legWon: false };
}

export function initCricket(settings: CricketSettings, playerIds: string[]): CricketState {
  if (playerIds.length < 1 || playerIds.length > 4) throw new Error('1–4 Spieler');
  const n = playerIds.length;
  const starter = (((settings.startingPlayer ?? 0) % n) + n) % n;
  return {
    settings: { ...DEFAULT_CRICKET, ...settings },
    players: playerIds.map((id) => ({ id, marks: emptyMarks(), points: 0, legsWon: 0 })),
    current: starter,
    visitDarts: [],
    visitMeta: emptyVisit(0),
    legIndex: 0,
    legStarter: starter,
    finished: false,
    legWinners: [],
    turns: [],
    lastClosed: false,
    lastLegWon: false,
  };
}

/** Feld und Marks eines Pfeils (0 Marks bei Nicht-Cricket-Zahlen). */
export function cricketHit(d: Dart): { field: number | null; marks: number } {
  switch (d.ring) {
    case 'S': case 'D': case 'T': {
      const n = d.number ?? 0;
      if (n < 15 || n > 20) return { field: null, marks: 0 };
      return { field: n, marks: d.ring === 'S' ? 1 : d.ring === 'D' ? 2 : 3 };
    }
    case 'SB': return { field: BULL_FIELD, marks: 1 };
    case 'DB': return { field: BULL_FIELD, marks: 2 };
    default: return { field: null, marks: 0 };
  }
}

export function fieldValue(f: number): number {
  return f === BULL_FIELD ? 25 : f;
}

/** Feld ist „tot", wenn alle Spieler es geschlossen haben. */
export function isDead(s: CricketState, f: number): boolean {
  return s.players.every((p) => p.marks[f] >= 3);
}

export function allClosed(p: CricketPlayerState): boolean {
  return CRICKET_FIELDS.every((f) => p.marks[f] >= 3);
}

function hasWon(s: CricketState, idx: number): boolean {
  const p = s.players[idx];
  if (!allClosed(p)) return false;
  const others = s.players.filter((_, i) => i !== idx);
  switch (s.settings.variant) {
    case 'noscore': return true;
    case 'cutthroat': return others.every((q) => p.points <= q.points);
    default: return others.every((q) => p.points >= q.points);
  }
}

function pushTurn(s: CricketState, partial = false) {
  const p = s.players[s.current];
  s.turns.push({ playerId: p.id, darts: [...s.visitDarts], meta: { ...s.visitMeta, dartsThrown: s.visitDarts.length, ...(partial ? { partial: true } : {}) } });
}

function beginVisit(s: CricketState) {
  s.visitDarts = [];
  s.visitMeta = emptyVisit(s.legIndex);
}

function nextPlayer(s: CricketState) {
  s.current = (s.current + 1) % s.players.length;
  beginVisit(s);
}

function legWon(s: CricketState) {
  const p = s.players[s.current];
  p.legsWon++;
  s.legWinners.push(p.id);
  s.lastLegWon = true;
  s.visitMeta.legWon = true;
  pushTurn(s);
  if (p.legsWon >= s.settings.legs) {
    s.finished = true;
    s.winnerId = p.id;
    return;
  }
  // Neues Leg: alles zurücksetzen, Anwurf wechselt
  s.legIndex++;
  for (const q of s.players) {
    q.marks = emptyMarks();
    q.points = 0;
  }
  const n = s.players.length;
  s.legStarter = (((s.settings.startingPlayer + s.legIndex) % n) + n) % n;
  s.current = s.legStarter;
  beginVisit(s);
}

export function applyCricket(s: CricketState, ev: CricketEvent): void {
  if (s.finished) throw new Error('Spiel ist beendet');
  s.lastClosed = false;
  s.lastLegWon = false;

  if (ev.type === 'endVisit') {
    if (s.visitDarts.length === 0) throw new Error('Aufnahme hat noch keinen Pfeil');
    while (s.visitDarts.length < 3) s.visitDarts.push(MISS);
    pushTurn(s);
    nextPlayer(s);
    return;
  }

  const p = s.players[s.current];
  const d = ev.dart;
  s.visitDarts.push(d);
  const vm = s.visitMeta;
  if (ev.other) vm.other++;
  const { field, marks } = cricketHit(d);
  if (field !== null && marks > 0) {
    vm.rawMarks += marks;
    vm.fieldHits[field] = (vm.fieldHits[field] ?? 0) + 1;
    if (d.ring === 'T') {
      vm.triples++;
      if (!vm.tripleFields.includes(field)) vm.tripleFields.push(field);
    }
    if (!isDead(s, field)) {
      const need = 3 - p.marks[field];
      const closing = Math.min(marks, need);
      const extra = marks - closing;
      p.marks[field] += closing;
      vm.marks += closing;
      if (closing > 0 && p.marks[field] >= 3) {
        vm.closed.push(field);
        s.lastClosed = true;
      }
      if (extra > 0 && s.settings.variant !== 'noscore') {
        const open = s.players.filter((q) => q !== p && q.marks[field] < 3);
        if (open.length > 0) {
          const pts = extra * fieldValue(field);
          vm.marks += extra;
          if (s.settings.variant === 'cutthroat') for (const q of open) q.points += pts;
          else {
            p.points += pts;
            vm.points += pts;
          }
        }
      }
    }
  }
  if (hasWon(s, s.current)) {
    legWon(s);
    return;
  }
  if (s.visitDarts.length === 3) {
    pushTurn(s);
    nextPlayer(s);
  }
}

export function replayCricket(settings: CricketSettings, playerIds: string[], events: CricketEvent[]): CricketState {
  const s = initCricket(settings, playerIds);
  for (const ev of events) applyCricket(s, ev);
  return s;
}

/** Turns inkl. laufender (unvollständiger) Aufnahme. */
export function cricketAllTurns(s: CricketState): CricketTurn[] {
  if (s.visitDarts.length === 0 || s.finished) return s.turns;
  const p = s.players[s.current];
  return [...s.turns, { playerId: p.id, darts: [...s.visitDarts], meta: { ...s.visitMeta, dartsThrown: s.visitDarts.length, partial: true } }];
}

/** Marks pro Runde (3 Pfeile) eines Spielers im Spiel. */
export function cricketMPR(s: CricketState, playerId: string): number {
  let marks = 0, darts = 0;
  for (const t of cricketAllTurns(s)) {
    if (t.playerId !== playerId) continue;
    marks += t.meta.marks;
    darts += t.meta.dartsThrown;
  }
  return darts ? (marks / darts) * 3 : 0;
}

export function cricketResult(s: CricketState) {
  return {
    legs: Object.fromEntries(s.players.map((p) => [p.id, p.legsWon])),
    points: Object.fromEntries(s.players.map((p) => [p.id, p.points])),
  };
}

/** Darstellung der Marks: '' / X Ⓧ */
export function markSymbol(n: number): string {
  return ['', '/', 'X', 'Ⓧ'][Math.min(3, Math.max(0, n))];
}
