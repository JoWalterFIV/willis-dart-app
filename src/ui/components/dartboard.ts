// SVG-Dartscheibe zur Anzeige der KI-Würfe (Sisal-Optik, Drahtspinne, Surround mit LED-Ring):
// Zielen, Flug im Bogen, Einschlag mit „Plopp", Pfeile bleiben stecken.
import { s } from '../dom';
import { BOARD_LAYOUT, BOARD_ORDER, R } from '../../core/board';
import { dartLabel } from '../../core/dart';
import type { Shot } from '../../core/ai';
import { edgeBrrck, floorDrop, foamPff, hardTock, klack, plop, robinTock, scrape } from '../haptics';
import { t } from '../../i18n';
import { poseAt, project, shadowOf, tipAt, vec, type DartPose, type ResolvedThrow, type Vec3 } from '../../core/dartPhysics';

/** Maße (mm): Spielfeld bis R.doubleOuter (170), Zahlenring, Board-Rand, Surround. */
const NUM_R = BOARD_LAYOUT.numberR; // Zahlen
const RING_R = BOARD_LAYOUT.ringWireR; // weißer Ring außen um die Zahlen
const BOARD_R = BOARD_LAYOUT.boardR; // Rand des Sisal-Boards
const SURROUND_R = BOARD_LAYOUT.surroundR; // Auffangring (reicht über den Bildrand hinaus)
const LED_R = 238; // LED-Ring auf dem Surround (nur Optik)
const VIEW = 248; // viewBox -248..248
const TOP_MARGIN = 60;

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
      s('stop', { offset: '62%', 'stop-color': '#050505' }),
      s('stop', { offset: '68%', 'stop-color': '#0e0e10' }),
      s('stop', { offset: '73%', 'stop-color': '#050505' }),
    ),
    // ungleichmäßige Beleuchtung: warmer Lichtfleck oben links, Abdunklung nach unten rechts
    s('radialGradient', { id: `${id}-light`, cx: 0.36, cy: 0.22, r: 0.75 },
      s('stop', { offset: '0%', 'stop-color': '#fff6e0', 'stop-opacity': 0.2 }),
      s('stop', { offset: '45%', 'stop-color': '#fff6e0', 'stop-opacity': 0.05 }),
      s('stop', { offset: '100%', 'stop-color': '#fff6e0', 'stop-opacity': 0 }),
    ),
    s('radialGradient', { id: `${id}-shade`, cx: 0.72, cy: 0.85, r: 0.8 },
      s('stop', { offset: '0%', 'stop-color': '#000', 'stop-opacity': 0.34 }),
      s('stop', { offset: '55%', 'stop-color': '#000', 'stop-opacity': 0.12 }),
      s('stop', { offset: '100%', 'stop-color': '#000', 'stop-opacity': 0 }),
    ),
    // LED-Ring: Helligkeit wandert um den Ring (oben links hell, unten rechts schwächer)
    s('linearGradient', { id: `${id}-led`, x1: 0.1, y1: 0, x2: 0.9, y2: 1 },
      s('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': 1 }),
      s('stop', { offset: '45%', 'stop-color': '#eef3ff', 'stop-opacity': 0.75 }),
      s('stop', { offset: '75%', 'stop-color': '#dfe7ff', 'stop-opacity': 0.4 }),
      s('stop', { offset: '100%', 'stop-color': '#dfe7ff', 'stop-opacity': 0.6 }),
    ),
    s('filter', { id: `${id}-glow`, x: -0.2, y: -0.2, width: 1.4, height: 1.4 },
      s('feGaussianBlur', { stdDeviation: 2.2 }),
    ),
    s('path', { id: `${id}-brand`, d: `M ${polar(174.5, -32).x} ${polar(174.5, -32).y} A 174.5 174.5 0 0 1 ${polar(174.5, 32).x} ${polar(174.5, 32).y}` }),
  );
  g.append(defs);
  // Surround mit LED-Ring
  g.append(
    // Surround reicht über den Bildrand hinaus: ganze Fläche schwarz, darauf der Verlauf
    s('rect', { x: -VIEW, y: -VIEW - TOP_MARGIN, width: 2 * VIEW, height: 2 * VIEW + TOP_MARGIN, fill: '#050505' }),
    s('circle', { r: SURROUND_R, fill: `url(#${id}-sur)` }),
    s('circle', { r: LED_R, fill: 'none', stroke: `url(#${id}-led)`, 'stroke-width': 3.4, opacity: 0.6, filter: `url(#${id}-glow)` }),
    s('circle', { r: LED_R, fill: 'none', stroke: `url(#${id}-led)`, 'stroke-width': 1.1, opacity: 0.95 }),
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
  const tp = s('textPath', { href: `#${id}-brand`, startOffset: '50%', 'text-anchor': 'middle' }, 'WILLIMAU');
  brand.append(tp);
  g.append(brand);
  // Licht und Schatten über Board und Surround-Innenkante
  g.append(
    s('circle', { r: LED_R - 2, fill: `url(#${id}-light)`, 'pointer-events': 'none' }),
    s('circle', { r: LED_R - 2, fill: `url(#${id}-shade)`, 'pointer-events': 'none' }),
  );
  return g;
}

export type ThrowSpeed = 'realistic' | 'fast';

/** Zeitplan je Pfeil (ms); dazu kommt die Pause zwischen den Pfeilen im Spiel-Screen. */
export const THROW_TIMING: Record<ThrowSpeed, { aim: number; hold: number; pause: number; tumble: number }> = {
  realistic: { aim: 1000, hold: 450, pause: 2900, tumble: 850 },
  fast: { aim: 280, hold: 160, pause: 900, tumble: 520 },
};

/** Flugdauer (ms): Zeitlupe (gut zu sehen) oder echt (~0,15 s wie ein echter Pfeil). */
export const FLIGHT_MS: Record<'slowmo' | 'real', number> = { slowmo: 420, real: 150 };

export interface AIBoardOptions {
  speed: ThrowSpeed;
  flight: 'slowmo' | 'real';
}

export interface AIBoard {
  el: HTMLElement;
  /** Animiert einen bereits aufgelösten Wurf (Zielen, Flug, Einschlag bzw. Ablenker/Bouncer/Robin Hood). */
  throwDart(shot: Shot, res: ResolvedThrow): Promise<void>;
  /** Pfeile ziehen (ausblenden). */
  pullOut(): Promise<void>;
  /** Wurde per Tipp vorgespult? */
  skipped(): boolean;
  /** Abbrechen (Undo, Bildschirm verlassen). */
  cancel(): void;
}

// ---------- 3D-Pfeil ----------
/** Geometrie entlang der Achse (mm ab Spitze) und Radien. */
const DART = {
  tipEnd: 26, barrelEnd: 74, shaftEnd: 108,
  flightFront: 100, flightMid: 116, flightBack: 140, flightR: 18,
};

const fmt2 = (n: number) => n.toFixed(2);

/** Pfeil aus der 3D-Lage zeichnen (Painter-Reihenfolge nach Tiefe). */
function renderDart(g: SVGGElement, pose: DartPose) {
  const at = (d: number, radial?: Vec3, r = 0) => {
    let p = vec.add(pose.tip, vec.mul(pose.u, d));
    if (radial) p = vec.add(p, vec.mul(radial, r));
    return p;
  };
  const P = (v: Vec3) => project(v);
  const seg = (d1: number, d2: number, width: number, color: string, outline = '#202328') => {
    const a = P(at(d1)), b = P(at(d2));
    const w = width * (a.s + b.s) / 2;
    return [
      s('line', { x1: fmt2(a.x), y1: fmt2(a.y), x2: fmt2(b.x), y2: fmt2(b.y), stroke: outline, 'stroke-width': fmt2(w + 1.2), 'stroke-linecap': 'round' }),
      s('line', { x1: fmt2(a.x), y1: fmt2(a.y), x2: fmt2(b.x), y2: fmt2(b.y), stroke: color, 'stroke-width': fmt2(w), 'stroke-linecap': 'round' }),
    ];
  };
  // vier Flights, um den Drall gedreht
  const wings = [0, 1, 2, 3].map((k) => {
    const ang = (k * Math.PI) / 2;
    const dir = vec.add(vec.mul(pose.e1, Math.cos(ang)), vec.mul(pose.e2, Math.sin(ang)));
    const pts = [at(DART.flightFront), at(DART.flightMid, dir, DART.flightR * 0.92), at(DART.flightBack, dir, DART.flightR), at(DART.flightBack)];
    // Helligkeit: Flügel, die zur Kamera zeigen, hell; von der Kante dunkler
    const n = vec.norm(vec.cross(pose.u, dir));
    const light = 0.55 + 0.45 * Math.abs(n.z);
    const pr = pts.map(P);
    const d = `M ${pr.map((q) => `${fmt2(q.x)} ${fmt2(q.y)}`).join(' L ')} Z`;
    const col = `hsl(27 100% ${Math.round(38 + 22 * light)}%)`;
    return { z: dir.z, el: s('path', { d, fill: col, stroke: '#5a2400', 'stroke-width': 0.6, 'stroke-linejoin': 'round' }) };
  });
  // Rändel auf dem Barrel
  const knurl: SVGElement[] = [];
  for (let d = DART.tipEnd + 8; d < DART.barrelEnd - 6; d += 5) {
    const a = P(at(d)), b = P(at(d + 1.5));
    const w = 6.6 * a.s;
    knurl.push(s('line', { x1: fmt2(a.x), y1: fmt2(a.y), x2: fmt2(b.x), y2: fmt2(b.y), stroke: '#6f757e', 'stroke-width': fmt2(w), 'stroke-linecap': 'butt', opacity: 0.55 }));
  }
  // Stahlspitze: dünner, spitz zulaufender Keil (vorn ~0, am Barrel ~2 mm)
  const t0 = P(at(0)), t1 = P(at(DART.tipEnd));
  const dx = t1.x - t0.x, dy = t1.y - t0.y, dl = Math.hypot(dx, dy) || 1;
  const nx = -dy / dl, ny = dx / dl, hw = 1.0 * t1.s;
  const tipPoly = s('path', {
    d: `M ${fmt2(t0.x)} ${fmt2(t0.y)} L ${fmt2(t1.x + nx * hw)} ${fmt2(t1.y + ny * hw)} L ${fmt2(t1.x - nx * hw)} ${fmt2(t1.y - ny * hw)} Z`,
    fill: '#e4e8ee', stroke: '#4a4f57', 'stroke-width': 0.35, 'stroke-linejoin': 'round',
  });
  const body = [
    tipPoly,
    ...seg(DART.tipEnd, DART.barrelEnd, 6.6, '#bcc2ca'), // Barrel
    ...knurl,
    ...seg(DART.barrelEnd, DART.shaftEnd, 4.2, '#2a2d33', '#111'), // Schaft
  ];
  g.replaceChildren(
    ...wings.filter((w) => w.z < 0).map((w) => w.el),
    ...body,
    ...wings.filter((w) => w.z >= 0).map((w) => w.el),
  );
}

/** Schatten des Pfeils auf der Scheibe (Licht von oben). */
function renderShadow(g: SVGGElement, pose: DartPose) {
  const at = (d: number) => shadowOf(vec.add(pose.tip, vec.mul(pose.u, d)));
  const a = at(0), b = at(DART.shaftEnd), c = at(DART.flightBack);
  const perp = { x: -(c.y - a.y), y: c.x - a.x };
  const l = Math.hypot(perp.x, perp.y) || 1;
  const w = (DART.flightR * 0.8) / l;
  g.replaceChildren(
    s('line', { x1: fmt2(a.x), y1: fmt2(a.y), x2: fmt2(b.x), y2: fmt2(b.y), stroke: '#000', 'stroke-width': 5, 'stroke-linecap': 'round' }),
    s('path', { d: `M ${fmt2(b.x)} ${fmt2(b.y)} L ${fmt2(c.x + perp.x * w)} ${fmt2(c.y + perp.y * w)} L ${fmt2(c.x - perp.x * w)} ${fmt2(c.y - perp.y * w)} Z`, fill: '#000' }),
  );
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function aiBoard(opts: AIBoardOptions = { speed: 'realistic', flight: 'slowmo' }): AIBoard {
  const wrap = document.createElement('div');
  wrap.className = 'board-wrap ai-board';
  wrap.style.aspectRatio = `${2 * VIEW} / ${2 * VIEW + TOP_MARGIN}`;
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', 'KI wirft – antippen zum Vorspulen');
  wrap.dataset.haptic = 'off';
  // oben Platz für Pfeile, die am oberen Rand stecken (Heck ragt nach oben)
  const svg = s('svg', { class: 'board', viewBox: `${-VIEW} ${-VIEW - TOP_MARGIN} ${2 * VIEW} ${2 * VIEW + TOP_MARGIN}` });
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
  wrap.append(svg, label);

  let skip = false;
  let cancelled = false;
  let cx = 0, cy = 120; // Startposition des Fadenkreuzes (unten)
  wrap.addEventListener('pointerdown', () => {
    skip = true;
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

  const showLabel = (text: string) => {
    label.textContent = text;
    label.classList.remove('show');
    void label.offsetWidth;
    label.classList.add('show');
  };

  return {
    el: wrap,
    skipped: () => skip,
    cancel: () => { cancelled = true; },
    async throwDart(shot: Shot, res: ResolvedThrow) {
      if (cancelled) return;
      const tm0 = THROW_TIMING[skip ? 'fast' : opts.speed];
      // Zielen dauert unterschiedlich lange, aufs Doppel (Checkout) spürbar länger
      const onDouble = shot.target.ring === 'D' || shot.target.ring === 'DB';
      const tm = { ...tm0, aim: tm0.aim * (0.75 + Math.random() * 0.6) * (onDouble && !skip ? 1.35 : 1) };
      const flightMs = skip ? Math.min(140, FLIGHT_MS[opts.flight]) : FLIGHT_MS[opts.flight];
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

      // 2. Flug: 3D-Bahn bis zur Berührung (Scheibe oder steckender Pfeil)
      const th = res.th;
      const kind = res.contact.kind;
      const dart = s('g', { class: 'ai-dart', opacity: 0 });
      const shadow = s('g', { opacity: 0 });
      darts.append(dart);
      shadows.append(shadow);
      trail.setAttribute('opacity', '0.45');
      const trailPts: string[] = [];
      const tc = res.tContact;
      await tween(flightMs * tc, (tau) => {
        const t = tau * tc;
        const pose = poseAt(th, t);
        renderDart(dart, pose);
        dart.setAttribute('opacity', String(Math.min(1, t * 5)));
        // Schatten erscheint, wenn der Pfeil der Scheibe nahe kommt
        renderShadow(shadow, pose);
        shadow.setAttribute('opacity', String(0.3 * Math.max(0, (t - 0.75) / 0.25)));
        const tp = project(tipAt(th, t));
        trailPts.push(`${tp.x.toFixed(1)} ${tp.y.toFixed(1)}`);
        trail.setAttribute('d', `M ${trailPts.join(' L ')}`);
      });
      if (cancelled) return;
      cross.setAttribute('opacity', '0');
      void tween(450, (t) => trail.setAttribute('opacity', String(0.45 * (1 - t))));
      const contactPose = poseAt(th, tc);

      // Treffer-Geräusch: Metall (Spitze/Barrel/Schaft) oder Kunststoff (Flights)
      const surface = res.contact.surface;
      const hitSound = (vol: number) => {
        if (surface === 'edge') return edgeBrrck(vol);
        if (surface === 'wire' || surface === 'number' || surface === 'wall') return hardTock(vol);
        return res.contact.part === 'flight' ? scrape(vol * 1.4) : klack(vol);
      };

      if (kind === 'bounce') {
        // 3a. Bouncer: Klack, Pfeil springt zurück, überschlägt sich und fällt aus dem Bild – dann Aufprall am Boden
        hitSound(skip ? 0.6 : 1);
        shadow.remove();
        showLabel(surface === 'dart' || !surface ? t('game.bouncer') : t('game.bounceOut'));
        const side = Math.random() < 0.5 ? -1 : 1;
        const p0 = contactPose.tip;
        const flip = 1.6 + Math.random() * 1.6; // Überschläge (halbe Umdrehungen)
        await tween(skip ? 220 : tm.tumble, (t) => {
          const tip: Vec3 = {
            x: p0.x + side * (30 + 40 * t) * t,
            y: p0.y - 70 * t + 620 * t * t,
            z: Math.max(0, p0.z + 260 * t - 120 * t * t),
          };
          const a = Math.PI * flip * t;
          const u0 = contactPose.u;
          const u = vec.norm({ x: u0.x + side * Math.sin(a) * 0.6, y: u0.y * Math.cos(a) + Math.sin(a), z: u0.z * Math.cos(a) });
          renderDart(dart, { ...contactPose, tip, u });
          dart.setAttribute('opacity', String(1 - Math.max(0, (t - 0.8) / 0.2)));
        });
        dart.remove();
        if (cancelled) return;
        await wait(skip ? 40 : 160);
        floorDrop(skip ? 0.6 : 1);
        await wait(tm.hold);
        return;
      }

      if (kind === 'deflect') {
        // 3b. Ablenker: Klack am anderen Pfeil, kurz seitlich wegrutschen, dann steckt er daneben
        hitSound(skip ? 0.5 : 0.8);
        const final = res.pose!;
        const from = contactPose;
        await tween(skip ? 60 : 110, (t) => {
          const tip = { x: from.tip.x + (final.tip.x - from.tip.x) * t, y: from.tip.y + (final.tip.y - from.tip.y) * t, z: from.tip.z * (1 - t) };
          const u = vec.norm(vec.add(vec.mul(from.u, 1 - t), vec.mul(final.u, t)));
          const pose = { ...final, tip, u };
          renderDart(dart, pose);
          renderShadow(shadow, pose);
        });
        if (cancelled) return;
      }

      const final = res.pose!;
      renderDart(dart, final);
      renderShadow(shadow, final);
      shadow.setAttribute('opacity', kind === 'robin' ? '0.2' : '0.3');
      // 3. Einschlag
      if (kind === 'robin') {
        robinTock(skip ? 0.6 : 1);
        showLabel(t('game.robinHood'));
      } else {
        // Flights eines steckenden Pfeils gestreift: kurzes Schrappen unmittelbar vor dem Einschlag
        if (res.contact.brush && kind === 'clean') scrape(skip ? 0.5 : 0.8);
        if (surface === 'foam') foamPff(skip ? 0.6 : 1);
        else plop(skip ? 0.6 : 1);
        const ripple = s('circle', { cx: final.tip.x, cy: final.tip.y, r: 3, fill: 'none', stroke: '#fff', 'stroke-width': 1.2, opacity: 0.9 });
        shadows.append(ripple);
        void tween(260, (t) => {
          ripple.setAttribute('r', String(3 + t * 14));
          ripple.setAttribute('opacity', String(0.9 * (1 - t)));
          if (t >= 1) ripple.remove();
        });
        showLabel(dartLabel(res.dart));
      }
      await wait(tm.hold);
    },
    async pullOut() {
      cross.setAttribute('opacity', '0');
      // Bild der fertigen Aufnahme stehen lassen, dann Pfeile ziehen
      await wait(THROW_TIMING[opts.speed].pause);
      const list = [...darts.children, ...shadows.children];
      await tween(380, (t) => list.forEach((d) => d.setAttribute('opacity', String((d.parentNode === shadows ? 0.3 : 1) * (1 - t)))));
      darts.replaceChildren();
      shadows.replaceChildren();
      trail.setAttribute('d', '');
      label.classList.remove('show');
      cx = 0;
      cy = 120;
    },
  };
}
