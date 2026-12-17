// Bob's 27: Doppel-Training
import { BULL_TARGET, type Dart, type DoubleTarget, doubleTargetDart, doubleTargetValue, MISS, type Turn } from './dart';

export interface Bobs27Settings {
  withBull: boolean; // Bull als letztes Ziel (Standard: an)
  continueNegative: boolean; // Weiterspielen trotz Minus (Standard: aus)
}

export const DEFAULT_BOBS27: Bobs27Settings = { withBull: true, continueNegative: false };

export const BOBS_START = 27;

export function bobsTargets(withBull: boolean): DoubleTarget[] {
  const t = Array.from({ length: 20 }, (_, i) => i + 1);
  if (withBull) t.push(BULL_TARGET);
  return t;
}

export type Bobs27Event =
  | { type: 'turn'; hits: number } // Schnelleingabe 0–3 Treffer
  | { type: 'dart'; hit: boolean; dart?: Dart }; // pfeilweise

export interface BobsPlayerState {
  id: string;
  score: number;
  eliminated: boolean;
  done: boolean;
  targetIndex: number; // nächstes Ziel
  history: number[]; // Stand nach jedem Ziel
  hitsPerTarget: number[];
}

export interface Bobs27State {
  settings: Bobs27Settings;
  targets: DoubleTarget[];
  players: BobsPlayerState[];
  current: number;
  pending: boolean[];
  pendingDarts: Dart[];
  finished: boolean;
  winnerId?: string;
  turns: Turn[];
}

export function initBobs27(settings: Bobs27Settings, playerIds: string[]): Bobs27State {
  if (playerIds.length < 1 || playerIds.length > 4) throw new Error('1–4 Spieler');
  return {
    settings,
    targets: bobsTargets(settings.withBull),
    players: playerIds.map((id) => ({
      id, score: BOBS_START, eliminated: false, done: false, targetIndex: 0, history: [], hitsPerTarget: [],
    })),
    current: 0,
    pending: [],
    pendingDarts: [],
    finished: false,
    turns: [],
  };
}

export function bobsCurrentTarget(s: Bobs27State): DoubleTarget {
  const p = s.players[s.current];
  return s.targets[Math.min(p.targetIndex, s.targets.length - 1)];
}

function active(p: BobsPlayerState) {
  return !p.eliminated && !p.done;
}

function finishTurn(s: Bobs27State, hits: number, darts: Dart[]) {
  const p = s.players[s.current];
  const target = s.targets[p.targetIndex];
  const val = doubleTargetValue(target);
  const delta = hits > 0 ? hits * val : -val;
  p.score += delta;
  p.history.push(p.score);
  p.hitsPerTarget.push(hits);
  s.turns.push({ playerId: p.id, darts, meta: { target, hits, delta, score: p.score } });
  p.targetIndex++;
  if (p.score <= 0 && !s.settings.continueNegative) p.eliminated = true;
  if (p.targetIndex >= s.targets.length) p.done = true;
  s.pending = [];
  s.pendingDarts = [];

  // Nächster aktiver Spieler (ausgeschiedene werden übersprungen)
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const idx = (s.current + k) % n;
    if (active(s.players[idx])) {
      s.current = idx;
      return;
    }
  }
  // Niemand mehr aktiv → Ende
  s.finished = true;
  const best = Math.max(...s.players.map((q) => q.score));
  const winners = s.players.filter((q) => q.score === best);
  s.winnerId = winners.length === 1 ? winners[0].id : undefined;
}

export function applyBobs27(s: Bobs27State, ev: Bobs27Event): void {
  if (s.finished) throw new Error('Spiel ist beendet');
  const target = bobsCurrentTarget(s);
  if (ev.type === 'turn') {
    if (s.pending.length > 0) throw new Error('Schnelleingabe nur zu Beginn eines Ziels');
    if (!Number.isInteger(ev.hits) || ev.hits < 0 || ev.hits > 3) throw new Error('0–3 Treffer');
    const darts = [0, 1, 2].map((i) => (i < ev.hits ? doubleTargetDart(target) : MISS));
    finishTurn(s, ev.hits, darts);
    return;
  }
  s.pending.push(ev.hit);
  s.pendingDarts.push(ev.dart ?? (ev.hit ? doubleTargetDart(target) : MISS));
  if (s.pending.length === 3) {
    finishTurn(s, s.pending.filter(Boolean).length, s.pendingDarts);
  }
}

export function replayBobs27(settings: Bobs27Settings, playerIds: string[], events: Bobs27Event[]): Bobs27State {
  const s = initBobs27(settings, playerIds);
  for (const ev of events) applyBobs27(s, ev);
  return s;
}

/** Maximal erreichbarer Endstand. */
export function bobsMaxScore(withBull: boolean): number {
  return bobsTargets(withBull).reduce((acc, t) => acc + 3 * doubleTargetValue(t), BOBS_START);
}

export function bobsAllTurns(s: Bobs27State): Turn[] {
  if (s.finished || s.pending.length === 0) return s.turns;
  const p = s.players[s.current];
  return [...s.turns, { playerId: p.id, darts: [...s.pendingDarts], meta: { target: bobsCurrentTarget(s), partial: true, hitsList: [...s.pending] } }];
}
