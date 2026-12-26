// Modusübergreifende Spielsteuerung: Ereignisse anwenden, Undo, Ergebnis ableiten
import type { GameMode, GameRecord, Turn } from './dart';
import { replayX01, x01AllTurns, type X01Event, type X01Settings, type X01State } from './x01';
import { replayDoubleRound, drAllTurns, type DoubleRoundEvent, type DoubleRoundSettings, type DoubleRoundState } from './doubleRound';
import { replayBobs27, bobsAllTurns, type Bobs27Event, type Bobs27Settings, type Bobs27State } from './bobs27';
import { replayCricket, cricketAllTurns, cricketResult, type CricketEvent, type CricketSettings, type CricketState } from './cricket';

export type AnyState =
  | { mode: 'x01'; s: X01State }
  | { mode: 'doubleRound'; s: DoubleRoundState }
  | { mode: 'bobs27'; s: Bobs27State }
  | { mode: 'cricket'; s: CricketState };

export function computeState(g: Pick<GameRecord, 'mode' | 'settings' | 'playerIds' | 'events'>): AnyState {
  switch (g.mode) {
    case 'x01': return { mode: 'x01', s: replayX01(g.settings as X01Settings, g.playerIds, g.events as X01Event[]) };
    case 'doubleRound': return { mode: 'doubleRound', s: replayDoubleRound(g.settings as DoubleRoundSettings, g.playerIds, g.events as DoubleRoundEvent[]) };
    case 'bobs27': return { mode: 'bobs27', s: replayBobs27(g.settings as Bobs27Settings, g.playerIds, g.events as Bobs27Event[]) };
    case 'cricket': return { mode: 'cricket', s: replayCricket(g.settings as CricketSettings, g.playerIds, g.events as CricketEvent[]) };
  }
}

export function allTurns(st: AnyState): Turn[] {
  switch (st.mode) {
    case 'x01': return x01AllTurns(st.s);
    case 'doubleRound': return drAllTurns(st.s);
    case 'bobs27': return bobsAllTurns(st.s);
    case 'cricket': return cricketAllTurns(st.s);
  }
}

export function currentPlayerId(st: AnyState): string {
  return st.s.players[st.s.current].id;
}

export function resultOf(st: AnyState): object {
  switch (st.mode) {
    case 'x01':
      return {
        legs: Object.fromEntries(st.s.players.map((p) => [p.id, p.totalLegsWon])),
        sets: Object.fromEntries(st.s.players.map((p) => [p.id, p.setsWon])),
      };
    case 'doubleRound':
      return { scores: Object.fromEntries(st.s.players.map((p) => [p.id, p.score])) };
    case 'bobs27':
      return {
        scores: Object.fromEntries(st.s.players.map((p) => [p.id, p.score])),
        reached: Object.fromEntries(st.s.players.map((p) => [p.id, p.targetIndex])),
      };
    case 'cricket':
      return cricketResult(st.s);
  }
}

/** Synchronisiert abgeleitete Felder (turns, finishedAt, winnerId, result) in den Record. */
export function syncRecord(g: GameRecord): AnyState {
  const st = computeState(g);
  g.turns = allTurns(st);
  g.result = resultOf(st);
  if (st.s.finished) {
    g.finishedAt = g.finishedAt ?? Date.now();
    g.winnerId = st.s.winnerId;
  } else {
    g.finishedAt = undefined;
    g.winnerId = undefined;
  }
  return st;
}

/** Wendet ein Ereignis an (validiert durch Replay). Wirft bei ungültigem Ereignis, Record bleibt unverändert. */
export function pushEvent(g: GameRecord, ev: unknown): AnyState {
  const events = [...g.events, ev];
  computeState({ ...g, events }); // wirft bei ungültigem Ereignis
  g.events = events;
  return syncRecord(g);
}

export function undo(g: GameRecord): AnyState | null {
  if (g.events.length === 0) return null;
  g.events = g.events.slice(0, -1);
  return syncRecord(g);
}

/**
 * Undo bis einschließlich des letzten Ereignisses eines menschlichen Spielers.
 * KI-Würfe danach werden mit zurückgenommen (sonst würde die KI sofort neu werfen).
 */
export function undoToHuman(g: GameRecord, isAI: (playerId: string) => boolean): AnyState | null {
  if (g.events.length === 0) return null;
  while (g.events.length > 0) {
    const before = computeState({ ...g, events: g.events.slice(0, -1) });
    const thrower = currentPlayerId(before);
    g.events = g.events.slice(0, -1);
    if (!isAI(thrower)) break;
  }
  return syncRecord(g);
}

export function newRecord(id: string, mode: GameMode, settings: object, playerIds: string[], profileId?: string): GameRecord {
  const g: GameRecord = { id, mode, settings, playerIds, events: [], turns: [], startedAt: Date.now(), result: {}, ...(profileId ? { profileId } : {}) };
  syncRecord(g);
  return g;
}
