import { describe, it, expect } from 'vitest';
import { makeWobble, wobbleAngle, wobbleDepth, wobbleRate, perspectiveAngle } from '../src/ui/components/dartPhysics';
import { seededRng } from '../src/core/ai';

const sd = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

describe('Pfeil-Fluglage (gedämpfte Schwingung)', () => {
  it('Neigung im Board variiert deutlich von Pfeil zu Pfeil – auch bei Profis', () => {
    const rng = seededRng(5);
    const pro = Array.from({ length: 300 }, () => wobbleAngle(makeWobble(0, -103, 3, rng), 1));
    const beginner = Array.from({ length: 300 }, () => wobbleAngle(makeWobble(0, -103, 36, rng), 1));
    expect(sd(pro)).toBeGreaterThan(6);
    expect(sd(beginner)).toBeGreaterThan(sd(pro) * 1.3);
  });

  it('kein Ruck beim Einschlag: Drehung ist am Ende deutlich langsamer als nach dem Abwurf', () => {
    const rng = seededRng(9);
    for (let i = 0; i < 300; i++) {
      const w = makeWobble((rng() - 0.5) * 300, (rng() - 0.5) * 300, 36, rng);
      const start = Math.max(...[0, 0.05, 0.1, 0.15].map((t) => Math.abs(wobbleRate(w, t))));
      const end = Math.abs(wobbleRate(w, 1));
      // bei 30 Bildern/s und 320 ms Flug: höchstens ca. 4° Drehung im letzten Bild
      expect(end / 9.6).toBeLessThan(4.5);
      expect(end).toBeLessThan(start * 0.35 + 1);
    }
  });

  it('Drehimpuls klingt im Flug ab und schwingt über', () => {
    const w = { eq: 30, amp: 40, omega: 2 * Math.PI * 1.4, damp: 1.6, phase: 0, depthEq: 0.9, pitchAmp: 0.1 };
    const angles = Array.from({ length: 101 }, (_, i) => wobbleAngle(w, i / 100));
    expect(Math.abs(angles[0] - 30)).toBeCloseTo(40);
    expect(Math.abs(angles[100] - 30)).toBeLessThan(40 * Math.exp(-1.6) + 0.01);
    // Überschwingen: die Abweichung wechselt im Flug das Vorzeichen
    expect(angles.some((a) => a < 30) && angles.some((a) => a > 30)).toBe(true);
    for (let i = 0; i <= 100; i++) {
      const d = wobbleDepth(w, i / 100);
      expect(d).toBeGreaterThanOrEqual(0.68);
      expect(d).toBeLessThanOrEqual(1.12);
    }
  });

  it('Perspektive: Pfeile links neigen nach links, rechts nach rechts', () => {
    expect(perspectiveAngle(-150, 0)).toBeLessThan(0);
    expect(perspectiveAngle(150, 0)).toBeGreaterThan(0);
    expect(Math.abs(perspectiveAngle(0, -100))).toBeLessThan(1);
  });
});
