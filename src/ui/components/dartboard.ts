// SVG-Dartscheibe zur Anzeige der KI-Würfe (Sisal-Optik, Drahtspinne, Surround mit LED-Ring):
// Zielen, Flug im Bogen, Einschlag mit „Plopp", Pfeile bleiben stecken.
import { s } from '../dom';
import { BOARD_ORDER, R } from '../../core/board';
import { dartLabel } from '../../core/dart';
import type { Shot } from '../../core/ai';
import { plop } from '../haptics';

/** Maße (mm): Spielfeld bis R.doubleOuter (170), Zahlenring, Board-Rand, Surround. */
const NUM_R = 196; // Zahlen
const RING_R = 208; // weißer Ring außen um die Zahlen
const BOARD_R = 213; // Rand des Sisal-Boards
const SURROUND_R = 244; // Auffangring
const VIEW = 248; // viewBox -248..248

const COLORS = {
  black: '#1b1b1c',
  cream: '#e8e0cb',
  red: '#e03a2c',
  green: '#1f9e3f',
  outer: '#141414',
  wire: '#c3c8cf',
};

function arcPath(r1: number, r2: number, a1: number, a2: number): string {
  // Winkel in Grad, 0 = oben, im Uhrzeigersinn; SVG-y nach unten
  const p = (r: number, a: number) => {
    const rad = (a * Math.PI) / 180;
    return `${(r * Math.sin(rad)).toFixed(3)} ${(-r * Math.cos(rad)).toFixed(3)}`;
  };
  return `M ${p(r1, a1)} L ${p(r2, a1)} A ${r2} ${r2} 0 0 1 ${p(r2, a2)} L ${p(r1, a2)} A ${r1} ${r1} 0 0 0 ${p(r1, a1)} Z`;
}

const polar = (r: number, deg: number) => {
  const rad = (deg * Math.PI) / 180;
  return { x: r * Math.sin(rad), y: -r * Math.cos(rad) };
};

let uidCounter = 0;

function boardGroup(): SVGGElement {
  const id = `b${++uidCounter}`;
  const g = s('g');
  const defs = s('defs');
  // Sisal-Struktur: feines Rauschen als Sprenkel
  defs.append(
    s('filter', { id: `${id}-sisal`, x: -0.05, y: -0.05, width: 1.1, height: 1.1 },
      s('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.85, numOctaves: 2, seed: 7, result: 'n' }),
      s('feColorMatrix', { in: 'n', type: 'matrix', values: '0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 -2.2 1.35' }),
      s('feComposite', { in2: 'SourceGraphic', operator: 'in' }),
    ),
    s('radialGradient', { id: `${id}-sur`, cx: 0.5, cy: 0.5, r: 0.5 },
      s('stop', { offset: '80%', 'stop-color': '#050505' }),
      s('stop', { offset: '94%', 'stop-color': '#1c1c1e' }),
      s('stop', { offset: '100%', 'stop-color': '#0b0b0c' }),
    ),
    s('filter', { id: `${id}-glow`, x: -0.2, y: -0.2, width: 1.4, height: 1.4 },
      s('feGaussianBlur', { stdDeviation: 2.2 }),
    ),
    s('path', { id: `${id}-brand`, d: `M ${polar(174.5, -32).x} ${polar(174.5, -32).y} A 174.5 174.5 0 0 1 ${polar(174.5, 32).x} ${polar(174.5, 32).y}` }),
  );
  g.append(defs);
  // Surround mit LED-Ring
  g.append(
    s('circle', { r: SURROUND_R, fill: `url(#${id}-sur)` }),
    s('circle', { r: SURROUND_R - 3, fill: 'none', stroke: '#ffffff', 'stroke-width': 3, opacity: 0.55, filter: `url(#${id}-glow)` }),
    s('circle', { r: SURROUND_R - 3, fill: 'none', stroke: '#f4f7ff', 'stroke-width': 1.1, opacity: 0.95 }),
    s('circle', { r: BOARD_R, fill: COLORS.outer }),
  );
  // Segmente
  const field = s('g');
  BOARD_ORDER.forEach((_, i) => {
    const a1 = i * 18 - 9, a2 = i * 18 + 9;
    const dark = i % 2 === 0; // 20 ist schwarz, Doppel/Triple rot
    const single = dark ? COLORS.black : COLORS.cream;
    const ring = dark ? COLORS.red : COLORS.green;
    field.append(
      s('path', { d: arcPath(R.outerBull, R.tripleInner, a1, a2), fill: single }),
      s('path', { d: arcPath(R.tripleInner, R.tripleOuter, a1, a2), fill: ring }),
      s('path', { d: arcPath(R.tripleOuter, R.doubleInner, a1, a2), fill: single }),
      s('path', { d: arcPath(R.doubleInner, R.doubleOuter, a1, a2), fill: ring }),
    );
  });
  field.append(s('circle', { r: R.outerBull, fill: COLORS.green }), s('circle', { r: R.bull, fill: COLORS.red }));
  g.append(field);
  // Sisal-Sprenkel über Board und Spielfeld
  g.append(s('circle', { r: BOARD_R, fill: '#000', opacity: 0.22, filter: `url(#${id}-sisal)` }));
  // Drahtspinne
  const wires = s('g', { stroke: COLORS.wire, 'stroke-width': 0.8, fill: 'none', opacity: 0.9 });
  for (const r of [R.bull, R.outerBull, R.tripleInner, R.tripleOuter, R.doubleInner, R.doubleOuter]) wires.append(s('circle', { r }));
  for (let i = 0; i < 20; i++) {
    const a = i * 18 - 9;
    const p1 = polar(R.outerBull, a), p2 = polar(R.doubleOuter + 7, a);
    wires.append(s('line', { x1: p1.x.toFixed(2), y1: p1.y.toFixed(2), x2: p2.x.toFixed(2), y2: p2.y.toFixed(2) }));
  }
  g.append(wires);
  // Zahlenring: dünne Draht-Ziffern, radial ausgerichtet (unten lesbar gedreht)
  BOARD_ORDER.forEach((n, i) => {
    const a = i * 18;
    const p = polar(NUM_R, a);
    const rot = a > 100 && a < 260 ? a - 180 : a;
    g.append(s('text', {
      class: 'board-num', x: p.x.toFixed(2), y: p.y.toFixed(2),
      transform: `rotate(${rot} ${p.x.toFixed(2)} ${p.y.toFixed(2)})`,
    }, String(n)));
  });
  g.append(s('circle', { r: RING_R, fill: 'none', stroke: '#f2f2f2', 'stroke-width': 1.3 }));
  // Schriftzug oben
  const brand = s('text', { class: 'board-brand' });
  const tp = s('textPath', { href: `#${id}-brand`, startOffset: '50%', 'text-anchor': 'middle' }, 'MINERS DARTS');
  brand.append(tp);
  g.append(brand);
  return g;
}

export type ThrowSpeed = 'realistic' | 'fast';

/** Zeitplan je Pfeil (ms); dazu kommt die Pause zwischen den Pfeilen im Spiel-Screen. */
export const THROW_TIMING: Record<ThrowSpeed, { aim: number; flight: number; hold: number }> = {
  realistic: { aim: 1150, flight: 260, hold: 450 },
  fast: { aim: 140, flight: 120, hold: 80 },
};

export interface AIBoard {
  el: HTMLElement;
  /** Animiert einen Wurf bis zum Einschlag; tiltMax = maximale seitliche Neigung (Grad, je nach Spielstärke). */
  throwDart(shot: Shot, tiltMax?: number): Promise<void>;
  /** Pfeile ziehen (ausblenden). */
  pullOut(): Promise<void>;
  /** Wurde per Tipp vorgespult? */
  skipped(): boolean;
  /** Abbrechen (Undo, Bildschirm verlassen). */
  cancel(): void;
}

/** Grundausrichtung steckender Pfeile: Heck nach oben rechts (Blick leicht von rechts oben, wie auf dem Foto). */
const BASE_ANGLE = 38;
/** Größe des Pfeils (1 = ca. 60 mm sichtbare Länge). */
const DART_SCALE = 1.12;

/**
 * Pfeil in lokalen Koordinaten: Spitze im Ursprung, Heck entlang −y.
 * Stahlspitze, gerändeltes Barrel, Schaft, orange Standard-Flights (eine flach, eine von der Kante).
 */
function dartSprite(): SVGGElement {
  const knurl = s('g', { stroke: '#7d838c', 'stroke-width': 0.7 });
  for (let y = -10; y >= -22; y -= 2.4) knurl.append(s('line', { x1: -2, y1: y, x2: 2, y2: y }));
  return s('g', undefined,
    // Stahlspitze (sichtbar zwischen Brett und Barrel)
    s('line', { x1: 0, y1: 0, x2: 0, y2: -8, stroke: '#4a4f57', 'stroke-width': 1.6, 'stroke-linecap': 'round' }),
    s('line', { x1: 0, y1: -0.5, x2: 0, y2: -8, stroke: '#eef1f5', 'stroke-width': 0.9, 'stroke-linecap': 'round' }),
    // Barrel
    s('rect', { x: -2.4, y: -25, width: 4.8, height: 17, rx: 1.6, fill: '#b9bfc7', stroke: '#3a3f46', 'stroke-width': 0.6 }),
    s('rect', { x: -1.0, y: -24.5, width: 1.2, height: 16, rx: 0.6, fill: '#f3f5f8', opacity: 0.85 }),
    knurl,
    // Schaft
    s('rect', { x: -1.2, y: -40, width: 2.4, height: 15.5, rx: 0.8, fill: '#26282d' }),
    // Flight von der Kante (schmal)
    s('path', { d: 'M -0.3 -37 L -3.2 -47 L -3.4 -61 L -0.3 -57 Z', fill: '#ff7300', stroke: '#5a2400', 'stroke-width': 0.5, opacity: 0.95 }),
    // Flache Flights (Standardform)
    s('path', { d: 'M 0.4 -36 L 11 -46 L 12 -60 L 0.4 -56 Z', fill: '#ff9a1a', stroke: '#5a2400', 'stroke-width': 0.6, opacity: 1 }),
    s('path', { d: 'M -0.4 -36 L -8.5 -45 L -9.5 -58 L -0.4 -55 Z', fill: '#ff8000', stroke: '#5a2400', 'stroke-width': 0.6, opacity: 1 }),
    s('line', { x1: 0, y1: -36, x2: 0, y2: -57, stroke: '#7a3305', 'stroke-width': 0.6 }),
  );
}

/** Schatten des steckenden Pfeils auf dem Brett. */
function dartShadow(angle: number): SVGGElement {
  return s('g', { transform: `rotate(${(angle + 14).toFixed(1)})`, opacity: 0.32 },
    s('path', { d: 'M 0 0 L 2.5 -24 L 1 -40 L 9 -58 L -6 -58 L -1.5 -40 L -2.5 -24 Z', fill: '#000' }),
  );
}

/** Zufällige Neigung: meist moderat, gelegentlich bis zum Maximum. */
function randomTilt(max: number): number {
  const u = (Math.random() + Math.random() + Math.random()) / 3; // ~glockenförmig 0..1
  return Math.max(-max, Math.min(max, (u * 2 - 1) * max * 1.4));
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function aiBoard(): AIBoard {
  const wrap = document.createElement('div');
  wrap.className = 'board-wrap ai-board';
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', 'KI wirft – antippen zum Vorspulen');
  wrap.dataset.haptic = 'off';
  const svg = s('svg', { class: 'board', viewBox: `${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}` });
  svg.append(boardGroup());
  const shadows = s('g');
  const darts = s('g');
  const trail = s('path', { d: '', fill: 'none', stroke: '#ffffff', 'stroke-width': 1.4, 'stroke-dasharray': '3 5', 'stroke-linecap': 'round', opacity: 0 });
  const cross = s('g', { class: 'aim', opacity: 0 },
    s('circle', { r: 11, fill: 'none', stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: -16, y1: 0, x2: -6, y2: 0, stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: 6, y1: 0, x2: 16, y2: 0, stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: 0, y1: -16, x2: 0, y2: -6, stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: 0, y1: 6, x2: 0, y2: 16, stroke: '#fff', 'stroke-width': 1.6 }),
  );
  // Steckende Pfeile hervorheben: dunkle Kontur + warmes Leuchten
  svg.append(s('defs', undefined,
    s('filter', { id: 'dart-pop', x: -0.6, y: -0.6, width: 2.2, height: 2.2 },
      s('feMorphology', { in: 'SourceAlpha', operator: 'dilate', radius: 0.9, result: 'thick' }),
      s('feFlood', { 'flood-color': '#000', 'flood-opacity': 0.85 }),
      s('feComposite', { in2: 'thick', operator: 'in', result: 'outline' }),
      s('feGaussianBlur', { in: 'SourceAlpha', stdDeviation: 3, result: 'blur' }),
      s('feFlood', { 'flood-color': '#ffb020', 'flood-opacity': 0.75 }),
      s('feComposite', { in2: 'blur', operator: 'in', result: 'glow' }),
      s('feMerge', undefined, s('feMergeNode', { in: 'glow' }), s('feMergeNode', { in: 'outline' }), s('feMergeNode', { in: 'SourceGraphic' })),
    ),
  ));
  darts.setAttribute('filter', 'url(#dart-pop)');
  svg.append(shadows, darts, trail, cross);
  const label = document.createElement('div');
  label.className = 'ai-board-label';
  const hint = document.createElement('div');
  hint.className = 'ai-board-hint';
  hint.textContent = 'Antippen zum Vorspulen';
  wrap.append(svg, label, hint);

  let skip = false;
  let cancelled = false;
  let cx = 0, cy = 120; // Startposition des Fadenkreuzes (unten)
  wrap.addEventListener('pointerdown', () => {
    skip = true;
    hint.remove();
  });

  /** Tween über requestAnimationFrame; endet schnell bei Vorspulen, sofort bei Abbruch. */
  const tween = (ms: number, step: (t: number) => void) =>
    new Promise<void>((resolve) => {
      const t0 = performance.now();
      const frame = (now: number) => {
        const dur = skip ? Math.min(ms, 140) : ms;
        const t = cancelled || dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
        step(t);
        if (t >= 1) resolve();
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, cancelled ? 0 : skip ? Math.min(ms, 60) : ms));

  return {
    el: wrap,
    skipped: () => skip,
    cancel: () => { cancelled = true; },
    async throwDart(shot: Shot, tiltMax = 10) {
      if (cancelled) return;
      const tm = THROW_TIMING[skip ? 'fast' : 'realistic'];
      // 1. Zielen: Fadenkreuz gleitet zum Zielpunkt, leichtes Zittern
      const ax = shot.aim.x, ay = -shot.aim.y;
      const sx = cx, sy = cy;
      const phase = Math.random() * Math.PI * 2;
      cross.setAttribute('opacity', '0.9');
      await tween(tm.aim, (t) => {
        const e = ease(Math.min(1, t * 1.4));
        const wob = (1 - t) * 4;
        const x = sx + (ax - sx) * e + Math.sin(phase + t * 13) * wob;
        const y = sy + (ay - sy) * e + Math.cos(phase + t * 11) * wob;
        cross.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      });
      cx = ax;
      cy = ay;
      if (cancelled) return;

      // 2. Flug im Bogen: von „der Hand" unten über einen Scheitel ins Ziel, dabei kleiner werdend
      let lx = shot.x, ly = -shot.y;
      const r = Math.hypot(lx, ly);
      if (r > SURROUND_R - 6) { // weit daneben: am Rand des Surrounds zeigen
        lx = (lx / r) * (SURROUND_R - 6);
        ly = (ly / r) * (SURROUND_R - 6);
      }
      // Jeder Pfeil steckt anders: Grundstreuung für alle (±~9°) plus stufenabhängige Neigung,
      // dazu eine eigene Steckneigung (steiler = kürzer wirkend).
      const finalAngle = BASE_ANGLE + randomTilt(9) + randomTilt(tiltMax);
      const depth = 0.8 + Math.random() * 0.28;
      const p0 = { x: 30 + (Math.random() - 0.5) * 30, y: VIEW + 90 };
      // flacher Bogen: Scheitel nur wenig über dem Ziel, damit der Pfeil nicht „absackt"
      const c = { x: (p0.x + lx) / 2, y: Math.min(p0.y, ly) - 55 - Math.random() * 20 };
      const at = (t: number) => ({
        x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t * t * lx,
        y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t * t * ly,
      });
      const dart = s('g', { class: 'ai-dart', opacity: 0 }, dartSprite());
      darts.append(dart);
      trail.setAttribute('opacity', '0.45');
      const trailPts: string[] = [];
      // Neigung baut sich schon im Flug auf: Start leicht aufgestellt, gleichmäßig auf die Steckneigung
      const startAngle = finalAngle + 18 + Math.random() * 10;
      await tween(tm.flight, (t) => {
        const p = at(t);
        const angle = startAngle + (finalAngle - startAngle) * t;
        const sc = DART_SCALE * (1 + 1.8 * (1 - t));
        const sy = sc * (1 + (depth - 1) * t);
        dart.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${angle.toFixed(1)}) scale(${sc.toFixed(3)} ${sy.toFixed(3)})`);
        dart.setAttribute('opacity', String(Math.min(1, t * 4)));
        trailPts.push(`${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
        trail.setAttribute('d', `M ${trailPts.join(' L ')}`);
      });
      if (cancelled) return;
      dart.setAttribute('transform', `translate(${lx.toFixed(2)} ${ly.toFixed(2)}) rotate(${finalAngle.toFixed(1)}) scale(${DART_SCALE} ${(DART_SCALE * depth).toFixed(3)})`);
      // 3. Einschlag
      plop(skip ? 0.6 : 1);
      cross.setAttribute('opacity', '0');
      const sh = dartShadow(finalAngle);
      sh.setAttribute('transform', `translate(${lx.toFixed(2)} ${ly.toFixed(2)}) scale(${DART_SCALE} ${(DART_SCALE * depth).toFixed(3)}) ${sh.getAttribute('transform')}`);
      shadows.append(sh);
      void tween(450, (t) => trail.setAttribute('opacity', String(0.45 * (1 - t))));
      const ripple = s('circle', { cx: lx, cy: ly, r: 3, fill: 'none', stroke: '#fff', 'stroke-width': 1.2, opacity: 0.9 });
      shadows.append(ripple);
      void tween(260, (t) => {
        ripple.setAttribute('r', String(3 + t * 14));
        ripple.setAttribute('opacity', String(0.9 * (1 - t)));
        if (t >= 1) ripple.remove();
      });
      label.textContent = dartLabel(shot.dart);
      label.classList.remove('show');
      void label.offsetWidth;
      label.classList.add('show');
      await wait(tm.hold);
    },
    async pullOut() {
      cross.setAttribute('opacity', '0');
      await wait(900);
      const list = [...darts.children, ...shadows.children];
      await tween(380, (t) => list.forEach((d) => d.setAttribute('opacity', String((d.parentNode === shadows ? 0.32 : 1) * (1 - t)))));
      darts.replaceChildren();
      shadows.replaceChildren();
      trail.setAttribute('d', '');
      label.classList.remove('show');
      cx = 0;
      cy = 120;
    },
  };
}
