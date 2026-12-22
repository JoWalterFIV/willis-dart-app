// Fluglage eines Pfeils (rein, ohne DOM): Drehimpuls aus dem Wurf, von den Flights gedämpft,
// mit Überschwingen. Die Neigung im Board ist der Schwingungszustand im Moment des Einschlags.

export type Rand = () => number;

/** Grundrichtung des Hecks (Grad, 0 = oben, im Uhrzeigersinn): leicht nach rechts oben wie auf dem Foto. */
export const BASE_ANGLE = 34;
/** Augpunkt des Werfers (mm, SVG-Koordinaten): vor der Scheibe, etwas unterhalb der Mitte. */
const VIEWER = { x: 0, y: 260 };

export interface Wobble {
  /** Ruhelage (Grad), um die der Pfeil im Flug pendelt. */
  eq: number;
  /** Anfangsamplitude (Grad) – größer bei unsauberem Wurf. */
  amp: number;
  /** Kreisfrequenz über die normierte Flugzeit 0..1. */
  omega: number;
  /** Dämpfung durch die Flights (pro normierter Flugzeit). */
  damp: number;
  phase: number;
  /** Steckneigung (Verkürzung) in Ruhe und Nickschwingung. */
  depthEq: number;
  pitchAmp: number;
}

function gauss(rand: Rand): number {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Winkel, unter dem das Heck vom Augpunkt aus gesehen nach außen zeigt (Perspektive). */
export function perspectiveAngle(x: number, y: number): number {
  return (Math.atan2(x - VIEWER.x, -(y - VIEWER.y)) * 180) / Math.PI;
}

/**
 * Würfelt die Fluglage eines Wurfs aus. tiltMax kommt aus dem Stufenprofil (Anfänger groß, Profi klein)
 * und bestimmt, wie viel Drehimpuls der Wurf mitgibt.
 */
export function makeWobble(x: number, y: number, tiltMax: number, rand: Rand = Math.random): Wobble {
  const sign = rand() < 0.5 ? -1 : 1;
  return {
    eq: 0.55 * BASE_ANGLE + 0.45 * perspectiveAngle(x, y) + gauss(rand) * 8,
    amp: sign * (14 + tiltMax * 1.3) * (0.6 + 0.8 * rand()),
    omega: 2 * Math.PI * (1.1 + rand() * 0.7), // gut 1–2 Pendelschwünge pro Flug
    damp: 1.3 + rand() * 0.6,
    phase: rand() * Math.PI * 2,
    depthEq: 0.84 + rand() * 0.2,
    pitchAmp: (0.08 + tiltMax / 250) * (rand() < 0.5 ? -1 : 1),
  };
}

/** Seitliche Neigung zum Zeitpunkt t (0 = Abwurf, 1 = Einschlag). */
export function wobbleAngle(w: Wobble, t: number): number {
  return w.eq + w.amp * Math.exp(-w.damp * t) * Math.cos(w.omega * t + w.phase);
}

/** Verkürzung (Steckneigung) zum Zeitpunkt t, begrenzt auf einen plausiblen Bereich. */
export function wobbleDepth(w: Wobble, t: number): number {
  const d = w.depthEq + w.pitchAmp * Math.exp(-w.damp * t) * Math.sin(w.omega * t * 0.8 + w.phase);
  return Math.min(1.12, Math.max(0.68, d));
}
