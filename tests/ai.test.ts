import { describe, it, expect } from 'vitest';
import { AI_SIGMA, AI_TARGET_AVERAGE, simulateAverage, seededRng, chooseX01Target, aiDoubleDart } from '../src/core/ai';
import { dartLabel, type AILevel } from '../src/core/dart';

describe('KI-Zielwahl', () => {
  it('Scoring auf T20, Checkout-Weg im Finish, Setup auf gutes Double', () => {
    expect(dartLabel(chooseX01Target(501, 3, 'double', true))).toBe('T20');
    expect(dartLabel(chooseX01Target(170, 3, 'double', true))).toBe('T20');
    expect(dartLabel(chooseX01Target(32, 3, 'double', true))).toBe('D16');
    expect(dartLabel(chooseX01Target(50, 1, 'double', true))).toBe('Bull');
    // 2 Pfeile, 100 → T20 D20
    expect(dartLabel(chooseX01Target(100, 2, 'double', true))).toBe('T20');
    // 1 Pfeil, 60 nicht checkbar → Setup: 20 → Rest 40
    expect(dartLabel(chooseX01Target(60, 1, 'double', true))).toBe('20');
    // Double-In: zuerst Double
    expect(chooseX01Target(501, 3, 'double', false).ring).toBe('D');
  });
});

describe('KI-Kalibrierung (3-Dart-Average 501 Double-Out)', () => {
  for (const lvl of [1, 2, 3, 4, 5] as AILevel[]) {
    it(`Stufe ${lvl} ≈ ${AI_TARGET_AVERAGE[lvl]}`, () => {
      const avg = simulateAverage(AI_SIGMA[lvl], 400, seededRng(1000 + lvl));
      expect(Math.abs(avg - AI_TARGET_AVERAGE[lvl])).toBeLessThan(5);
    });
  }
  it('Stärke wirkt auf die Doppelquote', () => {
    const rate = (lvl: AILevel) => {
      const rng = seededRng(lvl);
      let hits = 0;
      for (let i = 0; i < 4000; i++) if (aiDoubleDart(16, lvl, false, rng).hit) hits++;
      return hits / 4000;
    };
    const r1 = rate(1), r3 = rate(3), r5 = rate(5);
    expect(r1).toBeLessThan(r3);
    expect(r3).toBeLessThan(r5);
  });
});
