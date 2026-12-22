// SVG-Dartscheibe zur Anzeige der KI-Würfe: Zielen, Flug, Einschlag (mit „Plopp"), Pfeile bleiben stecken
import { s } from '../dom';
import { BOARD_ORDER, R } from '../../core/board';
import { dartLabel } from '../../core/dart';
import type { Shot } from '../../core/ai';
import { plop } from '../haptics';

const VIEW = 200; // viewBox -200..200 (mm)

function arcPath(r1: number, r2: number, a1: number, a2: number): string {
  // Winkel in Grad, 0 = oben, im Uhrzeigersinn; SVG-y nach unten
  const p = (r: number, a: number) => {
    const rad = (a * Math.PI) / 180;
    return `${(r * Math.sin(rad)).toFixed(3)} ${(-r * Math.cos(rad)).toFixed(3)}`;
  };
  return `M ${p(r1, a1)} L ${p(r2, a1)} A ${r2} ${r2} 0 0 1 ${p(r2, a2)} L ${p(r1, a2)} A ${r1} ${r1} 0 0 0 ${p(r1, a1)} Z`;
}

function boardGroup(): SVGGElement {
  const g = s('g');
  g.append(s('circle', { r: VIEW, fill: '#0a0d12' }));
  BOARD_ORDER.forEach((n, i) => {
    const a1 = i * 18 - 9, a2 = i * 18 + 9;
    const dark = i % 2 === 0; // 20 ist dunkel, Doppel/Triple rot
    const single = dark ? 'var(--board-dark)' : 'var(--board-light)';
    const ring = dark ? 'var(--red)' : 'var(--green)';
    g.append(
      s('path', { d: arcPath(R.outerBull, R.tripleInner, a1, a2), fill: single }),
      s('path', { d: arcPath(R.tripleInner, R.tripleOuter, a1, a2), fill: ring }),
      s('path', { d: arcPath(R.tripleOuter, R.doubleInner, a1, a2), fill: single }),
      s('path', { d: arcPath(R.doubleInner, R.doubleOuter, a1, a2), fill: ring }),
    );
    const rad = (i * 18 * Math.PI) / 180;
    g.append(s('text', { class: 'board-num', x: (185 * Math.sin(rad)).toFixed(2), y: (-185 * Math.cos(rad)).toFixed(2) }, String(n)));
  });
  g.append(
    s('circle', { r: R.outerBull, fill: 'var(--green)' }),
    s('circle', { r: R.bull, fill: 'var(--red)' }),
  );
  const wires = s('g', { stroke: '#8a8f98', 'stroke-width': 0.6, fill: 'none', opacity: 0.6 });
  for (const r of [R.bull, R.outerBull, R.tripleInner, R.tripleOuter, R.doubleInner, R.doubleOuter]) wires.append(s('circle', { r }));
  g.append(wires);
  return g;
}

export type ThrowSpeed = 'realistic' | 'fast';

/** Zeitplan je Pfeil (ms); dazu kommt die Pause zwischen den Pfeilen im Spiel-Screen. */
export const THROW_TIMING: Record<ThrowSpeed, { aim: number; flight: number; hold: number }> = {
  realistic: { aim: 1150, flight: 320, hold: 350 },
  fast: { aim: 140, flight: 110, hold: 80 },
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

/**
 * Steckender Pfeil, leicht von oben gesehen: Spitze im Brett (Ursprung), Barrel/Schaft/Flight ragen nach oben
 * aus dem Brett; dazu ein Schatten auf dem Board. tilt = seitliche Neigung (Grad), len = Verkürzung 0.8–1.
 */
function dartSprite(tilt: number, len: number): SVGGElement {
  const L = (v: number) => (v * len).toFixed(2);
  return s('g', { transform: `rotate(${tilt.toFixed(1)})` },
    // Schatten (leicht versetzt nach unten rechts, auf dem Brett)
    s('line', { x1: 0, y1: 0, x2: (5 * len).toFixed(2), y2: L(-26), stroke: '#000', 'stroke-width': 3.2, opacity: 0.35, 'stroke-linecap': 'round' }),
    // Barrel (Metall)
    s('line', { x1: 0, y1: -1, x2: 0, y2: L(-15), stroke: '#2b2f36', 'stroke-width': 4.2, 'stroke-linecap': 'round' }),
    s('line', { x1: 0, y1: -1, x2: 0, y2: L(-15), stroke: '#c9ced6', 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
    // Schaft
    s('line', { x1: 0, y1: L(-15), x2: 0, y2: L(-27), stroke: '#1d1f24', 'stroke-width': 1.8 }),
    // Flight (Drachenform, von schräg oben gesehen)
    s('path', { d: `M 0 ${L(-25)} L ${(-6.5 * len).toFixed(2)} ${L(-33)} L 0 ${L(-41)} L ${(6.5 * len).toFixed(2)} ${L(-33)} Z`, fill: 'var(--accent)', stroke: '#000', 'stroke-width': 0.7, opacity: 0.95 }),
    s('line', { x1: 0, y1: L(-25), x2: 0, y2: L(-41), stroke: '#000', 'stroke-width': 0.6, opacity: 0.6 }),
    // Einstichpunkt
    s('circle', { r: 1.1, fill: '#111' }),
  );
}

/** Zufällige Neigung: meist moderat, gelegentlich bis zum Maximum. */
function randomTilt(max: number): number {
  const u = (Math.random() + Math.random() + Math.random()) / 3; // ~glockenförmig 0..1
  return (u * 2 - 1) * max * 1.4;
}

/** Größe des steckenden Pfeils (1 = ca. 41 mm sichtbare Länge). */
const DART_SCALE = 1.6;

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function aiBoard(): AIBoard {
  const wrap = document.createElement('div');
  wrap.className = 'board-wrap ai-board';
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', 'KI wirft – antippen zum Vorspulen');
  wrap.dataset.haptic = 'off';
  const svg = s('svg', { class: 'board', viewBox: `${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}` });
  svg.append(boardGroup());
  const darts = s('g');
  const cross = s('g', { class: 'aim', opacity: 0 },
    s('circle', { r: 11, fill: 'none', stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: -16, y1: 0, x2: -6, y2: 0, stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: 6, y1: 0, x2: 16, y2: 0, stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: 0, y1: -16, x2: 0, y2: -6, stroke: '#fff', 'stroke-width': 1.6 }),
    s('line', { x1: 0, y1: 6, x2: 0, y2: 16, stroke: '#fff', 'stroke-width': 1.6 }),
  );
  svg.append(darts, cross);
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
        const dur = skip ? Math.min(ms, 120) : ms;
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
      // 2. Flug: Pfeil kommt auf den Betrachter zu und steckt am Landepunkt
      let lx = shot.x, ly = -shot.y;
      const r = Math.hypot(lx, ly);
      if (r > VIEW - 8) { // weit daneben: am Rand zeigen
        lx = (lx / r) * (VIEW - 8);
        ly = (ly / r) * (VIEW - 8);
      }
      const tilt = Math.max(-tiltMax, Math.min(tiltMax, randomTilt(tiltMax)));
      const len = 0.82 + Math.random() * 0.18;
      const dart = s('g', { class: 'ai-dart', transform: `translate(${lx.toFixed(2)} ${ly.toFixed(2)}) scale(${DART_SCALE * 2.2})`, opacity: 0 }, dartSprite(tilt, len));
      darts.append(dart);
      await tween(tm.flight, (t) => {
        const sc = DART_SCALE * (2.2 - 1.2 * t * t);
        dart.setAttribute('transform', `translate(${lx.toFixed(2)} ${ly.toFixed(2)}) scale(${sc.toFixed(3)})`);
        dart.setAttribute('opacity', String(Math.min(1, t * 2.5)));
      });
      if (cancelled) return;
      // 3. Einschlag
      plop(skip ? 0.6 : 1);
      cross.setAttribute('opacity', '0');
      const ripple = s('circle', { cx: lx, cy: ly, r: 3, fill: 'none', stroke: '#fff', 'stroke-width': 1.2, opacity: 0.9 });
      darts.append(ripple);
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
      const list = [...darts.children];
      await tween(380, (t) => list.forEach((d) => d.setAttribute('opacity', String(1 - t))));
      darts.replaceChildren();
      label.classList.remove('show');
      cx = 0;
      cy = 120;
    },
  };
}
