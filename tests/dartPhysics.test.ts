import { describe, it, expect } from 'vitest';
import { makeThrow, poseAt, project, screenAngle, tipAt, vec, CAMERA } from '../src/core/dartPhysics';
import { seededRng } from '../src/core/ai';
import { collide, resolveThrow } from '../src/core/dartPhysics';
import { T as TT, S as SS } from '../src/core/dart';
import { segmentAt } from '../src/core/board';

const sd = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};
const T20 = { x: 0, y: -103 };

describe('3D-Pfeil: Projektion und Bahn', () => {
  it('Punkte auf der Scheibe (z = 0) bleiben unverändert, nähere Punkte werden größer', () => {
    expect(project({ x: 50, y: -80, z: 0 })).toEqual({ x: 50, y: -80, s: 1 });
    expect(project({ x: 0, y: 0, z: 300 }).s).toBeGreaterThan(1);
    expect(CAMERA.d).toBeGreaterThan(1000);
  });

  it('Bahn endet exakt im Ziel, startet vor der Scheibe', () => {
    const th = makeThrow(T20, 10, seededRng(1));
    expect(tipAt(th, 1)).toEqual({ x: 0, y: -103, z: 0 });
    expect(tipAt(th, 0).z).toBeGreaterThan(300);
    // Bogen: in der Mitte höher (kleineres y) als die Gerade
    const mid = tipAt(th, 0.5);
    expect(mid.y).toBeLessThan((th.start.y + T20.y) / 2);
  });

  it('Heck zeigt zum Werfer und nach oben (Pfeil kommt von oben ins Board)', () => {
    const rng = seededRng(2);
    for (let i = 0; i < 100; i++) {
      const p = poseAt(makeThrow(T20, 10, rng), 1);
      expect(p.u.z).toBeGreaterThan(0.6);
      expect(p.u.y).toBeLessThan(0.15);
      expect(Math.hypot(p.u.x, p.u.y, p.u.z)).toBeCloseTo(1);
      // Flight-Basis senkrecht zur Achse
      expect(Math.abs(p.u.x * p.e1.x + p.u.y * p.e1.y + p.u.z * p.e1.z)).toBeLessThan(1e-9);
    }
  });

  it('sichtbare Länge im Board ähnlich wie auf dem Foto (ca. 45–140 mm, im Mittel ~90)', () => {
    const rng = seededRng(3);
    for (let i = 0; i < 100; i++) {
      const p = poseAt(makeThrow(T20, 10, rng), 1);
      const a = project(p.tip), b = project(vec.add(p.tip, vec.mul(p.u, 140)));
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      expect(len).toBeGreaterThan(45);
      expect(len).toBeLessThan(140);
    }
  });
});

describe('3D-Pfeil: Wurfbild und Schwingung', () => {
  it('Neigung variiert von Pfeil zu Pfeil, bei schwachen Werfern stärker', () => {
    const rng = seededRng(5);
    const pro = Array.from({ length: 300 }, () => screenAngle(poseAt(makeThrow(T20, 3, rng), 1)));
    const beginner = Array.from({ length: 300 }, () => screenAngle(poseAt(makeThrow(T20, 36, rng), 1)));
    expect(sd(pro)).toBeGreaterThan(5);
    expect(sd(beginner)).toBeGreaterThan(sd(pro) * 1.4);
  });

  it('kein Ruck beim Einschlag: Lage ändert sich am Ende kaum noch', () => {
    const rng = seededRng(9);
    const dt = 1 / 13; // ein Bild bei 30 fps und 420 ms Flug
    // sichtbar ist, wie weit das Heck relativ zur Spitze im letzten Bild wandert (mm auf der Scheibe)
    const tailOffset = (t: number, th: ReturnType<typeof makeThrow>) => {
      const p = poseAt(th, t);
      const a = project(p.tip), b = project(vec.add(p.tip, vec.mul(p.u, 140)));
      return { x: b.x - a.x, y: b.y - a.y };
    };
    // Drehung = Bewegung des Hecks quer zur Pfeilrichtung (Längenänderung ist nur Perspektive beim Annähern)
    const turn = (lvlTilt: number) => {
      const th = makeThrow({ x: (rng() - 0.5) * 300, y: (rng() - 0.5) * 300 }, lvlTilt, rng);
      const a = tailOffset(1, th), b = tailOffset(1 - dt, th);
      const la = Math.hypot(a.x, a.y);
      return Math.abs((b.x - a.x) * (-a.y / la) + (b.y - a.y) * (a.x / la));
    };
    for (let i = 0; i < 200; i++) {
      expect(turn(3)).toBeLessThan(4); // Profi: praktisch ruhig
      expect(turn(36)).toBeLessThan(9); // Anfänger eiert noch etwas
    }
  });

  it('Drall: die Flights drehen sich im Flug um die Längsachse', () => {
    const th = makeThrow(T20, 10, seededRng(4));
    const a = poseAt(th, 0.2).e1, b = poseAt(th, 0.6).e1;
    expect(a.x * b.x + a.y * b.y + a.z * b.z).toBeLessThan(0.95);
  });
});


describe('Kollisionen mit steckenden Pfeilen', () => {
  const stuckAt = (x: number, y: number) => poseAt(makeThrow({ x, y }, 3, seededRng(11)), 1);

  it('ohne steckende Pfeile immer sauber', () => {
    const r = resolveThrow({ dart: TT(20), x: 0, y: 103 }, 3, [], seededRng(1));
    expect(r.contact.kind).toBe('clean');
    expect(r.dart).toEqual(TT(20));
    expect(r.pose!.tip).toEqual({ x: 0, y: -103, z: 0 });
  });

  it('Treffer direkt auf die Spitze eines steckenden Pfeils: Bouncer oder Ablenker, nie sauber', () => {
    const rng = seededRng(2);
    const kinds = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const c = collide(0.3, -103, [stuckAt(0, -103)], rng);
      kinds.add(c.kind);
      expect(c.kind).not.toBe('clean');
    }
    expect(kinds.has('bounce')).toBe(true);
    expect(kinds.has('deflect')).toBe(true);
  });

  it('Bouncer und Robin Hood zählen 0, Ablenker zählt das neue Feld', () => {
    const rng = seededRng(3);
    let bounce = 0, deflect = 0;
    for (let i = 0; i < 400; i++) {
      const r = resolveThrow({ dart: TT(20), x: 0.3, y: 103 }, 3, [stuckAt(0, -103)], rng);
      if (r.contact.kind === 'bounce' || r.contact.kind === 'robin') {
        expect(r.dart.ring).toBe('MISS');
        if (r.contact.kind === 'bounce') expect(r.pose).toBeNull();
        bounce++;
      } else if (r.contact.kind === 'deflect') {
        expect(r.dart).toEqual(segmentAt(r.contact.land.x, -r.contact.land.y));
        expect(Math.hypot(r.contact.land.x - 0.3, r.contact.land.y + 103)).toBeGreaterThan(3.9);
        deflect++;
      }
    }
    expect(deflect).toBeGreaterThan(bounce); // Ablenker sind häufiger als Bouncer
  });

  it('eng daneben: Flights streifen sich (Schrappen), Wertung bleibt', () => {
    const rng = seededRng(7);
    let brush = 0;
    for (let i = 0; i < 200; i++) {
      const r = resolveThrow({ dart: TT(20), x: 12, y: 103 }, 3, [stuckAt(0, -103)], rng);
      if (r.contact.kind === 'clean' && r.contact.brush) {
        brush++;
        expect(r.dart).toEqual(TT(20));
      }
    }
    expect(brush).toBeGreaterThan(60);
  });

  it('weit entfernt von steckenden Pfeilen: sauber', () => {
    const rng = seededRng(4);
    for (let i = 0; i < 100; i++) {
      const c = collide(80, 60, [stuckAt(0, -103)], rng);
      expect(c.kind).toBe('clean');
      expect(c.brush).toBe(false);
    }
  });

  it('weit daneben (außerhalb des Surrounds): prallt von der Wand ab', () => {
    const r = resolveThrow({ dart: { ring: 'MISS', number: null }, x: 0, y: -400 }, 3, [], seededRng(5));
    expect(r.contact.kind).toBe('bounce');
    expect(r.contact.surface).toBe('wall');
    expect(SS(1).ring).toBe('S');
  });
});

describe('Oberflächen der Scheibe', () => {
  it('Zonen: Sisal, Draht, Zahl, Rand, Schaumstoff, Wand', async () => {
    const { surfaceAt } = await import('../src/core/dartPhysics');
    const { R, BOARD_LAYOUT } = await import('../src/core/board');
    const rng = seededRng(1);
    expect(surfaceAt(3, -50, rng).surface).toBe('sisal'); // mitten im Single-20
    expect(surfaceAt(0, -R.tripleInner, rng).surface).toBe('wire'); // genau auf dem Triple-Draht
    expect(surfaceAt(0, -(R.doubleOuter + 10), rng).surface).toBe('sisal'); // schwarzer Rand zwischen Doppel und Zahlen
    expect(surfaceAt(0, -BOARD_LAYOUT.ringWireR, rng).surface).toBe('number'); // weißer Zahlenring-Draht
    expect(surfaceAt(0, -BOARD_LAYOUT.boardR, rng).surface).toBe('edge');
    expect(surfaceAt(0, -230, rng)).toEqual({ surface: 'foam', bounce: false });
    expect(surfaceAt(0, -320, rng)).toEqual({ surface: 'foam', bounce: false }); // großer Surround wie in echt
    expect(surfaceAt(0, -400, rng)).toEqual({ surface: 'wall', bounce: true });
    // Rand: etwa jeder zweite prallt ab
    const edgeBounces = Array.from({ length: 400 }, () => surfaceAt(0, -BOARD_LAYOUT.boardR, rng).bounce).filter(Boolean).length;
    expect(edgeBounces).toBeGreaterThan(150);
    expect(edgeBounces).toBeLessThan(250);
  });

  it('radialer Draht zwischen 20 und 1 wird erkannt, Segmentmitte nicht', async () => {
    const { surfaceAt } = await import('../src/core/dartPhysics');
    const rng = seededRng(2);
    const rad = (9 * Math.PI) / 180, r = 140;
    expect(surfaceAt(r * Math.sin(rad), -r * Math.cos(rad), rng).surface).toBe('wire');
    expect(surfaceAt(0, -r, rng).surface).toBe('sisal');
  });

  it('Abpraller an Rand/Wand zählen 0, Schaumstoff steckt (0 Punkte)', () => {
    const rng = seededRng(3);
    let edge = resolveThrow({ dart: { ring: 'MISS', number: null }, x: 0, y: 213 }, 3, [], rng);
    while (edge.contact.kind !== 'bounce') edge = resolveThrow({ dart: { ring: 'MISS', number: null }, x: 0, y: 213 }, 3, [], rng);
    expect(edge.contact.surface).toBe('edge');
    expect(edge.pose).toBeNull();
    const foam = resolveThrow({ dart: { ring: 'MISS', number: null }, x: 0, y: 230 }, 3, [], rng);
    expect(foam.contact.kind).toBe('clean');
    expect(foam.contact.surface).toBe('foam');
    expect(foam.pose).not.toBeNull();
    const wall = resolveThrow({ dart: { ring: 'MISS', number: null }, x: 0, y: 420 }, 3, [], rng);
    expect(wall.contact.surface).toBe('wall');
    expect(wall.dart.ring).toBe('MISS');
  });
});
