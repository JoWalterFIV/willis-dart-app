// Double-Round: Halbierungs-Doppel-Training
import { BULL_TARGET, type Dart, type DoubleTarget, doubleTargetDart, MISS, type Turn } from './dart';

export interface DoubleRoundSettings {
  sbCounts: boolean; // Single-Bull zählt als Treffer bei Bull-Ziel (Standard: nein)
}

export const DEFAULT_DOUBLE_ROUND: DoubleRoundSettings = { sbCounts: false };

export const DR_ROUNDS = 10;
export const DR_DARTS_PER_ROUND = 3;

/** Zieltabelle algorithmisch: Start n = 20, 18, …, 2; Ziele n, n/2, n/4 – nicht ganzzahlig → Bull und Runde endet dort. */
export function doubleRoundTargets(): DoubleTarget[][] {
  const rounds: DoubleTarget[][] = [];
  for (let n = 20; n >= 2; n -= 2) {
    const r: DoubleTarget[] = [];
    let v = n;
    for (let i = 0; i < 3; i++) {
      if (!Number.isInteger(v)) {
        r.push(BULL_TARGET);
        break;
      }
      r.push(v);
      v = v / 2;
    }
    rounds.push(r);
  }
  return rounds;
}

export const DR_TARGETS = doubleRoundTargets();

/** Treffer/Daneben; dart optional (KI oder Board-Eingabe). */
export interface DoubleRoundEvent {
  hit: boolean;
  dart?: Dart;
}

export interface DRPlayerState {
  id: string;
  hits: boolean[]; // pfeilgenau, max 30
  score: number;
}

export interface DoubleRoundState {
  settings: DoubleRoundSettings;
  players: DRPlayerState[];
  round: number; // 0–9
  current: number;
  dartInRound: number; // 0–2
  finished: boolean;
  winnerId?: string;
  turns: Turn[];
  pending: Dart[];
}

export function initDoubleRound(settings: DoubleRoundSettings, playerIds: string[]): DoubleRoundState {
  if (playerIds.length < 1 || playerIds.length > 4) throw new Error('1–4 Spieler');
  return {
    settings,
    players: playerIds.map((id) => ({ id, hits: [], score: 0 })),
    round: 0,
    current: 0,
    dartInRound: 0,
    finished: false,
    turns: [],
    pending: [],
  };
}

export function drCurrentTarget(s: DoubleRoundState): DoubleTarget {
  return DR_TARGETS[s.round][s.dartInRound];
}

export function applyDoubleRound(s: DoubleRoundState, ev: DoubleRoundEvent): void {
  if (s.finished) throw new Error('Spiel ist beendet');
  const p = s.players[s.current];
  const target = drCurrentTarget(s);
  p.hits.push(ev.hit);
  if (ev.hit) p.score++;
  s.pending.push(ev.dart ?? (ev.hit ? doubleTargetDart(target) : MISS));
  s.dartInRound++;
  if (s.dartInRound >= DR_DARTS_PER_ROUND) {
    s.turns.push({
      playerId: p.id,
      darts: s.pending,
      meta: { round: s.round, targets: [...DR_TARGETS[s.round]], hits: p.hits.slice(-3) },
    });
    s.pending = [];
    s.dartInRound = 0;
    s.current++;
    if (s.current >= s.players.length) {
      s.current = 0;
      s.round++;
      if (s.round >= DR_ROUNDS) {
        s.finished = true;
        s.round = DR_ROUNDS - 1;
        s.dartInRound = DR_DARTS_PER_ROUND - 1;
        const best = Math.max(...s.players.map((q) => q.score));
        const winners = s.players.filter((q) => q.score === best);
        s.winnerId = winners.length === 1 ? winners[0].id : undefined;
      }
    }
  }
}

export function replayDoubleRound(settings: DoubleRoundSettings, playerIds: string[], events: DoubleRoundEvent[]): DoubleRoundState {
  const s = initDoubleRound(settings, playerIds);
  for (const ev of events) applyDoubleRound(s, ev);
  return s;
}

/** Pro Double (1–20, 25=Bull): Würfe & Treffer aus den Turns. */
export function drAllTurns(s: DoubleRoundState): Turn[] {
  if (s.finished || s.pending.length === 0) return s.turns;
  const p = s.players[s.current];
  return [
    ...s.turns,
    {
      playerId: p.id,
      darts: [...s.pending],
      meta: { round: s.round, targets: DR_TARGETS[s.round].slice(0, s.pending.length), hits: p.hits.slice(-s.pending.length), partial: true },
    },
  ];
}
