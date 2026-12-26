import { describe, it, expect } from 'vitest';
import {
  AI_PROFILES, simulateLevel, seededRng, chooseX01Target, chooseX01TargetForLevel, aiDoubleDart, visitForm,
  levelBelowAverage, aiLevelLabel, LEGACY_LEVEL_MAP, clampLevel, levelSigma, DOUBLE_SPREAD,
} from '../src/core/ai';
import { AI_LEVELS, D, DB, S, SB, T, dartLabel, type AILevel } from '../src/core/dart';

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

  it('Starke Stufen spielen Profi-Wege', () => {
    expect(dartLabel(chooseX01TargetForLevel(501, 3, 'double', true, 8))).toBe('T20');
    expect(dartLabel(chooseX01TargetForLevel(170, 3, 'double', true, 8))).toBe('T20');
    expect(dartLabel(chooseX01TargetForLevel(50, 1, 'double', true, 8))).toBe('Bull');
  });

  it('Stufe 4–6 scoren über 100 Rest immer auf die T20, erst darunter wird gestellt', () => {
    const always = () => 0; // erzwingt den Rechenfehler, wo einer möglich ist
    for (const lvl of [4, 5, 6] as AILevel[]) {
      for (const mode of ['double', 'single', 'master'] as const) {
        for (let rem = 101; rem <= 180; rem++) {
          for (const left of [1, 2, 3]) {
            expect(dartLabel(chooseX01TargetForLevel(rem, left, mode, true, lvl, always))).toBe('T20');
          }
        }
      }
      for (let rem = 2; rem <= 100; rem++) {
        for (const left of [1, 2, 3]) {
          expect(chooseX01TargetForLevel(rem, left, 'double', true, lvl)).toEqual(chooseX01Target(rem, left, 'double', true));
        }
      }
      // Double-In geht vor
      expect(chooseX01TargetForLevel(501, 3, 'double', false, lvl).ring).toBe('D');
    }
    // ab Stufe 7 weiter Stellwürfe
    expect(dartLabel(chooseX01TargetForLevel(140, 1, 'double', true, 7))).toBe('T14');
  });

  it('Schwache Stufen spielen Kneipen-Logik: auf die 20, einfache Singles auf geraden Rest, kein Bull-Finish', () => {
    const lab = (rem: number, lvl: AILevel = 1) => dartLabel(chooseX01TargetForLevel(rem, 3, 'double', true, lvl));
    expect(lab(501)).toBe('20'); // dicke Single-20
    expect(lab(501, 3)).toBe('T20'); // Kneipe zielt aufs Triple
    expect(lab(170)).toBe('20'); // kein T20-T20-Bull
    expect(lab(61)).toBe('20');
    expect(lab(60)).toBe('20'); // 60 → 40
    expect(lab(57)).toBe('17'); // 57 → 40
    expect(lab(50)).toBe('10'); // kein Bull: 50 → 40
    expect(lab(37)).toBe('5'); // ungerade → 32
    expect(lab(32)).toBe('D16');
    expect(lab(3)).toBe('1'); // → D1
    // deterministisch: gleicher Rest, gleiches Ziel
    expect(new Set(Array.from({ length: 20 }, () => lab(45))).size).toBe(1);
  });

  it('Formfaktor pro Aufnahme: deterministisch, um 1 streuend', () => {
    expect(visitForm('g1:ai:4')).toBe(visitForm('g1:ai:4'));
    const forms = Array.from({ length: 500 }, (_, i) => visitForm(`x:${i}`));
    const mean = forms.reduce((a, b) => a + b, 0) / forms.length;
    expect(mean).toBeGreaterThan(0.95);
    expect(mean).toBeLessThan(1.06);
    expect(Math.min(...forms)).toBeLessThan(0.9);
    expect(Math.max(...forms)).toBeGreaterThan(1.1);
  });
});

describe('KI-Stufen', () => {
  it('10 Stufen mit Bezeichnung, streng aufsteigende Ziel-Averages', () => {
    expect(AI_LEVELS.length).toBe(10);
    expect(aiLevelLabel(3)).toBe('Stufe 3 – Kneipe (Ø ~26)');
    for (let i = 1; i < AI_LEVELS.length; i++) {
      expect(AI_PROFILES[AI_LEVELS[i]].targetAverage).toBeGreaterThan(AI_PROFILES[AI_LEVELS[i - 1]].targetAverage);
      expect(AI_PROFILES[AI_LEVELS[i]].sigma).toBeLessThan(AI_PROFILES[AI_LEVELS[i - 1]].sigma);
    }
  });

  it('„Wie ich" schlägt die Stufe knapp unter dem eigenen Average vor', () => {
    expect(levelBelowAverage(10)).toBe(1);
    expect(levelBelowAverage(27.5)).toBe(3);
    expect(levelBelowAverage(33)).toBe(4);
    expect(levelBelowAverage(120)).toBe(10);
  });

  it('Alte Skala → neue Skala', () => {
    expect(LEGACY_LEVEL_MAP).toEqual({ 1: 4, 2: 6, 3: 7, 4: 8, 5: 9 });
    expect(clampLevel(0)).toBe(1);
    expect(clampLevel(11)).toBe(10);
  });
});

describe('KI-Kalibrierung (Simulation 501 Double-Out, fester Seed)', () => {
  const results = new Map<AILevel, number>();
  for (const lvl of AI_LEVELS) {
    it(`Stufe ${lvl} ≈ Ø ${AI_PROFILES[lvl].targetAverage} (±10 %)`, () => {
      const r = simulateLevel(lvl, 300, seededRng(1000 + lvl));
      results.set(lvl, r.average);
      const target = AI_PROFILES[lvl].targetAverage;
      expect(Math.abs(r.average - target) / target).toBeLessThan(0.1);
    });
  }
  it('Stufen sind streng aufsteigend', () => {
    for (let i = 1; i < AI_LEVELS.length; i++) expect(results.get(AI_LEVELS[i])!).toBeGreaterThan(results.get(AI_LEVELS[i - 1])!);
  });
  it('Stufe 1 braucht rund 100 Pfeile pro Leg', () => {
    const r = simulateLevel(1, 300, seededRng(7));
    expect(r.dartsPerLeg).toBeGreaterThan(85);
    expect(r.dartsPerLeg).toBeLessThan(115);
  });
  it('Stärke wirkt auf die Doppelquote', () => {
    const rate = (lvl: AILevel) => {
      const rng = seededRng(lvl);
      let hits = 0;
      for (let i = 0; i < 4000; i++) if (aiDoubleDart(16, lvl, false, rng).hit) hits++;
      return hits / 4000;
    };
    const r1 = rate(1), r5 = rate(5), r10 = rate(10);
    expect(r1).toBeLessThan(r5);
    expect(r5).toBeLessThan(r10);
  });
});

describe('Druck aufs Doppel', () => {
  it('größere Streuung auf Doppel und Bull, nicht auf Single, Triple und Single-Bull', () => {
    for (const lvl of AI_LEVELS) {
      const base = AI_PROFILES[lvl].sigma;
      for (const d of [D(20), DB]) expect(levelSigma(lvl, d)).toBeCloseTo(base * DOUBLE_SPREAD);
      for (const d of [S(20), T(20), SB]) expect(levelSigma(lvl, d)).toBeCloseTo(base);
    }
  });
});
