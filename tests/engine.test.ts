import { describe, it, expect } from 'vitest';
import { newRecord, pushEvent, undo, undoToHuman } from '../src/core/engine';
import { DEFAULT_X01 } from '../src/core/x01';
import { DEFAULT_BOBS27 } from '../src/core/bobs27';
import { DEFAULT_DOUBLE_ROUND } from '../src/core/doubleRound';
import { x01Stats, doubleMatrix, bobsStats, doubleRoundStats } from '../src/core/stats';
import { D, T, S, MISS } from '../src/core/dart';

describe('Engine', () => {
  it('Ungültiges Ereignis verändert den Record nicht', () => {
    const g = newRecord('g', 'x01', DEFAULT_X01, ['a']);
    expect(() => pushEvent(g, { type: 'visit', score: 179 })).toThrow();
    expect(g.events.length).toBe(0);
  });
  it('Undo in allen Modi, Spielende wird zurückgenommen', () => {
    const g = newRecord('g', 'x01', { ...DEFAULT_X01, startScore: 40 }, ['a']);
    pushEvent(g, { type: 'dart', dart: D(20) });
    expect(g.finishedAt).toBeDefined();
    expect(g.winnerId).toBe('a');
    undo(g);
    expect(g.finishedAt).toBeUndefined();
    expect(g.winnerId).toBeUndefined();

    const b = newRecord('b', 'bobs27', DEFAULT_BOBS27, ['a']);
    pushEvent(b, { type: 'turn', hits: 1 });
    pushEvent(b, { type: 'dart', hit: true });
    undo(b);
    undo(b);
    expect(b.events.length).toBe(0);
    expect(undo(b)).toBeNull();

    const d = newRecord('d', 'doubleRound', DEFAULT_DOUBLE_ROUND, ['a']);
    for (let i = 0; i < 4; i++) pushEvent(d, { hit: i % 2 === 0 });
    undo(d);
    expect(d.turns.length).toBe(1);
  });
});

describe('Undo mit KI', () => {
  it('nimmt KI-Würfe bis zum letzten menschlichen Wurf zurück', () => {
    const g = newRecord('g', 'x01', DEFAULT_X01, ['me', 'ai-3']);
    for (const d of [S(20), S(20), S(20), T(20), T(20), MISS]) pushEvent(g, { type: 'dart', dart: d });
    // 3 Pfeile Mensch, 3 Pfeile KI → Undo entfernt KI-Aufnahme und letzten Menschen-Pfeil
    undoToHuman(g, (id) => id.startsWith('ai-'));
    expect(g.events.length).toBe(2);
  });
});

describe('Statistik', () => {
  it('X01-Kennzahlen', () => {
    const g = newRecord('g', 'x01', { ...DEFAULT_X01, startScore: 301 }, ['a']);
    // 180, 81 (T19 D12 … hier: T20 S1 MISS = 61), Checkout 60 → S20 D20
    for (const d of [T(20), T(20), T(20), T(20), S(1), MISS, S(20), MISS, D(20)]) pushEvent(g, { type: 'dart', dart: d });
    expect(g.finishedAt).toBeDefined();
    const st = x01Stats([g], 'a');
    expect(st.count180).toBe(1);
    expect(st.highestCheckout).toBe(60);
    expect(st.bestLeg).toBe(9);
    expect(st.average).toBeCloseTo((301 / 9) * 3);
    expect(st.first9).toBeCloseTo((301 / 9) * 3);
    // Würfe aufs Doppel: nur beim Rest 40 (2 Pfeile: MISS, D20)
    expect(st.checkoutAttempts).toBe(2);
    expect(st.checkoutQuote).toBeCloseTo(0.5);
  });
  it('Doppel-Matrix aus Double-Round und Bob\'s 27', () => {
    const d = newRecord('d', 'doubleRound', DEFAULT_DOUBLE_ROUND, ['a']);
    for (let i = 0; i < 30; i++) pushEvent(d, { hit: i === 0 }); // nur D20 in Runde 1 getroffen
    const b = newRecord('b', 'bobs27', DEFAULT_BOBS27, ['a']);
    pushEvent(b, { type: 'turn', hits: 2 }); // D1: 2/3
    const m = doubleMatrix([d, b], 'a');
    expect(m.get(20)).toEqual({ attempts: 1, hits: 1 });
    expect(m.get(1)).toEqual({ attempts: 2 + 3, hits: 2 }); // D1: DR Runde 9+10 + Bob's (3 Würfe)
    // // D1 in DR Runde 9+10 (2 Würfe) …
  });
  it('Trainings-Statistiken', () => {
    const d = newRecord('d', 'doubleRound', DEFAULT_DOUBLE_ROUND, ['a']);
    for (let i = 0; i < 30; i++) pushEvent(d, { hit: i < 15 });
    expect(doubleRoundStats([d], 'a')).toMatchObject({ games: 1, best: 15, hitRate: 0.5 });
    const b = newRecord('b', 'bobs27', DEFAULT_BOBS27, ['a']);
    for (let i = 0; i < 5; i++) pushEvent(b, { type: 'turn', hits: 0 });
    expect(bobsStats([b], 'a')).toMatchObject({ games: 1, best: -3, bestReached: 5 });
  });
});
