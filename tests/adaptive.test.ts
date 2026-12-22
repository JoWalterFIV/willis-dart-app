import { describe, it, expect } from 'vitest';
import { adaptiveLevel, legWinners, type AdaptiveInfo } from '../src/core/adaptive';
import { computeState, newRecord, pushEvent, undo } from '../src/core/engine';
import { DEFAULT_X01 } from '../src/core/x01';

const info: AdaptiveInfo = { humanId: 'h', aiId: 'ai', startLevel: 3 };

describe('KI „Mitwachsend"', () => {
  it('+1 nach gewonnenem, −1 nach verlorenem Leg, Grenzen 1–10', () => {
    expect(adaptiveLevel(info, [])).toBe(3);
    expect(adaptiveLevel(info, ['h', 'h'])).toBe(5);
    expect(adaptiveLevel(info, ['h', 'ai', 'ai'])).toBe(2);
    expect(adaptiveLevel(info, ['ai', 'ai', 'ai', 'ai', 'ai'])).toBe(1);
    expect(adaptiveLevel({ ...info, startLevel: 10 }, ['h', 'h'])).toBe(10);
    // Untergrenze wirkt pro Schritt: 1 → (−1 bleibt 1) → +1 = 2
    expect(adaptiveLevel({ ...info, startLevel: 1 }, ['ai', 'h'])).toBe(2);
  });

  it('Stufe folgt aus dem Spielverlauf und ist Undo-fest', () => {
    const g = newRecord('g', 'x01', { ...DEFAULT_X01, startScore: 40, legsToWin: 3, aiAdaptive: info }, ['h', 'ai']);
    const d20 = { type: 'dart', dart: { ring: 'D', number: 20 } };
    pushEvent(g, d20); // h checkt Leg 1
    expect(adaptiveLevel(info, legWinners(computeState(g)))).toBe(4);
    pushEvent(g, d20); // Leg 2: ai wirft an (Anwurf wechselt) und checkt
    expect(legWinners(computeState(g))).toEqual(['h', 'ai']);
    expect(adaptiveLevel(info, legWinners(computeState(g)))).toBe(3);
    undo(g);
    expect(adaptiveLevel(info, legWinners(computeState(g)))).toBe(4);
  });

  it('Trainingsmodi: das ganze Spiel zählt als ein Leg', () => {
    const g = newRecord('g', 'doubleRound', { sbCounts: false }, ['h', 'ai']);
    for (let i = 0; i < 60; i++) pushEvent(g, { hit: i % 6 < 3 }); // h trifft alles, ai nichts
    expect(legWinners(computeState(g))).toEqual(['h']);
  });
});
