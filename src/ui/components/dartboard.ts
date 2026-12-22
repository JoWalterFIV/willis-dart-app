// SVG-Dartscheibe mit Tap-Eingabe (Polarkoordinaten) und Lupe
import { s } from '../dom';
import { BOARD_ORDER, R, segmentAt } from '../../core/board';
import { type Dart, dartLabel } from '../../core/dart';
import { clickTone, haptic } from '../haptics';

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
  // Drähte
  const wires = s('g', { stroke: '#8a8f98', 'stroke-width': 0.6, fill: 'none', opacity: 0.6 });
  for (const r of [R.bull, R.outerBull, R.tripleInner, R.tripleOuter, R.doubleInner, R.doubleOuter]) wires.append(s('circle', { r }));
  g.append(wires);
  return g;
}

export function dartboard(onDart: (d: Dart) => void, opts: { magnifier: boolean; disabled?: boolean }): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'board-wrap';
  wrap.setAttribute('role', 'application');
  wrap.setAttribute('aria-label', 'Dartscheibe: auf das getroffene Segment tippen');
  const svg = s('svg', { class: 'board', viewBox: `${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}` });
  svg.append(boardGroup());
  const marker = s('circle', { r: 4, fill: 'var(--accent)', stroke: '#000', 'stroke-width': 1, opacity: 0 });
  svg.append(marker);
  wrap.append(svg);

  // Lupe
  const loupe = document.createElement('div');
  loupe.className = 'loupe';
  const LZ = 32; // halbe Kantenlänge in mm
  const lsvg = s('svg', { viewBox: `${-LZ} ${-LZ} ${2 * LZ} ${2 * LZ}` });
  const lgroup = boardGroup();
  const cross = s('g', { stroke: '#fff', 'stroke-width': 0.6 });
  const lbl = document.createElement('div');
  lbl.className = 'lbl';
  lsvg.append(lgroup, cross);
  loupe.append(lsvg, lbl);
  wrap.append(loupe);

  let active = false;
  const toBoard = (e: PointerEvent) => {
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 * VIEW - VIEW;
    const y = ((e.clientY - rect.top) / rect.height) * 2 * VIEW - VIEW;
    return { x, y, px: e.clientX - rect.left, py: e.clientY - rect.top };
  };
  const show = (e: PointerEvent) => {
    const p = toBoard(e);
    marker.setAttribute('cx', String(p.x));
    marker.setAttribute('cy', String(p.y));
    marker.setAttribute('opacity', '1');
    const d = segmentAt(p.x, -p.y);
    if (opts.magnifier) {
      loupe.classList.add('show');
      const size = 130;
      let top = p.py - size - 40;
      if (top < -20) top = p.py + 40;
      loupe.style.left = `${Math.min(Math.max(p.px - size / 2, -10), wrap.clientWidth - size + 10)}px`;
      loupe.style.top = `${top}px`;
      lsvg.setAttribute('viewBox', `${p.x - LZ} ${p.y - LZ} ${2 * LZ} ${2 * LZ}`);
      cross.replaceChildren(
        s('line', { x1: p.x - 4, y1: p.y, x2: p.x + 4, y2: p.y }),
        s('line', { x1: p.x, y1: p.y - 4, x2: p.x, y2: p.y + 4 }),
      );
      lbl.textContent = dartLabel(d);
    }
    return d;
  };

  wrap.addEventListener('pointerdown', (e) => {
    if (opts.disabled) return;
    active = true;
    wrap.setPointerCapture(e.pointerId);
    show(e);
    e.preventDefault();
  });
  wrap.addEventListener('pointermove', (e) => {
    if (active) show(e);
  });
  const end = (e: PointerEvent, commit: boolean) => {
    if (!active) return;
    active = false;
    const d = show(e);
    loupe.classList.remove('show');
    marker.setAttribute('opacity', '0');
    if (commit) {
      // Pfeil angenommen: sofort fühlbar, bevor verarbeitet/gespeichert wird
      haptic('tap');
      clickTone();
      onDart(d);
    }
  };
  wrap.addEventListener('pointerup', (e) => end(e, true));
  wrap.addEventListener('pointercancel', (e) => end(e, false));
  return wrap;
}
