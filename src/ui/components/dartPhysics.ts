// 3D-Flugmodell eines Pfeils (rein, ohne DOM).
// Koordinaten in mm wie die SVG-Scheibe: x nach rechts, y nach unten, z zum Werfer hin (Scheibe = Ebene z = 0).
// Bahn: Bogen vom Abwurf ins Ziel. Lage: Heck entgegen der Flugrichtung, dazu gedämpfte Schwingungen um
// Gier- und Nickachse (Drehimpuls aus dem Wurf, gebremst durch die Flights, mit Überschwingen) und Drall
// um die Längsachse. Die Lage im Board ist der Zustand beim Einschlag.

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
