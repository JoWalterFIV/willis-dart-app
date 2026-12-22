// 3D-Flugmodell eines Pfeils (rein, ohne DOM).
// Koordinaten in mm wie die SVG-Scheibe: x nach rechts, y nach unten, z zum Werfer hin (Scheibe = Ebene z = 0).
// Bahn: Bogen vom Abwurf ins Ziel. Lage: Heck entgegen der Flugrichtung, dazu gedämpfte Schwingungen um
// Gier- und Nickachse (Drehimpuls aus dem Wurf, gebremst durch die Flights, mit Überschwingen) und Drall
// um die Längsachse. Die Lage im Board ist der Zustand beim Einschlag.

import { MISS, type Dart } from './dart';
import { BOARD_LAYOUT, BOARD_ORDER, R, segmentAt } from './board';

export type Rand = () => number;

export interface Vec3 { x: number; y: number; z: number }

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const mul = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
export const vec = { add, mul, cross, norm };

/** Kamera wie beim Handyfoto: 1,3 m vor der Scheibe, etwas unterhalb der Bull-Mitte (stärkere Perspektive). */
export const CAMERA = { x: 0, y: 60, d: 1300 };

/** Perspektivische Projektion auf die Scheibenebene (Punkte mit z = 0 bleiben unverändert). */
export function project(p: Vec3): { x: number; y: number; s: number } {
  const s = CAMERA.d / Math.max(80, CAMERA.d - p.z);
  return { x: CAMERA.x + (p.x - CAMERA.x) * s, y: CAMERA.y + (p.y - CAMERA.y) * s, s };
}

/** Licht von oben (LED-Ring): Schatten eines Punkts auf der Scheibe. */
export function shadowOf(p: Vec3): { x: number; y: number } {
  return { x: p.x + p.z * 0.12, y: p.y + p.z * 0.5 };
}

interface Osc { amp: number; omega: number; phase: number }

export interface Throw3D {
  start: Vec3;
  target: { x: number; y: number };
  /** Bogenhöhe (mm). */
  arc: number;
  damp: number;
  yaw: Osc;
  pitch: Osc;
  /** Ruhelage-Abweichung (Grad) – Wurfbild, streut stärker bei unsauberen Werfern. */
  eqYaw: number;
  eqPitch: number;
  roll0: number;
  /** Drall (Umdrehungen pro Flug). */
  spin: number;
}

function gauss(rand: Rand): number {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Würfelt einen Wurf aus; tiltMax aus dem Stufenprofil bestimmt Drehimpuls und Streuung der Lage. */
export function makeThrow(target: { x: number; y: number }, tiltMax: number, rand: Rand = Math.random): Throw3D {
  const osc = (amp: number): Osc => ({
    amp: (rand() < 0.5 ? -1 : 1) * amp * (0.6 + 0.8 * rand()),
    omega: 2 * Math.PI * (0.7 + rand() * 0.4), // knapp ein Pendelschwung pro Flug
    phase: rand() * Math.PI * 2,
  });
  return {
    start: { x: 25 + (rand() - 0.5) * 40, y: 215 + rand() * 25, z: 700 },
    target,
    arc: 140 + rand() * 50,
    damp: 2.6 + rand() * 0.6, // Flights bremsen bis zum Einschlag weitgehend ab
    yaw: osc(10 + tiltMax * 0.9),
    pitch: osc(6 + tiltMax * 0.5),
    eqYaw: gauss(rand) * (4 + tiltMax * 0.28),
    eqPitch: 3 + gauss(rand) * (3 + tiltMax * 0.18), // Heck etwas höher: Pfeil fällt ins Board
    roll0: rand() * 360,
    spin: (rand() < 0.5 ? -1 : 1) * (0.8 + rand() * 1.2),
  };
}

/** Position der Spitze zum Zeitpunkt t (0 = Abwurf, 1 = Einschlag). */
export function tipAt(th: Throw3D, t: number): Vec3 {
  const { start: s, target: g } = th;
  return {
    x: s.x + (g.x - s.x) * t,
    y: s.y + (g.y - s.y) * t - th.arc * 4 * t * (1 - t),
    z: s.z * (1 - t),
  };
}

/** Heck-Richtung entgegen der Flugrichtung zum Zeitpunkt t (numerisch). */
function tailDir(th: Throw3D, t: number): Vec3 {
  const a = tipAt(th, Math.max(0, t - 0.01)), b = tipAt(th, Math.min(1, t + 0.01));
  return norm({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
}

const oscAt = (o: Osc, damp: number, t: number) => o.amp * Math.exp(-damp * t) * Math.cos(o.omega * t + o.phase);
const rad = (d: number) => (d * Math.PI) / 180;

export interface DartPose {
  tip: Vec3;
  /** Einheitsvektor von der Spitze zum Heck. */
  u: Vec3;
  /** Senkrecht zu u, bereits um den Drall gedreht (Lage der Flights). */
  e1: Vec3;
  e2: Vec3;
}

/** Lage des Pfeils zum Zeitpunkt t. */
export function poseAt(th: Throw3D, t: number): DartPose {
  const tip = tipAt(th, t);
  // Grundlage: von der Abwurf- in die Einschlagsrichtung, sanft auslaufend (keine Restdrehung beim Einschlag).
  // Die Lage folgt der Bahn nicht sklavisch – der Pfeil wird am Ende nicht „herumgezogen".
  const k = 1 - (1 - t) ** 2;
  const u0 = norm(add(mul(tailDir(th, 0), 1 - k), mul(tailDir(th, 1), k)));
  const side = norm(cross({ x: 0, y: -1, z: 0 }, u0)); // horizontal, quer zur Flugrichtung
  const up = norm(cross(u0, side));
  const yaw = rad(th.eqYaw + oscAt(th.yaw, th.damp, t));
  const pitch = rad(th.eqPitch + oscAt(th.pitch, th.damp, t));
  const u = norm(add(add(u0, mul(side, Math.tan(yaw))), mul(up, Math.tan(pitch))));
  // Basis senkrecht zu u, um den Drall gedreht (Drall wird kaum gebremst)
  const s1 = norm(cross({ x: 0, y: -1, z: 0 }, u));
  const s2 = norm(cross(u, s1));
  const roll = rad(th.roll0 + 360 * th.spin * t * (1 - 0.25 * t));
  const e1 = add(mul(s1, Math.cos(roll)), mul(s2, Math.sin(roll)));
  const e2 = add(mul(s1, -Math.sin(roll)), mul(s2, Math.cos(roll)));
  return { tip, u, e1, e2 };
}

/** Bildschirmwinkel des Pfeils (Grad, 0 = Heck nach oben, im Uhrzeigersinn) – für Tests und Analyse. */
export function screenAngle(p: DartPose, length = 140): number {
  const a = project(p.tip), b = project(add(p.tip, mul(p.u, length)));
  return (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
}

// ---------- Kollisionen mit steckenden Pfeilen ----------

/** Geometrie entlang der Achse (mm ab Spitze) und Radien für Darstellung und Kollision. */
export const DART_GEOM = {
  tipEnd: 26, barrelEnd: 74, shaftEnd: 108,
  flightFront: 100, flightMid: 116, flightBack: 140, flightR: 18,
  barrelR: 3.3, shaftR: 2.1,
};

export type ContactKind = 'clean' | 'deflect' | 'bounce' | 'robin';

/** Worauf der Pfeil trifft (für Geräusch und Verhalten). */
export type Surface = 'dart' | 'sisal' | 'wire' | 'number' | 'edge' | 'foam' | 'wall';

export interface Contact {
  kind: ContactKind;
  /** Getroffene Oberfläche: steckender Pfeil, Sisal, Draht, Zahl, Board-Rand, Schaumstoff-Surround, Wand. */
  surface?: Surface;
  /** Berührungspunkt im Raum (bei clean: Landepunkt auf der Scheibe). */
  at: Vec3;
  /** Neuer Landepunkt auf der Scheibe (deflect) bzw. Landepunkt (clean). */
  land: { x: number; y: number };
  /** Getroffener Pfeil (Index in der übergebenen Liste). */
  other?: number;
  /** Getroffenes Bauteil (für das Geräusch: Metall oder Flight). */
  part?: 'tip' | 'barrel' | 'shaft' | 'flight';
  /** Flights eines steckenden Pfeils nur gestreift (Schrappen, Wertung unverändert). */
  brush?: boolean;
}

/**
 * Prüft, ob ein Pfeil, der bei (x, y) landen würde, unterwegs einen steckenden Pfeil trifft.
 * Näherung: der ankommende Pfeil bewegt sich auf den letzten Zentimetern fast senkrecht zur Scheibe.
 * Getroffen wird das Bauteil mit dem größten Abstand zur Scheibe (das zuerst im Weg ist).
 */
export function collide(x: number, y: number, stuck: DartPose[], rand: Rand = Math.random): Contact {
  const G = DART_GEOM;
  let best: { d: number; z: number; i: number; part: 'tip' | 'barrel' | 'shaft' | 'flight'; dist: number; p: Vec3 } | null = null;
  let brush = false;
  stuck.forEach((pose, i) => {
    for (let d = 0; d <= G.flightBack; d += 2) {
      const p = add(pose.tip, mul(pose.u, d));
      const dist = Math.hypot(x - p.x, y - p.y);
      const part = d < G.tipEnd ? 'tip' : d < G.barrelEnd ? 'barrel' : d < G.flightFront ? 'shaft' : 'flight';
      const r = part === 'tip' ? 1.6 : part === 'barrel' ? G.barrelR + 1 : part === 'shaft' ? G.shaftR + 1 : G.flightR * 0.9;
      if (dist > r) continue;
      // Flights sind dünne Flächen: meist wird nur gestreift (Schrappen), selten richtig getroffen
      if (part === 'flight' && rand() > 0.12) {
        brush = true;
        continue;
      }
      if (!best || p.z > best.z) best = { d, z: p.z, i, part, dist, p };
    }
  });
  // Flights des neuen und eines steckenden Pfeils berühren sich, wenn beide eng nebeneinander landen
  const nearest = Math.min(Infinity, ...stuck.map((p) => Math.hypot(x - p.tip.x, y - p.tip.y)));
  if (nearest < G.flightR * 1.25 && rand() < 0.65) brush = true;
  if (!best) return { kind: 'clean', at: { x, y, z: 0 }, land: { x, y }, brush };
  const b = best as { d: number; z: number; i: number; part: string; dist: number; p: Vec3 };
  const r = rand();
  let kind: ContactKind;
  // Meist wird abgelenkt; echte Bouncer sind selten (am ehesten Spitze auf Barrel/Spitze)
  if (b.part === 'shaft' && b.dist < 1.0 && r < 0.12) kind = 'robin';
  else if (b.part === 'flight') kind = r < 0.03 ? 'bounce' : 'deflect';
  else if (b.part === 'tip') kind = r < 0.1 ? 'bounce' : 'deflect';
  else kind = r < 0.025 ? 'bounce' : 'deflect';
  // Ablenkung: vom getroffenen Pfeil weg, einige Millimeter
  const away = Math.hypot(x - b.p.x, y - b.p.y) > 0.01 ? { x: (x - b.p.x), y: (y - b.p.y) } : { x: rand() - 0.5, y: rand() - 0.5 };
  const al = Math.hypot(away.x, away.y) || 1;
  const push = 4 + rand() * 9;
  const land = kind === 'deflect' ? { x: x + (away.x / al) * push, y: y + (away.y / al) * push } : { x, y };
  return { kind, at: b.p, land, other: b.i, part: b.part as Contact['part'], brush, surface: 'dart' };
}

// ---------- Oberflächen der Scheibe ----------

const WIRE_RINGS = [R.bull, R.outerBull, R.tripleInner, R.tripleOuter, R.doubleInner, R.doubleOuter];
/** Halbe Drahtbreite + Spitzenradius (mm): näher dran = Spitze trifft den Draht. */
const WIRE_HIT = 0.75;

/**
 * Oberfläche am Landepunkt (SVG-Koordinaten) und ob der Pfeil dort abprallt.
 * Drähte: Spitze trifft den Draht → meist rutscht sie ins Nachbarfeld, manchmal Abpraller.
 */
export function surfaceAt(x: number, y: number, rand: Rand = Math.random): { surface: Surface; bounce: boolean } {
  const r = Math.hypot(x, y);
  const L = BOARD_LAYOUT;
  if (r <= R.doubleOuter + 0.5) {
    const nearRing = WIRE_RINGS.some((w) => Math.abs(r - w) < WIRE_HIT);
    // radiale Drähte zwischen den Segmenten (vom Single-Bull bis zum Doppelring)
    let nearRadial = false;
    if (r > R.outerBull && r < R.doubleOuter + 0.5) {
      const deg = (Math.atan2(x, -y) * 180) / Math.PI; // 0 = oben, im Uhrzeigersinn
      const toBoundary = Math.abs(((((deg + 9) % 18) + 18) % 18) - 9); // Grad bis zur nächsten Segmentgrenze
      nearRadial = r * Math.sin(((9 - toBoundary) * Math.PI) / 180) < WIRE_HIT;
    }
    if (nearRing || nearRadial) return { surface: 'wire', bounce: rand() < 0.015 }; // fast immer rutscht die Spitze ins Feld
    return { surface: 'sisal', bounce: false };
  }
  // harter Rand: etwa jeder zweite Pfeil prallt ab, sonst steckt er im Sisal-Rand
  if (Math.abs(r - L.boardR) < 2) return { surface: 'edge', bounce: rand() < 0.5 };
  if (r < L.boardR) {
    if (Math.abs(r - L.ringWireR) < WIRE_HIT + 0.3) return { surface: 'number', bounce: rand() < 0.15 };
    // Draht-Ziffern: In der Fläche einer Zahl trifft die Spitze zu ca. 40 % einen Ziffern-Draht –
    // dann prallt sie immer ab (sonst steckt sie im Sisal zwischen den Drähten).
    const deg = (Math.atan2(x, -y) * 180) / Math.PI;
    const idx = Math.round((((deg % 360) + 360) % 360) / 18) % 20;
    const tang = r * Math.sin(((deg - idx * 18) * Math.PI) / 180);
    const halfW = String(BOARD_ORDER[idx]).length === 2 ? 6.5 : 3.6;
    if (Math.abs(r - L.numberR) < 7 && Math.abs(tang) < halfW && rand() < 0.4) return { surface: 'number', bounce: true };
    return { surface: 'sisal', bounce: false };
  }
  if (r <= L.surroundR) return { surface: 'foam', bounce: false };
  return { surface: 'wall', bounce: true };
}

/** Minimal benötigte Felder eines KI-Wurfs (Landepunkt in Board-Koordinaten, y nach oben). */
export interface ShotLike { dart: Dart; x: number; y: number }

export interface ResolvedThrow {
  /** 3D-Wurf zum ursprünglichen Landepunkt (für die Animation bis zur Berührung). */
  th: Throw3D;
  contact: Contact;
  /** Gewertetes Ergebnis (Bouncer/Robin Hood = Miss, Ablenker = neues Segment). */
  dart: Dart;
  /** Lage des steckenden Pfeils; null bei Bouncer. */
  pose: DartPose | null;
  /** Zeitpunkt der Berührung im Flug (1 = Scheibe). */
  tContact: number;
}

/**
 * Löst einen KI-Wurf auf: prüft Kollision mit den bereits steckenden Pfeilen der Aufnahme
 * und liefert Wertung und Lage. stuck wird nicht verändert.
 */
export function resolveThrow(shot: ShotLike, tilt: number, stuck: DartPose[], rand: Rand = Math.random): ResolvedThrow {
  const land = { x: shot.x, y: -shot.y }; // SVG-Koordinaten
  const contact = collide(land.x, land.y, stuck, rand);
  // Oberfläche am (ggf. abgelenkten) Landepunkt: Draht, Zahl, Rand und Wand lassen den Pfeil abprallen
  if (contact.kind === 'clean' || contact.kind === 'deflect') {
    const sf = surfaceAt(contact.land.x, contact.land.y, rand);
    if (contact.kind === 'clean') contact.surface = sf.surface;
    if (sf.bounce) {
      contact.kind = 'bounce';
      contact.surface = sf.surface;
      contact.at = { x: contact.land.x, y: contact.land.y, z: 0 };
    }
  }
  const th = makeThrow(land, tilt, rand);
  const end = poseAt(th, 1);
  const tContact = contact.kind === 'clean' ? 1 : Math.min(1, Math.max(0.5, 1 - contact.at.z / th.start.z));
  switch (contact.kind) {
    case 'clean':
      return { th, contact, dart: shot.dart, pose: end, tContact };
    case 'deflect':
      return {
        th, contact, tContact,
        dart: segmentAt(contact.land.x, -contact.land.y),
        pose: { ...end, tip: { x: contact.land.x, y: contact.land.y, z: 0 } },
      };
    case 'robin': {
      const other = stuck[contact.other ?? 0];
      return { th, contact, tContact, dart: MISS, pose: { ...end, tip: contact.at, u: other.u } };
    }
    default:
      return { th, contact, tContact, dart: MISS, pose: null };
  }
}
