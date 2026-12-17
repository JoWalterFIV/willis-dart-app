// Checkout-Vorschläge (algorithmisch mit Präferenzgewichtung für gängige Wege)
import { type Dart, dartValue, S, D, T, SB, DB, MISS } from './dart';

export type OutMode = 'single' | 'double' | 'master';

/** Alle sinnvoll werfbaren Felder (ohne Miss). */
export const ALL_DARTS: Dart[] = [
  ...Array.from({ length: 20 }, (_, i) => S(i + 1)),
  ...Array.from({ length: 20 }, (_, i) => D(i + 1)),
  ...Array.from({ length: 20 }, (_, i) => T(i + 1)),
  SB,
  DB,
];

/** Gültiger Abschlusspfeil? */
export function isValidFinisher(d: Dart, mode: OutMode): boolean {
  if (d.ring === 'MISS') return false;
  if (mode === 'single') return true;
  if (mode === 'double') return d.ring === 'D' || d.ring === 'DB';
  return d.ring === 'D' || d.ring === 'DB' || d.ring === 'T';
}

// Bevorzugte Doppel (kleiner = besser)
const DOUBLE_RANK: Record<number, number> = {
  20: 0, 16: 0.1, 8: 0.5, 18: 0.6, 12: 0.7, 10: 0.8, 4: 1.0, 14: 1.1, 6: 1.2, 2: 1.5,
};

function lastPenalty(d: Dart, mode: OutMode): number {
  if (mode === 'single') {
    if (d.ring === 'S') return 0;
    if (d.ring === 'D' || d.ring === 'T') return 0.5;
    return d.ring === 'SB' ? 0.8 : 1;
  }
  if (d.ring === 'DB') return 2.5;
  if (d.ring === 'D') return DOUBLE_RANK[d.number!] ?? (d.number === 1 ? 3 : 2);
  if (d.ring === 'T') return 0.8 + (20 - d.number!) * 0.05; // nur Master-Out
  return 99;
}

const TRIPLE_SETUP: Record<number, number> = { 20: 0, 19: 0.3, 18: 0.6, 17: 0.8, 16: 1.0 };

function setupPenalty(d: Dart): number {
  switch (d.ring) {
    case 'S': return 0.2 + (20 - d.number!) * 0.02;
    case 'T': return TRIPLE_SETUP[d.number!] ?? 1.5 + (20 - d.number!) * 0.05;
    case 'D': return 1.6 + (20 - d.number!) * 0.03;
    case 'SB': return 1.0;
    case 'DB': return 1.5;
    default: return 99;
  }
}

const cache = new Map<string, Dart[] | null>();

/**
 * Bester Checkout-Weg für Rest `rem` mit höchstens `dartsLeft` Pfeilen.
 * Liefert null, wenn kein Checkout möglich ist.
 */
export function checkoutRoute(rem: number, dartsLeft: number, mode: OutMode = 'double'): Dart[] | null {
  if (rem <= 0 || dartsLeft <= 0 || rem > 180) return null;
  const key = `${rem}|${dartsLeft}|${mode}`;
  if (cache.has(key)) return cache.get(key)!;

  const finishers = ALL_DARTS.filter((d) => isValidFinisher(d, mode));
  let best: { route: Dart[]; pen: number } | null = null;

  const consider = (route: Dart[], pen: number) => {
    if (!best || pen < best.pen - 1e-9 || (Math.abs(pen - best.pen) < 1e-9 && dartValue(route[0]) > dartValue(best.route[0]))) {
      best = { route, pen };
    }
  };

  for (let k = 1; k <= Math.min(3, dartsLeft) && !best; k++) {
    for (const f of finishers) {
      const need = rem - dartValue(f);
      const lp = lastPenalty(f, mode);
      if (k === 1) {
        if (need === 0) consider([f], lp);
      } else if (k === 2) {
        for (const a of ALL_DARTS) {
          if (dartValue(a) === need) consider([a, f], lp + setupPenalty(a));
        }
      } else {
        for (const a of ALL_DARTS) {
          const va = dartValue(a);
          if (va >= need) continue;
          for (const b of ALL_DARTS) {
            if (va + dartValue(b) === need && dartValue(b) <= va) {
              consider([a, b, f], lp + setupPenalty(a) + setupPenalty(b));
            }
          }
        }
      }
    }
  }
  const result = best ? (best as { route: Dart[] }).route : null;
  cache.set(key, result);
  return result;
}

export function canCheckout(rem: number, dartsLeft: number, mode: OutMode = 'double'): boolean {
  return checkoutRoute(rem, dartsLeft, mode) !== null;
}

/** Ist der Rest mit einem einzigen Pfeil checkbar (= Wurf auf ein Doppel bei Double-Out)? */
export function isOneDartFinish(rem: number, mode: OutMode = 'double'): boolean {
  return canCheckout(rem, 1, mode);
}

/** Alle mit drei Pfeilen erreichbaren Aufnahmesummen 0–180. */
export const VALID_VISIT_SCORES: ReadonlySet<number> = (() => {
  const vals = [...new Set([0, ...ALL_DARTS.map(dartValue)])];
  const set = new Set<number>();
  for (const a of vals) for (const b of vals) for (const c of vals) set.add(a + b + c);
  return set;
})();

export function isValidVisitScore(s: number): boolean {
  return Number.isInteger(s) && s >= 0 && s <= 180 && VALID_VISIT_SCORES.has(s);
}

export { MISS };
