import { describe, it, expect } from 'vitest';
import { replayX01, type X01Event, type X01Settings, DEFAULT_X01, x01Suggestion, x01LiveStats } from '../src/core/x01';
import { S, D, T, SB, DB, MISS, type Dart, dartLabel } from '../src/core/dart';

const dart = (d: Dart): X01Event => ({ type: 'dart', dart: d });
const darts = (...ds: Dart[]) => ds.map(dart);
const cfg = (o: Partial<X01Settings> = {}): X01Settings => ({ ...DEFAULT_X01, ...o });

describe('X01 Grundablauf', () => {
  it('zieht Punkte ab und wechselt nach 3 Pfeilen', () => {
    const s = replayX01(cfg(), ['a', 'b'], darts(T(20), T(20), T(20)));
    expect(s.players[0].remaining).toBe(321);
    expect(s.current).toBe(1);
    expect(s.turns[0].meta.scored).toBe(180);
  });
  it('Leg-Gewinn mit Double-Out', () => {
    const s = replayX01(cfg({ startScore: 40 }), ['a'], darts(D(20)));
    expect(s.finished).toBe(true);
    expect(s.winnerId).toBe('a');
    expect(s.turns[0].meta.checkout).toBe(true);
  });
  it('Bull als Abschluss-Double', () => {
    const s = replayX01(cfg({ startScore: 50 }), ['a'], darts(DB));
    expect(s.finished).toBe(true);
  });
});

describe('Bust', () => {
  it('Rest < 0 → Bust, Stand zurück auf Beginn der Aufnahme, Aufnahme beendet', () => {
    const s = replayX01(cfg({ startScore: 50 }), ['a', 'b'], darts(S(20), T(20)));
    expect(s.players[0].remaining).toBe(50);
    expect(s.turns[0].meta.bust).toBe(true);
    expect(s.turns[0].darts.length).toBe(2);
    expect(s.current).toBe(1);
  });
  it('Rest = 1 bei Double-Out → Bust', () => {
    const s = replayX01(cfg({ startScore: 41 }), ['a', 'b'], darts(S(20), S(20)));
    expect(s.players[0].remaining).toBe(41);
    expect(s.lastBust).toBe(true);
  });
  it('Rest = 0 ohne Double bei Double-Out → Bust', () => {
    const s = replayX01(cfg({ startScore: 40 }), ['a'], darts(S(20), S(20)));
    expect(s.players[0].remaining).toBe(40);
    expect(s.finished).toBe(false);
  });
  it('Rest = 0 mit Single-Bull bei Double-Out → Bust', () => {
    const s = replayX01(cfg({ startScore: 25 }), ['a'], darts(SB));
    expect(s.finished).toBe(false);
    expect(s.players[0].remaining).toBe(25);
  });
  it('Single-Out: Rest 1 ok, Abschluss mit Single', () => {
    let s = replayX01(cfg({ startScore: 21, outMode: 'single' }), ['a'], darts(S(20)));
    expect(s.players[0].remaining).toBe(1);
    s = replayX01(cfg({ startScore: 21, outMode: 'single' }), ['a'], darts(S(20), S(1)));
    expect(s.finished).toBe(true);
  });
  it('Master-Out: Triple beendet, Single nicht', () => {
    expect(replayX01(cfg({ startScore: 60, outMode: 'master' }), ['a'], darts(T(20))).finished).toBe(true);
    expect(replayX01(cfg({ startScore: 20, outMode: 'master' }), ['a'], darts(S(20))).finished).toBe(false);
    expect(replayX01(cfg({ startScore: 40, outMode: 'master' }), ['a'], darts(D(20))).finished).toBe(true);
  });
  it('Nach Bust geht es mit dem alten Stand weiter', () => {
    const s = replayX01(cfg({ startScore: 32 }), ['a'], darts(S(20), S(20), D(16)));
    expect(s.turns[0].meta.bust).toBe(true);
    expect(s.turns[1].meta.checkout).toBe(true);
    // Aufnahme 1: 20 → 12, 20 → Bust (Rest −8). Aufnahme 2: D16 → Checkout
    expect(s.finished).toBe(true);
  });
});

describe('Double-In', () => {
  it('Punkte zählen erst ab dem ersten Double, das Double zählt mit', () => {
    const s = replayX01(cfg({ doubleIn: true }), ['a'], darts(T(20), D(20), T(20)));
    expect(s.players[0].remaining).toBe(501 - 40 - 60);
    expect(s.players[0].isIn).toBe(true);
  });
  it('Ohne Double keine Punkte', () => {
    const s = replayX01(cfg({ doubleIn: true }), ['a'], darts(T(20), T(20), T(20)));
    expect(s.players[0].remaining).toBe(501);
    expect(s.players[0].isIn).toBe(false);
  });
  it('Bull zählt als Double-In', () => {
    const s = replayX01(cfg({ doubleIn: true }), ['a'], darts(DB, S(20), MISS));
    expect(s.players[0].remaining).toBe(431);
  });
  it('Kein Checkout-Vorschlag vor dem Double-In', () => {
    const s = replayX01(cfg({ doubleIn: true, startScore: 40 }), ['a'], []);
    expect(x01Suggestion(s)).toBeNull();
  });
});

describe('Legs, Sets, Anwurf', () => {
  it('First to 2 Legs, Anwurf wechselt', () => {
    const st = cfg({ startScore: 40, legsToWin: 2 });
    let s = replayX01(st, ['a', 'b'], darts(D(20)));
    expect(s.finished).toBe(false);
    expect(s.players[0].legsWon).toBe(1);
    expect(s.current).toBe(1); // b wirft Leg 2 an
    expect(s.players[0].remaining).toBe(40);
    s = replayX01(st, ['a', 'b'], darts(D(20), D(20)));
    expect(s.players[1].legsWon).toBe(1);
    expect(s.current).toBe(0);
    s = replayX01(st, ['a', 'b'], darts(D(20), D(20), D(20)));
    expect(s.finished).toBe(true);
    expect(s.winnerId).toBe('a');
  });
  it('Sets: Legs werden pro Set zurückgesetzt', () => {
    const st = cfg({ startScore: 40, legsToWin: 2, setsToWin: 2 });
    // a gewinnt 2 Legs (b wirft dazwischen daneben)
    const evs = darts(D(20), MISS, MISS, MISS, D(20));
    const s = replayX01(st, ['a', 'b'], evs);
    expect(s.players[0].setsWon).toBe(1);
    expect(s.players[0].legsWon).toBe(0);
    expect(s.finished).toBe(false);
  });
  it('Startspieler-Einstellung', () => {
    const s = replayX01(cfg({ startingPlayer: 1 }), ['a', 'b'], []);
    expect(s.current).toBe(1);
  });
});

describe('Aufnahme-Eingabe', () => {
  it('zieht Summe ab', () => {
    const s = replayX01(cfg(), ['a'], [{ type: 'visit', score: 100 }]);
    expect(s.players[0].remaining).toBe(401);
  });
  it('lehnt unmögliche Summen ab', () => {
    for (const v of [179, 178, 176, 175, 173, 172, 169, 166, 163, 181, -1]) {
      expect(() => replayX01(cfg(), ['a'], [{ type: 'visit', score: v }])).toThrow();
    }
  });
  it('Checkout mit Pfeilanzahl und Double-Prüfung', () => {
    let s = replayX01(cfg({ startScore: 100 }), ['a'], [{ type: 'visit', score: 100, darts: 2, lastDouble: true }]);
    expect(s.finished).toBe(true);
    expect(s.turns[0].meta.dartsThrown).toBe(2);
    s = replayX01(cfg({ startScore: 100 }), ['a'], [{ type: 'visit', score: 100, darts: 2, lastDouble: false }]);
    expect(s.finished).toBe(false);
    expect(s.turns[0].meta.bust).toBe(true);
    expect(() => replayX01(cfg({ startScore: 100 }), ['a'], [{ type: 'visit', score: 100, darts: 1, lastDouble: true }])).toThrow();
  });
  it('Bust bei Überwerfen', () => {
    const s = replayX01(cfg({ startScore: 50 }), ['a'], [{ type: 'visit', score: 60 }]);
    expect(s.players[0].remaining).toBe(50);
    expect(s.turns[0].meta.bust).toBe(true);
  });
});

describe('Undo per Replay', () => {
  it('über Aufnahme- und Leggrenzen', () => {
    const st = cfg({ startScore: 40, legsToWin: 2 });
    const evs = darts(S(20), S(10), MISS, D(5));
    const full = replayX01(st, ['a', 'b'], evs);
    expect(full.players[1].remaining).toBe(30);
    const undone = replayX01(st, ['a', 'b'], evs.slice(0, -1));
    expect(undone.current).toBe(1);
    expect(undone.players[1].remaining).toBe(40);
    const undone2 = replayX01(st, ['a', 'b'], evs.slice(0, -2));
    expect(undone2.current).toBe(0);
    expect(undone2.visitDarts.length).toBe(2);
  });
});

describe('Checkout-Vorschlag & Live-Statistik', () => {
  it('berücksichtigt verbleibende Pfeile', () => {
    let s = replayX01(cfg({ startScore: 170 }), ['a'], []);
    expect(x01Suggestion(s)!.map(dartLabel)).toEqual(['T20', 'T20', 'Bull']);
    s = replayX01(cfg({ startScore: 170 }), ['a'], darts(S(20)));
    // 150 mit 2 Pfeilen nicht möglich
    expect(x01Suggestion(s)).toBeNull();
  });
  it('Average', () => {
    const s = replayX01(cfg(), ['a'], darts(T(20), T(20), T(20), S(20), S(20), S(20)));
    expect(x01LiveStats(s, 'a').average).toBe(120);
    expect(x01LiveStats(s, 'a').dartsInLeg).toBe(6);
  });
  it('zählt Würfe aufs Doppel', () => {
    const s = replayX01(cfg({ startScore: 32 }), ['a'], darts(MISS, S(16), D(8)));
    expect(s.turns[0].meta.doubleAttempts).toBe(3);
    expect(s.turns[0].meta.checkout).toBe(true);
  });
});
