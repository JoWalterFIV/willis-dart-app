// KI-Gegner: Zielwahl + normalverteilte Streuung auf echter Board-Geometrie
import { type AILevel, type Dart, dartValue, type DoubleTarget, doubleTargetDart, hitsDoubleTarget, S, T, SB, DB, D } from './dart';
import { aimPoint, segmentAt } from './board';
import { checkoutRoute, type OutMode } from './checkout';
import { applyX01, initX01, type X01State, DEFAULT_X01 } from './x01';

export type Rng = () => number;

/** Streuung σ (mm) je Stärke – per Simulation kalibriert (siehe tests/ai.test.ts). */
export const AI_SIGMA: Record<AILevel, number> = { 1: 28, 2: 18, 3: 13, 4: 10, 5: 7.6 };

export const AI_TARGET_AVERAGE: Record<AILevel, number> = { 1: 30, 2: 45, 3: 60, 4: 75, 5: 90 };

/** Deterministischer Zufallsgenerator (Mulberry32) für Tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: Rng): number {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Wirft auf ein Zielfeld; liefert das tatsächlich getroffene Segment. */
export function throwAt(target: Dart, sigma: number, rng: Rng = Math.random): Dart {
  const p = aimPoint(target);
  return segmentAt(p.x + gaussian(rng) * sigma, p.y + gaussian(rng) * sigma);
}

const BOGEY = new Set([169, 168, 166, 165, 163, 162, 159]);
const GOOD_DOUBLES = new Set([40, 32, 16]);

/** Bewertung eines Rests für die nächste Aufnahme (kleiner = besser). */
function leftoverScore(L: number, mode: OutMode): number {
  if (mode !== 'single' && L < 2) return 1000;
  if (L < 0) return 1000;
  if (L === 0) return 1000; // Setup soll nicht „aus Versehen" checken – das deckt checkoutRoute ab
  const r = checkoutRoute(L, 3, mode);
  if (!r) return 10 + Math.abs(L - 100) / 50;
  let sc = r.length * 2;
  const last = r[r.length - 1];
  if (r.length === 1 && GOOD_DOUBLES.has(dartValue(last))) sc -= 0.5;
  if (last.ring === 'DB') sc += 1;
  return sc;
}

const SETUP_CANDIDATES: Dart[] = [
  ...Array.from({ length: 20 }, (_, i) => S(i + 1)),
  ...Array.from({ length: 20 }, (_, i) => T(i + 1)),
  SB,
];

/** Zielwahl im X01. */
export function chooseX01Target(rem: number, dartsLeft: number, mode: OutMode, isIn: boolean): Dart {
  if (!isIn) return D(20);
  const route = checkoutRoute(rem, dartsLeft, mode);
  if (route) return route[0];
  if (rem > 170) {
    if (BOGEY.has(rem - 60) && !BOGEY.has(rem - 57)) return T(19);
    return T(20);
  }
  // Setup-Wurf: Rest so stellen, dass ein gutes Double bleibt
  let best: Dart = T(20);
  let bestScore = Infinity;
  for (const c of SETUP_CANDIDATES) {
    const L = rem - dartValue(c);
    let sc = leftoverScore(L, mode);
    if (c.ring === 'T') sc += 0.6; // Single ist sicherer
    if (c.ring === 'SB') sc += 0.8;
    if (sc < bestScore - 1e-9) {
      bestScore = sc;
      best = c;
    }
  }
  return best;
}

export function aiX01Dart(s: X01State, level: AILevel, rng: Rng = Math.random): Dart {
  const p = s.players[s.current];
  const target = chooseX01Target(p.remaining, 3 - s.visitDarts.length, s.settings.outMode, p.isIn);
  return throwAt(target, AI_SIGMA[level], rng);
}

/** KI wirft auf ein vorgegebenes Doppel (Double-Round / Bob's 27). */
export function aiDoubleDart(target: DoubleTarget, level: AILevel, sbCounts = false, rng: Rng = Math.random): { dart: Dart; hit: boolean } {
  const dart = throwAt(doubleTargetDart(target), AI_SIGMA[level], rng);
  return { dart, hit: hitsDoubleTarget(dart, target, sbCounts) };
}

/** Simuliert Einzelspieler-Legs 501 Double-Out und liefert den 3-Dart-Average. */
export function simulateAverage(sigma: number, legs: number, rng: Rng): number {
  let pts = 0, darts = 0;
  for (let l = 0; l < legs; l++) {
    const s = initX01({ ...DEFAULT_X01 }, ['ai']);
    let guard = 0;
    while (!s.finished && guard++ < 600) {
      const p = s.players[0];
      const target = chooseX01Target(p.remaining, 3 - s.visitDarts.length, 'double', p.isIn);
      applyX01(s, { type: 'dart', dart: throwAt(target, sigma, rng) });
    }
    for (const t of s.turns) {
      pts += t.meta.scored;
      darts += t.meta.dartsThrown;
    }
  }
  return (pts / darts) * 3;
}

export { DB };
