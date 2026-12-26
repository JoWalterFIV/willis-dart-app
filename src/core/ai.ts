// KI-Gegner: Zielwahl + normalverteilte Streuung (x/y getrennt) auf echter Board-Geometrie
import { type AILevel, AI_LEVELS, type Dart, dartValue, type DoubleTarget, doubleTargetDart, hitsDoubleTarget, isDouble, S, T, SB, DB, D } from './dart';
import { aimPoint, segmentAt } from './board';
import { checkoutRoute, type OutMode } from './checkout';
import { applyX01, countedDarts, initX01, DEFAULT_X01, type X01State } from './x01';
import { resolveThrow, type DartPose } from './dartPhysics';

export type Rng = () => number;

export interface AIProfile {
  name: string;
  /** Zielwerte (Average maßgeblich, Rest Richtwerte). */
  targetAverage: number;
  targetDoubleRate: number;
  targetDartsPerLeg: number;
  /** Ziel-MPR im Cricket (Richtwert). */
  targetMPR: number;
  /** Streuung beim Scoring, horizontal (mm); aufs Doppel × DOUBLE_SPREAD; vertikal = sigma × SIGMA_Y_FACTOR. Per Simulation kalibriert (npm run ai:calibrate). */
  sigma: number;
  /** Streuung im Cricket (gleiches Modell, separat auf die Ziel-MPR kalibriert). */
  cricketSigma: number;
  /**
   * Spielweise im X01: 'pro' = optimale Checkout-Wege und Stellwürfe;
   * 'beginner' = Kneipen-Logik (auf die 20, ab ~60 Rest einfache Singles auf einen geraden Rest, kein Bull-Finish).
   */
  style: 'pro' | 'beginner';
  /** Scoring-Ziel bei style 'beginner': dicke Single-20 oder Triple-20. */
  scoring: 'S20' | 'T20';
  /** Seitliche Neigung der steckenden Pfeile (max. Grad) – Wurfbild für die Animation. */
  tilt: number;
  /**
   * Strategiefehler pro Pfeil (sinkt mit der Stufe): ungünstigeres, aber sinnvolles Ziel.
   * Cricket: anderes nützliches Feld; X01 (nur 'pro'): im Finish verrechnet.
   */
  mistakes: number;
  /** X01 (nur 'pro'): über diesem Rest stur auf die T20 scoren – kein Stellen, keine Rechenfehler. */
  scoreAbove?: number;
}

/** Vertikale Streuung ist bei echten Spielern etwas größer. */
export const SIGMA_Y_FACTOR = 1.2;
/**
 * Druck beim Wurf aufs Doppel (X01, Double-Round, Bob's 27): Streuung größer als beim Scoring.
 * Cricket ist nicht betroffen (eigenes σ). Bei Änderung σ neu kalibrieren.
 */
export const DOUBLE_SPREAD = 1.25;
/** Formschwankung pro Aufnahme: σ wird mit exp(N(0, FORM_SPREAD)) multipliziert. */
export const FORM_SPREAD = 0.12;

// prettier-ignore
export const AI_PROFILES: Record<AILevel, AIProfile> = {
  1:  { name: 'Anfänger', targetAverage: 15, targetDoubleRate: 0.03, targetDartsPerLeg: 100, targetMPR: 0.4, sigma: 34.2, cricketSigma: 78.9, style: 'beginner', scoring: 'S20', tilt: 36, mistakes: 0.3 },
  2:  { name: 'Gelegenheit', targetAverage: 20, targetDoubleRate: 0.04, targetDartsPerLeg: 75, targetMPR: 0.6, sigma: 28.2, cricketSigma: 58, style: 'beginner', scoring: 'S20', tilt: 30, mistakes: 0.27 },
  3:  { name: 'Kneipe', targetAverage: 26, targetDoubleRate: 0.06, targetDartsPerLeg: 58, targetMPR: 0.9, sigma: 23.5, cricketSigma: 39.2, style: 'beginner', scoring: 'T20', tilt: 24, mistakes: 0.24 },
  4:  { name: 'Hobby', targetAverage: 33, targetDoubleRate: 0.09, targetDartsPerLeg: 46, targetMPR: 1.2, sigma: 19.1, cricketSigma: 29.7, style: 'pro', scoring: 'T20', tilt: 18, mistakes: 0.2, scoreAbove: 100 },
  5:  { name: 'Vereinsneuling', targetAverage: 40, targetDoubleRate: 0.13, targetDartsPerLeg: 38, targetMPR: 1.5, sigma: 16.4, cricketSigma: 23.7, style: 'pro', scoring: 'T20', tilt: 14, mistakes: 0.16, scoreAbove: 100 },
  6:  { name: 'Vereinsspieler', targetAverage: 50, targetDoubleRate: 0.18, targetDartsPerLeg: 30, targetMPR: 1.9, sigma: 13.3, cricketSigma: 19.0, style: 'pro', scoring: 'T20', tilt: 11, mistakes: 0.12, scoreAbove: 100 },
  7:  { name: 'Liga', targetAverage: 60, targetDoubleRate: 0.23, targetDartsPerLeg: 25, targetMPR: 2.3, sigma: 10.9, cricketSigma: 16.0, style: 'pro', scoring: 'T20', tilt: 8, mistakes: 0.09 },
  8:  { name: 'Stark', targetAverage: 70, targetDoubleRate: 0.28, targetDartsPerLeg: 21, targetMPR: 2.7, sigma: 8.9, cricketSigma: 13.5, style: 'pro', scoring: 'T20', tilt: 6, mistakes: 0.06 },
  9:  { name: 'Sehr stark', targetAverage: 85, targetDoubleRate: 0.35, targetDartsPerLeg: 18, targetMPR: 3.1, sigma: 6.7, cricketSigma: 11.7, style: 'pro', scoring: 'T20', tilt: 5, mistakes: 0.04 },
  10: { name: 'Profi', targetAverage: 100, targetDoubleRate: 0.42, targetDartsPerLeg: 15, targetMPR: 3.5, sigma: 5.0, cricketSigma: 10.3, style: 'pro', scoring: 'T20', tilt: 3, mistakes: 0.02 },
};

/** Abbildung der alten Skala (1–5, Ø 30/45/60/75/90) auf die neue. */
export const LEGACY_LEVEL_MAP: Record<number, AILevel> = { 1: 4, 2: 6, 3: 7, 4: 8, 5: 9 };

export function aiLevelLabel(level: AILevel): string {
  const p = AI_PROFILES[level];
  return `Stufe ${level} – ${p.name} (Ø ~${p.targetAverage})`;
}

/** Stufe, deren Average knapp unter dem gegebenen liegt (für „Wie ich"). */
export function levelBelowAverage(avg: number): AILevel {
  let best: AILevel = 1;
  for (const l of AI_LEVELS) if (AI_PROFILES[l].targetAverage <= avg) best = l;
  return best;
}

export function clampLevel(n: number): AILevel {
  return Math.min(10, Math.max(1, Math.round(n))) as AILevel;
}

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

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function gaussian(rng: Rng): number {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Formfaktor einer Aufnahme (Multiplikator auf σ), aus Zufallszahl. */
export function drawForm(rng: Rng): number {
  return Math.exp(FORM_SPREAD * gaussian(rng));
}

/** Deterministischer Formfaktor für eine Aufnahme (gleich für alle Pfeile der Aufnahme, Undo-fest). */
export function visitForm(key: string): number {
  return drawForm(seededRng(hashString(key)));
}

/** Ein KI-Wurf mit Zielpunkt und tatsächlichem Landepunkt (mm, y nach oben) – für die Animation. */
export interface Shot {
  target: Dart;
  dart: Dart;
  aim: { x: number; y: number };
  x: number;
  y: number;
}

/** Wirft auf ein Zielfeld; liefert Landepunkt und getroffenes Segment. */
export function throwShot(target: Dart, sigma: number, rng: Rng = Math.random): Shot {
  const aim = aimPoint(target);
  const x = aim.x + gaussian(rng) * sigma;
  const y = aim.y + gaussian(rng) * sigma * SIGMA_Y_FACTOR;
  return { target, dart: segmentAt(x, y), aim, x, y };
}

/** Wirft auf ein Zielfeld; liefert das tatsächlich getroffene Segment. */
export function throwAt(target: Dart, sigma: number, rng: Rng = Math.random): Dart {
  return throwShot(target, sigma, rng).dart;
}

/** Streuung für ein Ziel: aufs Doppel (inkl. Bull) größer als beim Scoring. */
export function spreadFor(target: Dart, sigma: number): number {
  return isDouble(target) ? sigma * DOUBLE_SPREAD : sigma;
}

export function levelSigma(level: AILevel, target: Dart, form = 1): number {
  return spreadFor(target, AI_PROFILES[level].sigma) * form;
}

export function cricketSigma(level: AILevel, form = 1): number {
  return AI_PROFILES[level].cricketSigma * form;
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

const setupCache = new Map<string, Dart>();

/** Zielwahl im X01 (optimal). */
export function chooseX01Target(rem: number, dartsLeft: number, mode: OutMode, isIn: boolean): Dart {
  if (!isIn) return D(20);
  const route = checkoutRoute(rem, dartsLeft, mode);
  if (route) return route[0];
  if (rem > 170) {
    if (BOGEY.has(rem - 60) && !BOGEY.has(rem - 57)) return T(19);
    return T(20);
  }
  // Setup-Wurf: Rest so stellen, dass ein gutes Double bleibt
  const key = `${rem}:${mode}`;
  const cached = setupCache.get(key);
  if (cached) return cached;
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
  setupCache.set(key, best);
  return best;
}

const mistakeCache = new Map<string, Dart[]>();

/**
 * Plausible Rechenfehler im Finish: Ziele, die etwas schlechter stellen als das beste, aber nie überwerfen
 * und immer einen checkbaren Rest lassen. Leer, wenn es nichts zu rechnen gibt (Scoring, direkter Checkout).
 */
export function x01MistakeTargets(rem: number, dartsLeft: number, mode: OutMode): Dart[] {
  if (rem > 170 || checkoutRoute(rem, 1, mode)) return [];
  const key = `${rem}:${dartsLeft}:${mode}`;
  const cached = mistakeCache.get(key);
  if (cached) return cached;
  const best = chooseX01Target(rem, dartsLeft, mode, true);
  const rated = SETUP_CANDIDATES
    // nur, worauf ein Mensch käme: über 60 Rest hohe Triples, darunter Singles
    .filter((c) => (rem > 60 ? c.ring === 'T' && (c.number ?? 0) >= (rem > 100 ? 15 : 10) : c.ring !== 'T'))
    .filter((c) => c.ring !== best.ring || c.number !== best.number)
    .map((c) => ({ c, sc: leftoverScore(rem - dartValue(c), mode) + (c.ring === 'T' ? 0.6 : c.ring === 'SB' ? 0.8 : 0) }))
    .filter((r) => r.sc < 10)
    .sort((a, b) => a.sc - b.sc || dartValue(b.c) - dartValue(a.c));
  const res = rated.filter((r) => r.sc <= rated[0].sc + 2.5).slice(0, 4).map((r) => r.c);
  mistakeCache.set(key, res);
  return res;
}

/** Bevorzugte Reste eines Kneipenspielers (gerade, bekannte Doppel). */
const BEGINNER_LEAVES = [40, 32, 20, 36, 24, 16, 8, 12, 4, 2];

/**
 * Kneipen-Logik: auf die 20, ab ~60 Rest gerade/Doppel; kein Bull-Finish, keine Stellwürfe auf Triples.
 * Deterministisch, damit das Zielen nachvollziehbar wirkt.
 */
export function chooseBeginnerTarget(rem: number, mode: OutMode, scoring: 'S20' | 'T20'): Dart {
  const score = scoring === 'S20' ? S(20) : T(20);
  // Single-Out: unter 60 Rest wäre ein Triple-20-Treffer ein Bust → dicke 20
  if (mode === 'single') return rem <= 20 ? S(rem) : rem < 60 ? S(20) : score;
  // T20 erst ab 80 (lässt mind. 20 Rest); bei 61 wäre ein Treffer sogar Bust
  if (rem > 60) return rem < 80 ? S(20) : score;
  if (rem <= 40 && rem % 2 === 0) return D(rem / 2);
  for (const leave of BEGINNER_LEAVES) {
    const single = rem - leave;
    if (single >= 1 && single <= 20) return S(single);
  }
  return S(1);
}

/** Zielwahl im X01 je Stufe; mit rng inkl. gelegentlicher Rechenfehler. */
export function chooseX01TargetForLevel(rem: number, dartsLeft: number, mode: OutMode, isIn: boolean, level: AILevel, rng?: Rng): Dart {
  const prof = AI_PROFILES[level];
  if (!isIn) return D(20);
  if (prof.style === 'beginner') return chooseBeginnerTarget(rem, mode, prof.scoring);
  if (prof.scoreAbove !== undefined && rem > prof.scoreAbove) return T(20);
  if (rng && rng() < prof.mistakes) {
    const alt = x01MistakeTargets(rem, dartsLeft, mode);
    if (alt.length > 0) return alt[Math.floor(rng() * alt.length)];
  }
  return chooseX01Target(rem, dartsLeft, mode, isIn);
}

export function aiX01Shot(s: X01State, level: AILevel, rng: Rng = Math.random, form = 1): Shot {
  const p = s.players[s.current];
  const target = chooseX01TargetForLevel(p.remaining, 3 - s.visitDarts.length, s.settings.outMode, p.isIn, level, rng);
  return throwShot(target, levelSigma(level, target, form), rng);
}

export function aiX01Dart(s: X01State, level: AILevel, rng: Rng = Math.random, form = 1): Dart {
  return aiX01Shot(s, level, rng, form).dart;
}

/** KI wirft auf ein vorgegebenes Doppel (Double-Round / Bob's 27). */
export function aiDoubleShot(target: DoubleTarget, level: AILevel, sbCounts = false, rng: Rng = Math.random, form = 1): Shot & { hit: boolean } {
  const aim = doubleTargetDart(target);
  const shot = throwShot(aim, levelSigma(level, aim, form), rng);
  return { ...shot, hit: hitsDoubleTarget(shot.dart, target, sbCounts) };
}

export function aiDoubleDart(target: DoubleTarget, level: AILevel, sbCounts = false, rng: Rng = Math.random, form = 1): { dart: Dart; hit: boolean } {
  const r = aiDoubleShot(target, level, sbCounts, rng, form);
  return { dart: r.dart, hit: r.hit };
}

export interface X01SimResult {
  average: number;
  doubleRate: number;
  dartsPerLeg: number;
}

/** Simuliert Einzelspieler-Legs 501 Double-Out mit dem vollen Stufen-Verhalten. */
export function simulateLevel(level: AILevel, legs: number, rng: Rng, sigmaOverride?: number): X01SimResult {
  let pts = 0, darts = 0, attempts = 0, checkouts = 0;
  const sigma = sigmaOverride ?? AI_PROFILES[level].sigma;
  for (let l = 0; l < legs; l++) {
    const s = initX01({ ...DEFAULT_X01 }, ['ai']);
    let guard = 0;
    let form = drawForm(rng);
    let visits = s.turns.length;
    let stuck: DartPose[] = [];
    while (!s.finished && guard++ < 2000) {
      if (s.turns.length !== visits) {
        visits = s.turns.length;
        form = drawForm(rng);
        stuck = [];
      }
      const p = s.players[0];
      const target = chooseX01TargetForLevel(p.remaining, 3 - s.visitDarts.length, 'double', p.isIn, level, rng);
      // inkl. Kollisionen mit den steckenden Pfeilen der Aufnahme (Ablenker, Bouncer)
      const r = resolveThrow(throwShot(target, spreadFor(target, sigma) * form, rng), AI_PROFILES[level].tilt, stuck, rng);
      if (r.pose) stuck.push(r.pose);
      applyX01(s, { type: 'dart', dart: r.dart });
    }
    for (const t of s.turns) {
      pts += t.meta.scored;
      darts += countedDarts(t.meta);
      attempts += t.meta.doubleAttempts;
      if (t.meta.checkout) checkouts++;
    }
  }
  return {
    average: darts ? (pts / darts) * 3 : 0,
    doubleRate: attempts ? checkouts / attempts : 0,
    dartsPerLeg: legs ? darts / legs : 0,
  };
}

export { DB };
