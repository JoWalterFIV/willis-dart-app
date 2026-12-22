import { describe, it, expect } from 'vitest';
import { applyCricket, initCricket, replayCricket, cricketHit, isDead, markSymbol, cricketMPR, type CricketEvent, type CricketSettings } from '../src/core/cricket';
import { newRecord, pushEvent, undo, computeState } from '../src/core/engine';
import { S, D, T, SB, DB, MISS, type Dart } from '../src/core/dart';
import { chooseCricketField, simulateCricketMPR } from '../src/core/cricketAI';
import { seededRng } from '../src/core/ai';
import { cricketStats } from '../src/core/stats';
import { AI_LEVELS } from '../src/core/dart';

const std: CricketSettings = { variant: 'standard', legs: 1, startingPlayer: 0 };
const dart = (d: Dart): CricketEvent => ({ type: 'dart', dart: d });
const M = dart(MISS);
/** Eine Aufnahme mit bis zu 3 Pfeilen (Rest Miss). */
const visit = (...ds: Dart[]): CricketEvent[] => [...ds, MISS, MISS, MISS].slice(0, 3).map(dart);
/** Aktiver Spieler schließt alles in 2⅔ Aufnahmen, Gegner (opp Aufnahmen dazwischen) treffen nichts. */
const closeAll = (opp = 1): CricketEvent[] => [
  ...visit(T(20), T(19), T(18)), ...Array.from({ length: opp }, () => visit()).flat(),
  ...visit(T(17), T(16), T(15)), ...Array.from({ length: opp }, () => visit()).flat(),
  dart(DB), dart(SB),
];

describe('Cricket – Marks und Schließen', () => {
  it('Single = 1, Double = 2, Triple = 3; 25 = 1 Mark, Bull (50) = 2 Marks; 1–14 zählen nicht', () => {
    expect(cricketHit(S(20))).toEqual({ field: 20, marks: 1 });
    expect(cricketHit(D(15))).toEqual({ field: 15, marks: 2 });
    expect(cricketHit(T(17))).toEqual({ field: 17, marks: 3 });
    expect(cricketHit(SB)).toEqual({ field: 25, marks: 1 });
    expect(cricketHit(DB)).toEqual({ field: 25, marks: 2 });
    expect(cricketHit(T(14))).toEqual({ field: null, marks: 0 });
    expect(cricketHit(MISS)).toEqual({ field: null, marks: 0 });
  });

  it('Bull schließen: 25 + Bull = 3 Marks', () => {
    const s = replayCricket(std, ['a', 'b'], visit(SB, DB));
    expect(s.players[0].marks[25]).toBe(3);
  });

  it('Symbole / X Ⓧ', () => {
    expect([0, 1, 2, 3].map(markSymbol)).toEqual(['', '/', 'X', 'Ⓧ']);
  });
});

describe('Cricket – Punkte', () => {
  it('Beispiel: A hat die 20 mit 2 Marks, wirft T20 → schließt + 40 Punkte, solange B die 20 offen hat', () => {
    const s = replayCricket(std, ['a', 'b'], [...visit(D(20)), ...visit(), dart(T(20))]);
    expect(s.players[0].marks[20]).toBe(3);
    expect(s.players[0].points).toBe(40);
  });

  it('keine Punkte, wenn alle Gegner das Feld geschlossen haben (totes Feld)', () => {
    const s = replayCricket(std, ['a', 'b'], [...visit(T(20)), ...visit(T(20)), dart(T(20))]);
    expect(isDead(s, 20)).toBe(true);
    expect(s.players[0].points).toBe(0);
    expect(s.players[1].points).toBe(0);
  });

  it('Bull-Punkte = 25 pro Mark', () => {
    const s = replayCricket(std, ['a', 'b'], [...visit(DB, DB)]);
    expect(s.players[0].marks[25]).toBe(3);
    expect(s.players[0].points).toBe(25);
  });

  it('tote Felder zählen nichts, auch nicht für die MPR', () => {
    const s = replayCricket(std, ['a', 'b'], [...visit(T(20)), ...visit(T(20)), ...visit(T(20), T(20), T(20))]);
    expect(s.players[0].points).toBe(0);
    expect(s.turns[2].meta.marks).toBe(0);
    expect(s.turns[2].meta.rawMarks).toBe(9);
  });

  it('Ohne Punkte: überzählige Marks bringen nichts', () => {
    const s = replayCricket({ ...std, variant: 'noscore' }, ['a', 'b'], visit(T(20), T(20)));
    expect(s.players[0].points).toBe(0);
  });
});

describe('Cricket – Sieg', () => {
  it('alles geschlossen und mindestens gleich viele Punkte → gewonnen', () => {
    const s = replayCricket(std, ['a', 'b'], [
      ...visit(T(20), T(19), T(18)), ...visit(),
      ...visit(T(17), T(16), T(15)), ...visit(),
      dart(DB), dart(SB),
    ]);
    expect(s.finished).toBe(true);
    expect(s.winnerId).toBe('a');
  });

  it('alles geschlossen, aber zurückliegend → weiterspielen, bis vorne', () => {
    // B holt sich Punkte auf der 15, A schließt danach alles, liegt aber hinten
    const ev: CricketEvent[] = [
      ...visit(), ...visit(T(15), T(15)), // B: 15 zu + 45
      ...visit(T(20), T(19), T(18)), ...visit(),
      ...visit(T(17), T(16), T(15)), ...visit(),
      dart(DB), dart(SB), // A schließt Bull → alles zu, 0 < 45
    ];
    let s = replayCricket(std, ['a', 'b'], ev);
    expect(s.finished).toBe(false);
    expect(s.players[0].points).toBe(0);
    expect(s.players[1].points).toBe(45);
    // A punktet weiter auf 19 (B offen): T19 = 57 → vorne → gewonnen
    s = replayCricket(std, ['a', 'b'], [...ev, dart(T(19))]);
    expect(s.players[0].points).toBe(57);
    expect(s.finished).toBe(true);
    expect(s.winnerId).toBe('a');
  });

  it('bei Gleichstand gewinnt, wer zuerst alles schließt', () => {
    const s = replayCricket(std, ['a', 'b'], closeAll());
    expect(s.finished).toBe(true); // SB schließt Bull, 0 : 0
    expect(s.winnerId).toBe('a');
  });

  it('Legs „First to N", Anwurf wechselt', () => {
    let s = replayCricket({ ...std, legs: 2 }, ['a', 'b'], closeAll());
    expect(s.finished).toBe(false);
    expect(s.players[0].legsWon).toBe(1);
    expect(s.current).toBe(1); // B wirft im 2. Leg an
    expect(s.players[0].marks[20]).toBe(0);
    s = replayCricket({ ...std, legs: 2 }, ['a', 'b'], [...closeAll(), ...closeAll()]);
    expect(s.finished).toBe(false); // 1 : 1
    expect(s.legWinners).toEqual(['a', 'b']);
    expect(s.current).toBe(0); // 3. Leg: A wirft wieder an
    s = replayCricket({ ...std, legs: 2 }, ['a', 'b'], [...closeAll(), ...closeAll(), ...closeAll()]);
    expect(s.finished).toBe(true);
    expect(s.winnerId).toBe('a');
  });
});

describe('Cricket – Cut-Throat', () => {
  it('überzählige Punkte gehen an alle Gegner, die das Feld offen haben', () => {
    const s = replayCricket({ ...std, variant: 'cutthroat' }, ['a', 'b', 'c'], [
      ...visit(), ...visit(), ...visit(T(20)), // C schließt 20
      dart(T(20)), dart(S(20)), // A: schließt + 1 überzählig → B bekommt 20, C nicht (zu)
    ]);
    expect(s.players[0].points).toBe(0);
    expect(s.players[1].points).toBe(20);
    expect(s.players[2].points).toBe(0);
  });

  it('wer alles zu hat und die wenigsten Punkte, gewinnt', () => {
    const ct = { ...std, variant: 'cutthroat' as const };
    // B bekommt Punkte von A; A schließt alles mit 0 Punkten → gewinnt
    const s = replayCricket(ct, ['a', 'b'], [...visit(T(20), S(20)), ...visit(), ...visit(T(19), T(18), T(17)), ...visit(), dart(T(16)), dart(T(15)), dart(DB), ...visit(), dart(SB)]);
    expect(s.players[1].points).toBe(20);
    expect(s.finished).toBe(true);
    expect(s.winnerId).toBe('a');
  });

  it('alles zu, aber mehr Punkte als ein Gegner → kein Sieg', () => {
    const ct = { ...std, variant: 'cutthroat' as const };
    // B schenkt A Punkte, danach schließt A alles – liegt aber mit 60 vorne (schlecht) → weiter
    const s = replayCricket(ct, ['a', 'b'], [...visit(), ...visit(T(20), T(20)), ...visit(T(20), T(19), T(18)), ...visit(), ...visit(T(17), T(16), T(15)), ...visit(), dart(DB), dart(SB)]);
    expect(s.players[0].points).toBe(60);
    expect(s.finished).toBe(false);
  });
});

describe('Cricket – Eingabe, Undo, MPR', () => {
  it('„Andere Zahl" zählt wie Miss, wird aber vermerkt; „Aufnahme beenden" füllt mit Miss', () => {
    const s = initCricket(std, ['a', 'b']);
    applyCricket(s, { type: 'dart', dart: MISS, other: true });
    applyCricket(s, { type: 'endVisit' });
    expect(s.turns[0].darts.length).toBe(3);
    expect(s.turns[0].meta.other).toBe(1);
    expect(s.current).toBe(1);
    expect(() => applyCricket(s, { type: 'endVisit' })).toThrow();
  });

  it('Undo über Aufnahmegrenzen, Feld wird wieder „lebendig"', () => {
    const g = newRecord('c1', 'cricket', std, ['a', 'b']);
    for (const ev of [...visit(T(20)), dart(T(20))]) pushEvent(g, ev); // A schließt 20, B schließt 20 → tot
    let st = computeState(g);
    if (st.mode !== 'cricket') throw new Error();
    expect(isDead(st.s, 20)).toBe(true);
    undo(g); // B-Pfeil zurück → 20 wieder lebendig
    st = computeState(g);
    if (st.mode !== 'cricket') throw new Error();
    expect(isDead(st.s, 20)).toBe(false);
    expect(st.s.current).toBe(1);
    undo(g); undo(g); // zurück in die Aufnahme von A (über die Aufnahmegrenze)
    st = computeState(g);
    if (st.mode !== 'cricket') throw new Error();
    expect(st.s.current).toBe(0);
    expect(st.s.visitDarts.length).toBe(1);
    expect(st.s.players[0].marks[20]).toBe(3);
    // A wirft weiter T20: B hat die 20 offen → A punktet
    pushEvent(g, dart(T(20)));
    st = computeState(g);
    if (st.mode !== 'cricket') throw new Error();
    expect(st.s.players[0].points).toBe(60);
  });

  it('MPR: Marks pro 3 Pfeile', () => {
    const s = replayCricket(std, ['a', 'b'], [...visit(T(20), S(19), MISS), ...visit(), ...visit(D(18))]);
    expect(cricketMPR(s, 'a')).toBeCloseTo(((3 + 1 + 2) / 6) * 3);
  });

  it('ungültig nach Spielende', () => {
    const s = replayCricket({ ...std, variant: 'noscore' }, ['a'], closeAll(0));
    expect(s.finished).toBe(true);
    expect(() => applyCricket(s, M as CricketEvent)).toThrow();
  });
});


describe('Cricket-KI', () => {
  it('Strategie: höchstes offenes Feld, Verteidigung, Punkte holen wenn hinten', () => {
    // Start: höchstes offenes Feld
    expect(chooseCricketField(initCricket(std, ['a', 'b']))).toBe(20);
    // B hat 18 geschlossen → A verteidigt (18 statt 20)
    let s = replayCricket(std, ['a', 'b'], [...visit(), ...visit(T(18))]);
    expect(chooseCricketField(s)).toBe(18);
    // A hat 20 zu, B hat 20 offen und liegt vorne → A punktet auf 20
    s = replayCricket(std, ['a', 'b'], [...visit(T(20)), ...visit(T(19), T(19))]); // B: 19 zu + 57
    expect(chooseCricketField(s)).toBe(20);
  });

  it('MPR steigt mit der Stufe (Simulation, fester Seed)', () => {
    const mpr = AI_LEVELS.map((l) => simulateCricketMPR(l, 40, seededRng(600 + l)));
    for (let i = 1; i < mpr.length; i++) expect(mpr[i]).toBeGreaterThan(mpr[i - 1]);
    expect(mpr[0]).toBeLessThan(0.7);
    expect(mpr[9]).toBeGreaterThan(3);
  });
});

describe('Cricket-Statistik', () => {
  it('MPR, Siege je Variante, Felder, Triples, 9-Mark-Runden und White Horse', () => {
    const g = newRecord('c', 'cricket', std, ['a', 'b']);
    // A: T20 T19 T18 = 9 Marks und White Horse; B: T20 T20 T20 (20 schließt, 6 überzählig, A hat zu → 0)
    for (const ev of [...visit(T(20), T(19), T(18)), ...visit(T(20), T(20), T(20)), ...visit(T(17), T(16), T(15)), ...visit(), dart(DB), dart(SB)]) pushEvent(g, ev);
    g.finishedAt = Date.now();
    const a = cricketStats([g], 'a');
    expect(a.games).toBe(1);
    expect(a.byVariant.standard).toEqual({ wins: 1, losses: 0 });
    expect(a.nineMarks).toBe(2);
    expect(a.whiteHorses).toBe(2);
    expect(a.highestRound).toBe(9);
    expect(a.fieldHits.find((f) => f.field === 25)!.hits).toBe(2);
    expect(a.tripleRate).toBeCloseTo(6 / 8);
    expect(a.mpr).toBeCloseTo((21 / 8) * 3);
    const b = cricketStats([g], 'b');
    expect(b.byVariant.standard).toEqual({ wins: 0, losses: 1 });
    expect(b.nineMarks).toBe(0); // Dreimal T20: 3 zählende Marks, kein White Horse
    expect(b.whiteHorses).toBe(0);
    expect(b.highestRound).toBe(3);
  });
});
