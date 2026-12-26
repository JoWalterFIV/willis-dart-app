// X01-Spiellogik als reiner Reducer über Eingabe-Ereignisse
import { type Dart, dartValue, isDouble, type Turn } from './dart';
import { type OutMode, isValidFinisher, isOneDartFinish, canCheckout, isValidVisitScore, checkoutRoute } from './checkout';

export interface X01Settings {
  startScore: number;
  doubleIn: boolean;
  outMode: OutMode;
  legsToWin: number; // First to N Legs (pro Set, wenn Sets aktiv)
  setsToWin: number; // 0 = ohne Sets
  startingPlayer: number; // Index des Anwerfers im ersten Leg
}

export const DEFAULT_X01: X01Settings = {
  startScore: 501,
  doubleIn: false,
  outMode: 'double',
  legsToWin: 1,
  setsToWin: 0,
  startingPlayer: 0,
};

export type X01Event =
  | { type: 'dart'; dart: Dart }
  /** Aufnahme-Eingabe: Summe; bei Checkout darts = Pfeil des Checkouts, lastDouble = letzter Pfeil gültiger Abschluss. */
  | { type: 'visit'; score: number; darts?: number; lastDouble?: boolean; doubleAttempts?: number };

export interface X01TurnMeta {
  leg: number; // fortlaufender Leg-Index im Match
  set: number;
  startRem: number;
  scored: number;
  bust: boolean;
  checkout: boolean;
  dartsThrown: number;
  doubleAttempts: number;
  visitInput?: boolean;
}

/** Pfeile für Average und Leg-Länge: Eine überworfene Aufnahme zählt immer als volle Aufnahme (3 Pfeile). */
export function countedDarts(m: Pick<X01TurnMeta, 'bust' | 'dartsThrown'>): number {
  return m.bust ? 3 : m.dartsThrown;
}

export interface X01Turn extends Turn {
  meta: X01TurnMeta & Record<string, unknown>;
}

export interface X01PlayerState {
  id: string;
  remaining: number;
  isIn: boolean;
  legsWon: number;
  setsWon: number;
  totalLegsWon: number;
}

export interface X01State {
  settings: X01Settings;
  players: X01PlayerState[];
  current: number;
  visitDarts: Dart[];
  visitDoubleAttempts: number;
  visitStartRemaining: number;
  visitStartIn: boolean;
  legIndex: number;
  setIndex: number;
  legStarter: number;
  finished: boolean;
  winnerId?: string;
  turns: X01Turn[];
  /** Letztes Ereignis war ein Bust (für UI-Hinweis). */
  lastBust: boolean;
  lastCheckout: boolean;
}

export function initX01(settings: X01Settings, playerIds: string[]): X01State {
  if (playerIds.length < 1 || playerIds.length > 4) throw new Error('1–4 Spieler');
  const starter = ((settings.startingPlayer % playerIds.length) + playerIds.length) % playerIds.length;
  return {
    settings,
    players: playerIds.map((id) => ({
      id,
      remaining: settings.startScore,
      isIn: !settings.doubleIn,
      legsWon: 0,
      setsWon: 0,
      totalLegsWon: 0,
    })),
    current: starter,
    visitDarts: [],
    visitDoubleAttempts: 0,
    visitStartRemaining: settings.startScore,
    visitStartIn: !settings.doubleIn,
    legIndex: 0,
    setIndex: 0,
    legStarter: starter,
    finished: false,
    turns: [],
    lastBust: false,
    lastCheckout: false,
  };
}

function beginVisit(s: X01State) {
  const p = s.players[s.current];
  s.visitDarts = [];
  s.visitDoubleAttempts = 0;
  s.visitStartRemaining = p.remaining;
  s.visitStartIn = p.isIn;
}

function pushTurn(s: X01State, darts: Dart[], meta: Partial<X01TurnMeta>) {
  const p = s.players[s.current];
  s.turns.push({
    playerId: p.id,
    darts,
    meta: {
      leg: s.legIndex,
      set: s.setIndex,
      startRem: s.visitStartRemaining,
      scored: 0,
      bust: false,
      checkout: false,
      dartsThrown: darts.length,
      doubleAttempts: s.visitDoubleAttempts,
      ...meta,
    },
  });
}

function nextPlayer(s: X01State) {
  s.current = (s.current + 1) % s.players.length;
  beginVisit(s);
}

function legWon(s: X01State) {
  const p = s.players[s.current];
  p.legsWon++;
  p.totalLegsWon++;
  const st = s.settings;
  if (st.setsToWin > 0) {
    if (p.legsWon >= st.legsToWin) {
      p.setsWon++;
      for (const q of s.players) q.legsWon = 0;
      if (p.setsWon >= st.setsToWin) {
        s.finished = true;
        s.winnerId = p.id;
        return;
      }
      s.setIndex++;
    }
  } else if (p.legsWon >= st.legsToWin) {
    s.finished = true;
    s.winnerId = p.id;
    return;
  }
  // Neues Leg: Anwurf wechselt
  s.legIndex++;
  for (const q of s.players) {
    q.remaining = st.startScore;
    q.isIn = !st.doubleIn;
  }
  const n = s.players.length;
  s.legStarter = (((st.startingPlayer + s.legIndex) % n) + n) % n;
  s.current = s.legStarter;
  beginVisit(s);
}

export function applyX01(s: X01State, ev: X01Event): void {
  if (s.finished) throw new Error('Spiel ist beendet');
  s.lastBust = false;
  s.lastCheckout = false;
  const st = s.settings;
  const p = s.players[s.current];

  if (ev.type === 'visit') {
    if (s.visitDarts.length > 0) throw new Error('Aufnahme-Eingabe nur zu Beginn einer Aufnahme');
    const score = ev.score;
    if (!isValidVisitScore(score)) throw new Error(`Ungültige Aufnahme ${score}`);
    const rem = p.remaining;
    const newRem = rem - score;
    const attempts = ev.doubleAttempts ?? 0;
    const bust =
      newRem < 0 ||
      (newRem === 1 && st.outMode !== 'single') ||
      (newRem === 0 && st.outMode !== 'single' && ev.lastDouble === false);
    if (bust) {
      pushTurn(s, [], { scored: 0, bust: true, dartsThrown: 3, doubleAttempts: attempts, visitInput: true });
      s.lastBust = true;
      nextPlayer(s);
      return;
    }
    if (newRem === 0) {
      const darts = ev.darts ?? 3;
      if (!canCheckout(score, darts, st.outMode)) throw new Error(`${score} ist mit ${darts} Pfeil(en) nicht checkbar`);
      if (st.doubleIn && !p.isIn) p.isIn = true;
      p.remaining = 0;
      pushTurn(s, [], {
        scored: score,
        checkout: true,
        dartsThrown: darts,
        doubleAttempts: Math.max(1, attempts),
        visitInput: true,
      });
      s.lastCheckout = true;
      legWon(s);
      return;
    }
    if (st.doubleIn && !p.isIn && score > 0) p.isIn = true;
    p.remaining = newRem;
    pushTurn(s, [], { scored: score, dartsThrown: 3, doubleAttempts: attempts, visitInput: true });
    nextPlayer(s);
    return;
  }

  // Einzelner Pfeil
  const d = ev.dart;
  if (p.isIn && st.outMode !== 'single' && isOneDartFinish(p.remaining, st.outMode)) s.visitDoubleAttempts++;
  s.visitDarts.push(d);
  let v = dartValue(d);
  if (!p.isIn) {
    if (isDouble(d)) p.isIn = true;
    else v = 0;
  }
  const newRem = p.remaining - v;
  const bust =
    newRem < 0 ||
    (newRem === 1 && st.outMode !== 'single') ||
    (newRem === 0 && !isValidFinisher(d, st.outMode));
  if (bust) {
    p.remaining = s.visitStartRemaining;
    p.isIn = s.visitStartIn;
    pushTurn(s, s.visitDarts, { scored: 0, bust: true });
    s.lastBust = true;
    nextPlayer(s);
    return;
  }
  p.remaining = newRem;
  if (newRem === 0) {
    pushTurn(s, s.visitDarts, { scored: s.visitStartRemaining, checkout: true });
    s.lastCheckout = true;
    legWon(s);
    return;
  }
  if (s.visitDarts.length === 3) {
    pushTurn(s, s.visitDarts, { scored: s.visitStartRemaining - newRem });
    nextPlayer(s);
  }
}

export function replayX01(settings: X01Settings, playerIds: string[], events: X01Event[]): X01State {
  const s = initX01(settings, playerIds);
  for (const ev of events) applyX01(s, ev);
  return s;
}

/** Turns inkl. laufender (unvollständiger) Aufnahme. */
export function x01AllTurns(s: X01State): X01Turn[] {
  if (s.visitDarts.length === 0 || s.finished) return s.turns;
  const p = s.players[s.current];
  return [
    ...s.turns,
    {
      playerId: p.id,
      darts: [...s.visitDarts],
      meta: {
        leg: s.legIndex, set: s.setIndex, startRem: s.visitStartRemaining,
        scored: s.visitStartRemaining - p.remaining, bust: false, checkout: false,
        dartsThrown: s.visitDarts.length, doubleAttempts: s.visitDoubleAttempts, partial: true,
      },
    },
  ];
}

/** Checkout-Vorschlag für den aktiven Spieler (berücksichtigt verbleibende Pfeile). */
export function x01Suggestion(s: X01State): Dart[] | null {
  if (s.finished) return null;
  const p = s.players[s.current];
  if (!p.isIn) return null;
  return checkoutRoute(p.remaining, 3 - s.visitDarts.length, s.settings.outMode);
}

export interface X01LiveStats {
  average: number; // 3-Dart-Average im Match
  dartsInLeg: number;
  lastScore: number | null;
}

export function x01LiveStats(s: X01State, playerId: string): X01LiveStats {
  let pts = 0, darts = 0, legDarts = 0;
  let last: number | null = null;
  for (const t of x01AllTurns(s)) {
    if (t.playerId !== playerId) continue;
    pts += t.meta.scored;
    darts += countedDarts(t.meta);
    if (t.meta.leg === s.legIndex && !s.finished) legDarts += countedDarts(t.meta);
    if (!t.meta.partial) last = t.meta.bust ? 0 : t.meta.scored;
  }
  return { average: darts ? (pts / darts) * 3 : 0, dartsInLeg: legDarts, lastScore: last };
}
