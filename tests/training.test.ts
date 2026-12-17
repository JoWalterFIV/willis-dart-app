import { describe, it, expect } from 'vitest';
import { doubleRoundTargets, replayDoubleRound, DEFAULT_DOUBLE_ROUND, drCurrentTarget, type DoubleRoundEvent } from '../src/core/doubleRound';
import { replayBobs27, bobsMaxScore, DEFAULT_BOBS27, type Bobs27Event, bobsCurrentTarget } from '../src/core/bobs27';
import { doubleTargetLabel } from '../src/core/dart';

describe('Double-Round', () => {
  it('Zieltabelle entspricht der Spezifikation', () => {
    const expected = [
      ['D20', 'D10', 'D5'],
      ['D18', 'D9', 'Bull'],
      ['D16', 'D8', 'D4'],
      ['D14', 'D7', 'Bull'],
      ['D12', 'D6', 'D3'],
      ['D10', 'D5', 'Bull'],
      ['D8', 'D4', 'D2'],
      ['D6', 'D3', 'Bull'],
      ['D4', 'D2', 'D1'],
      ['D2', 'D1', 'Bull'],
    ];
    expect(doubleRoundTargets().map((r) => r.map(doubleTargetLabel))).toEqual(expected);
  });
  it('30 Pfeile, 1 Punkt pro Treffer, max 30', () => {
    const all: DoubleRoundEvent[] = Array.from({ length: 30 }, () => ({ hit: true }));
    const s = replayDoubleRound(DEFAULT_DOUBLE_ROUND, ['a'], all);
    expect(s.finished).toBe(true);
    expect(s.players[0].score).toBe(30);
    expect(() => replayDoubleRound(DEFAULT_DOUBLE_ROUND, ['a'], [...all, { hit: true }])).toThrow();
  });
  it('Mehrspieler: reihum je eine Runde', () => {
    const evs: DoubleRoundEvent[] = [{ hit: true }, { hit: false }, { hit: true }];
    const s = replayDoubleRound(DEFAULT_DOUBLE_ROUND, ['a', 'b'], evs);
    expect(s.current).toBe(1);
    expect(s.round).toBe(0);
    expect(drCurrentTarget(s)).toBe(20);
    expect(s.players[0].score).toBe(2);
  });
  it('Undo über Rundengrenzen', () => {
    const evs: DoubleRoundEvent[] = Array.from({ length: 4 }, () => ({ hit: true }));
    const s = replayDoubleRound(DEFAULT_DOUBLE_ROUND, ['a'], evs.slice(0, 3));
    expect(s.round).toBe(1);
    const u = replayDoubleRound(DEFAULT_DOUBLE_ROUND, ['a'], evs.slice(0, 2));
    expect(u.round).toBe(0);
    expect(u.dartInRound).toBe(2);
  });
});

describe("Bob's 27", () => {
  const turn = (hits: number): Bobs27Event => ({ type: 'turn', hits });
  it('Maximalwerte', () => {
    expect(bobsMaxScore(true)).toBe(1437);
    expect(bobsMaxScore(false)).toBe(1287);
    const s = replayBobs27(DEFAULT_BOBS27, ['a'], Array.from({ length: 21 }, () => turn(3)));
    expect(s.finished).toBe(true);
    expect(s.players[0].score).toBe(1437);
    const s2 = replayBobs27({ ...DEFAULT_BOBS27, withBull: false }, ['a'], Array.from({ length: 20 }, () => turn(3)));
    expect(s2.players[0].score).toBe(1287);
    expect(s2.finished).toBe(true);
  });
  it('Treffer +Wert, kein Treffer −Wert', () => {
    let s = replayBobs27(DEFAULT_BOBS27, ['a'], [turn(2)]);
    expect(s.players[0].score).toBe(31);
    s = replayBobs27(DEFAULT_BOBS27, ['a'], [turn(0)]);
    expect(s.players[0].score).toBe(25);
  });
  it('Ausscheiden bei ≤ 0', () => {
    // 27 −2 −4 −6 −8 = 7, −10 = −3 → raus
    const s = replayBobs27(DEFAULT_BOBS27, ['a'], [turn(0), turn(0), turn(0), turn(0), turn(0)]);
    expect(s.players[0].score).toBe(-3);
    expect(s.players[0].eliminated).toBe(true);
    expect(s.finished).toBe(true);
    // Positiver Stand bleibt im Spiel: 27 −2 −4 −6 = 15, +8 = 23, −10 = 13
    const z = replayBobs27(DEFAULT_BOBS27, ['a'], [turn(0), turn(0), turn(0), turn(1), turn(0)]);
    expect(z.players[0].score).toBe(13);
    expect(z.players[0].eliminated).toBe(false);
  });
  it('„Weiterspielen trotz Minus"', () => {
    const evs = [turn(0), turn(0), turn(0), turn(0), turn(0)]; // −3
    const s = replayBobs27({ ...DEFAULT_BOBS27, continueNegative: true }, ['a'], evs);
    expect(s.players[0].eliminated).toBe(false);
    expect(s.finished).toBe(false);
    expect(bobsCurrentTarget(s)).toBe(6);
  });
  it('Stand ist immer ungerade (Start 27, alle Deltas gerade) – exakt 0 also nie möglich, ≤ 0 heißt < 0', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 48271) % 2147483647) % 4);
    for (let g = 0; g < 50; g++) {
      const evs = Array.from({ length: 21 }, () => turn(rnd()));
      const s = replayBobs27({ ...DEFAULT_BOBS27, continueNegative: true }, ['a'], evs);
      for (const h of s.players[0].history) expect(Math.abs(h % 2)).toBe(1);
    }
  });
  it('Ausgeschiedene Spieler werden übersprungen', () => {
    // a scheidet nach D5 aus, b spielt weiter
    const evs: Bobs27Event[] = [];
    for (let i = 0; i < 5; i++) evs.push(turn(0), turn(1));
    const s = replayBobs27(DEFAULT_BOBS27, ['a', 'b'], evs);
    expect(s.players[0].eliminated).toBe(true);
    expect(s.current).toBe(1);
    const s2 = replayBobs27(DEFAULT_BOBS27, ['a', 'b'], [...evs, turn(1)]);
    expect(s2.current).toBe(1);
    expect(bobsCurrentTarget(s2)).toBe(7);
  });
  it('Pfeilweise Eingabe und Undo über Zielgrenzen', () => {
    const evs: Bobs27Event[] = [
      { type: 'dart', hit: true }, { type: 'dart', hit: false }, { type: 'dart', hit: true },
      { type: 'dart', hit: false },
    ];
    const s = replayBobs27(DEFAULT_BOBS27, ['a'], evs);
    expect(s.players[0].score).toBe(31);
    expect(s.pending.length).toBe(1);
    const u = replayBobs27(DEFAULT_BOBS27, ['a'], evs.slice(0, 2));
    expect(u.players[0].score).toBe(27);
    expect(bobsCurrentTarget(u)).toBe(1);
  });
});
