import { describe, it, expect } from 'vitest';
import { checkoutRoute, canCheckout, isValidVisitScore } from '../src/core/checkout';
import { dartLabel, dartValue } from '../src/core/dart';

const route = (rem: number, darts = 3, mode: 'single' | 'double' | 'master' = 'double') =>
  checkoutRoute(rem, darts, mode)?.map(dartLabel) ?? null;

describe('Checkout', () => {
  it('gängige Wege', () => {
    expect(route(170)).toEqual(['T20', 'T20', 'Bull']);
    expect(route(167)).toEqual(['T20', 'T19', 'Bull']);
    expect(route(160)).toEqual(['T20', 'T20', 'D20']);
    expect(route(100)).toEqual(['T20', 'D20']);
    expect(route(32)).toEqual(['D16']);
    expect(route(40)).toEqual(['D20']);
    expect(route(50)).toEqual(['Bull']);
    expect(route(36)).toEqual(['D18']);
    expect(route(60)).toEqual(['20', 'D20']);
    expect(route(41)).toEqual(['9', 'D16']);
    expect(route(76)).toEqual(['T20', 'D8']);
    expect(route(81)).toEqual(['T19', 'D12']);
  });
  it('Bogey-Zahlen ohne Checkout', () => {
    for (const r of [169, 168, 166, 165, 163, 162, 159]) expect(canCheckout(r, 3)).toBe(false);
    expect(canCheckout(171, 3)).toBe(false);
    expect(canCheckout(1, 3)).toBe(false);
  });
  it('jeder Rest 2–170 außer Bogeys ist mit 3 Pfeilen checkbar und Weg stimmt', () => {
    const bogey = new Set([169, 168, 166, 165, 163, 162, 159]);
    for (let r = 2; r <= 170; r++) {
      const rt = checkoutRoute(r, 3);
      if (bogey.has(r)) {
        expect(rt).toBeNull();
        continue;
      }
      expect(rt, `Rest ${r}`).not.toBeNull();
      expect(rt!.reduce((a, d) => a + dartValue(d), 0)).toBe(r);
      const last = rt![rt!.length - 1];
      expect(last.ring === 'D' || last.ring === 'DB').toBe(true);
    }
  });
  it('verbleibende Pfeile', () => {
    expect(route(100, 1)).toBeNull();
    expect(route(100, 2)).toEqual(['T20', 'D20']);
    expect(route(110, 2)).toEqual(['T20', 'Bull']);
  });
  it('ohne Double-Out', () => {
    expect(route(60, 3, 'single')).toEqual(['T20']);
    expect(route(180, 3, 'single')).toEqual(['T20', 'T20', 'T20']);
    expect(route(3, 1, 'single')).toEqual(['3']);
    expect(route(57, 1, 'master')).toEqual(['T19']);
  });
  it('Aufnahmesummen', () => {
    for (const v of [179, 178, 176, 175, 173, 172, 169, 166, 163]) expect(isValidVisitScore(v)).toBe(false);
    for (const v of [0, 1, 26, 100, 140, 171, 174, 177, 180]) expect(isValidVisitScore(v)).toBe(true);
  });
});
