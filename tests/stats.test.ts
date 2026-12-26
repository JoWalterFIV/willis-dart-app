import { describe, it, expect } from 'vitest';
import { newRecord, pushEvent } from '../src/core/engine';
import { bobsStats, x01Stats } from '../src/core/stats';
import { DEFAULT_X01, replayX01, x01LiveStats } from '../src/core/x01';
import { DEFAULT_BOBS27 } from '../src/core/bobs27';
import { D, S, type Dart } from '../src/core/dart';

const dart = (d: Dart) => ({ type: 'dart' as const, dart: d });

describe('Überwerfen in der Statistik', () => {
  // Rest 40: S20, dann T20 = Bust mit 2 Pfeilen
  const bust = [dart(S(20)), dart({ ring: 'T', number: 20 })];

  it('zählt im Average als 3 Pfeile, in der Quote nur echte Versuche', () => {
    const g = newRecord('g', 'x01', { ...DEFAULT_X01, startScore: 40 }, ['a']);
    for (const e of [...bust, dart(D(20))]) pushEvent(g, e);
    const s = x01Stats([g], 'a');
    expect(s.average).toBeCloseTo((40 / 4) * 3); // 3 (Bust) + 1
    expect(s.first9).toBeCloseTo((40 / 4) * 3);
    expect(s.bestLeg).toBe(4);
    expect([s.checkoutHits, s.checkoutAttempts]).toEqual([1, 3]); // 40, 20, 40
  });

  it('mit dem ersten Pfeil: 1 Versuch, 3 Pfeile', () => {
    const g = newRecord('g', 'x01', { ...DEFAULT_X01, startScore: 40 }, ['a']);
    for (const e of [dart({ ring: 'T', number: 20 }), dart(D(20))]) pushEvent(g, e);
    const s = x01Stats([g], 'a');
    expect(s.average).toBeCloseTo((40 / 4) * 3);
    expect(s.checkoutAttempts).toBe(2);
  });

  it('gleicher Average bei Einzelpfeil- und Aufnahme-Eingabe, auch live', () => {
    const cfg = { ...DEFAULT_X01, startScore: 40 };
    const a = x01LiveStats(replayX01(cfg, ['a'], bust), 'a');
    const b = x01LiveStats(replayX01(cfg, ['a'], [{ type: 'visit', score: 80 }]), 'a');
    expect(a.dartsInLeg).toBe(3);
    expect(a).toEqual(b);
  });

  it('Rest 50 zählt als Versuch', () => {
    const g = newRecord('g', 'x01', { ...DEFAULT_X01, startScore: 50 }, ['a']);
    for (const e of [dart(S(10)), dart(D(20))]) pushEvent(g, e);
    expect(x01Stats([g], 'a').checkoutAttempts).toBe(2);
  });
});

describe("Bob's 27: Trefferquote", () => {
  it('Schnelleingabe und pfeilweise', () => {
    const g = newRecord('g', 'bobs27', { ...DEFAULT_BOBS27, continueNegative: true, withBull: false }, ['a']);
    for (let i = 0; i < 19; i++) pushEvent(g, { type: 'turn', hits: i === 0 ? 2 : 0 });
    for (const hit of [true, false, false]) pushEvent(g, { type: 'dart', hit });
    const s = bobsStats([g], 'a');
    expect([s.hits, s.darts]).toEqual([3, 60]);
    expect(s.hitRate).toBeCloseTo(0.05);
  });
});
