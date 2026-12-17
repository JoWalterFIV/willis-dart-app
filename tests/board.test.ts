import { describe, it, expect } from 'vitest';
import { segmentAt, aimPoint, BOARD_ORDER, polar, numberAtAngle } from '../src/core/board';
import { dartValue, S, D, T, SB, DB, MISS, isDouble } from '../src/core/dart';

describe('Dart-Werte', () => {
  it('berechnet Werte', () => {
    expect(dartValue(S(20))).toBe(20);
    expect(dartValue(D(20))).toBe(40);
    expect(dartValue(T(20))).toBe(60);
    expect(dartValue(SB)).toBe(25);
    expect(dartValue(DB)).toBe(50);
    expect(dartValue(MISS)).toBe(0);
  });
  it('Bull zählt als Double', () => {
    expect(isDouble(DB)).toBe(true);
    expect(isDouble(SB)).toBe(false);
    expect(isDouble(T(20))).toBe(false);
  });
});

describe('Board-Geometrie', () => {
  it('Reihenfolge Standard', () => {
    expect(BOARD_ORDER.join(',')).toBe('20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5');
  });
  it('Ringe', () => {
    expect(segmentAt(0, 0)).toEqual(DB);
    expect(segmentAt(0, 6)).toEqual(DB);
    expect(segmentAt(0, 10)).toEqual(SB);
    expect(segmentAt(0, 50)).toEqual(S(20));
    expect(segmentAt(0, 103)).toEqual(T(20));
    expect(segmentAt(0, 166)).toEqual(D(20));
    expect(segmentAt(0, 171)).toEqual(MISS);
    expect(segmentAt(0, -103)).toEqual(T(3));
    expect(segmentAt(103, 0)).toEqual(T(6));
    expect(segmentAt(-103, 0)).toEqual(T(11));
  });
  it('Segmentgrenzen', () => {
    expect(numberAtAngle(8.9)).toBe(20);
    expect(numberAtAngle(9.1)).toBe(1);
    expect(numberAtAngle(-8.9)).toBe(20);
    expect(numberAtAngle(-9.1)).toBe(5);
  });
  it('Zielpunkte liegen im Zielfeld', () => {
    for (const n of BOARD_ORDER) {
      for (const d of [S(n), D(n), T(n)]) {
        const p = aimPoint(d);
        expect(segmentAt(p.x, p.y)).toEqual(d);
      }
    }
    const b = aimPoint(SB);
    expect(segmentAt(b.x, b.y)).toEqual(SB);
    const p = polar(90, 103);
    expect(segmentAt(p.x, p.y)).toEqual(T(6));
  });
});
