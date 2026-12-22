// Board-Geometrie (Maße in mm, Ursprung = Bullmitte, y nach oben)
import type { Dart } from './dart';

/** Segmentreihenfolge im Uhrzeigersinn, 20 oben. */
export const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;

export const R = {
  bull: 6.35, // Bull (DB) Radius
  outerBull: 15.9, // Single-Bull Radius
  tripleInner: 99,
  tripleOuter: 107,
  doubleInner: 162,
  doubleOuter: 170,
} as const;

export const SEGMENT_ANGLE = 18; // Grad

/** Aufbau außerhalb des Spielfelds (mm): Zahlenring, weißer Ring-Draht, Board-Rand, Surround. */
export const BOARD_LAYOUT = {
  numberR: 196, // Mitte der Ziffern
  ringWireR: 208, // weißer Draht außen um die Zahlen
  boardR: 213, // harter Rand des Sisal-Boards
  surroundR: 340, // Schaumstoff-Auffangring (ca. 68 cm Durchmesser wie ein echter Surround)
} as const;

/** Winkel (Grad, 0 = oben, im Uhrzeigersinn) der Segmentmitte einer Zahl. */
export function segmentCenterAngle(n: number): number {
  const idx = BOARD_ORDER.indexOf(n as (typeof BOARD_ORDER)[number]);
  if (idx < 0) throw new Error(`Ungültige Zahl ${n}`);
  return idx * SEGMENT_ANGLE;
}

/** Zahl des Segments bei Winkel (Grad, 0 = oben, im Uhrzeigersinn). */
export function numberAtAngle(deg: number): number {
  const a = ((deg % 360) + 360 + SEGMENT_ANGLE / 2) % 360;
  return BOARD_ORDER[Math.floor(a / SEGMENT_ANGLE) % 20];
}

/** Getroffenes Segment für Punkt (x, y) in mm. y zeigt nach oben. */
export function segmentAt(x: number, y: number): Dart {
  const r = Math.hypot(x, y);
  if (r <= R.bull) return { ring: 'DB', number: null };
  if (r <= R.outerBull) return { ring: 'SB', number: null };
  if (r > R.doubleOuter) return { ring: 'MISS', number: null };
  // Winkel: 0 = oben, im Uhrzeigersinn
  const deg = (Math.atan2(x, y) * 180) / Math.PI;
  const n = numberAtAngle(deg);
  if (r >= R.doubleInner) return { ring: 'D', number: n };
  if (r >= R.tripleInner && r <= R.tripleOuter) return { ring: 'T', number: n };
  return { ring: 'S', number: n };
}

/** Polarkoordinaten → kartesisch (mm), Winkel 0 = oben, im Uhrzeigersinn. */
export function polar(deg: number, r: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: r * Math.sin(rad), y: r * Math.cos(rad) };
}

/** Zielpunkt (Mitte) eines Segments in mm. Single zielt auf das große äußere Single-Feld. */
export function aimPoint(d: Dart): { x: number; y: number } {
  switch (d.ring) {
    case 'DB': return { x: 0, y: 0 };
    case 'SB': return polar(0, (R.bull + R.outerBull) / 2);
    case 'MISS': return { x: 0, y: 250 };
    case 'T': return polar(segmentCenterAngle(d.number!), (R.tripleInner + R.tripleOuter) / 2);
    case 'D': return polar(segmentCenterAngle(d.number!), (R.doubleInner + R.doubleOuter) / 2);
    case 'S': return polar(segmentCenterAngle(d.number!), (R.tripleOuter + R.doubleInner) / 2);
  }
}
