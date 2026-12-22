// „Mitwachsende" KI: Stufe steigt nach jedem vom Menschen gewonnenen Leg, sinkt nach jedem verlorenen.
// Die aktuelle Stufe wird aus dem Spielverlauf berechnet (Undo-fest), nicht mitgezählt.
import type { AILevel } from './dart';
import { clampLevel } from './ai';
import type { AnyState } from './engine';

export interface AdaptiveInfo {
  humanId: string;
  aiId: string;
  /** Stufe zu Spielbeginn. */
  startLevel: AILevel;
}

/** Sieger der abgeschlossenen Legs in Reihenfolge (Trainingsmodi: das ganze Spiel zählt als ein Leg). */
export function legWinners(st: AnyState): string[] {
  switch (st.mode) {
    case 'x01':
      return st.s.turns.filter((t) => t.meta.checkout).map((t) => t.playerId);
    case 'cricket':
      return st.s.legWinners;
    default:
      return st.s.finished && st.s.winnerId ? [st.s.winnerId] : [];
  }
}

export function adaptiveLevel(info: AdaptiveInfo, winners: string[]): AILevel {
  let lvl: number = info.startLevel;
  for (const w of winners) {
    if (w === info.humanId) lvl = clampLevel(lvl + 1);
    else if (w === info.aiId) lvl = clampLevel(lvl - 1);
  }
  return clampLevel(lvl);
}

export function adaptiveOf(settings: object): AdaptiveInfo | undefined {
  return (settings as { aiAdaptive?: AdaptiveInfo }).aiAdaptive;
}

export const adaptiveKey = (humanId: string) => `ai:adaptive:${humanId}`;
