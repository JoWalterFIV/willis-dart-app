// Einfache SVG-Diagramme ohne Bibliothek: Verlaufslinie und Doppel-Heatmap
import { h, s, fmt, pct } from '../dom';
import { MATRIX_TARGETS, type DoubleMatrix } from '../../core/stats';
import { doubleTargetLabel } from '../../core/dart';

/** Verlaufslinie (eine Serie, keine Legende). Tippen/Hover zeigt den Wert. */
export function lineChart(values: { label: string; v: number }[], opts: { digits?: number; title: string }): HTMLElement {
  const W = 340, H = 170, padL = 34, padR = 10, padT = 14, padB = 22;
  const wrap = h('figure', { style: 'margin:0; position:relative' });
  if (values.length === 0) return wrap;
  const vs = values.map((x) => x.v);
  let min = Math.min(...vs), max = Math.max(...vs);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  min = Math.floor(min - span * 0.1);
  max = Math.ceil(max + span * 0.1);
  const X = (i: number) => padL + (values.length === 1 ? (W - padL - padR) / 2 : (i / (values.length - 1)) * (W - padL - padR));
  const Y = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);

  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.title });
  // Gitter (zurückhaltend): 3 Linien
  for (const v of [min, (min + max) / 2, max]) {
    svg.append(
      s('line', { class: 'axis', x1: padL, x2: W - padR, y1: Y(v), y2: Y(v), 'stroke-width': 1 }),
      s('text', { class: 'lbl', x: padL - 4, y: Y(v) + 4, 'text-anchor': 'end' }, fmt(v, 0)),
    );
  }
  svg.append(s('text', { class: 'lbl', x: padL, y: H - 6 }, values[0].label));
  if (values.length > 1) svg.append(s('text', { class: 'lbl', x: W - padR, y: H - 6, 'text-anchor': 'end' }, values[values.length - 1].label));
  const d = values.map((p, i) => `${i ? 'L' : 'M'} ${X(i).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(' ');
  svg.append(s('path', { class: 'line', d }));

  const tip = h('div', { class: 'small', style: 'position:absolute; top:4px; right:8px; font-weight:700' });
  const marker = s('circle', { r: 6, fill: 'var(--accent)', stroke: 'var(--bg2)', 'stroke-width': 2, opacity: 0 });
  values.forEach((p, i) => {
    if (values.length <= 30) svg.append(s('circle', { class: 'pt', cx: X(i), cy: Y(p.v), r: 4, stroke: 'var(--bg2)', 'stroke-width': 2 }));
  });
  svg.append(marker);
  const pick = (e: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    values.forEach((_, i) => { if (Math.abs(X(i) - x) < Math.abs(X(best) - x)) best = i; });
    marker.setAttribute('cx', String(X(best)));
    marker.setAttribute('cy', String(Y(values[best].v)));
    marker.setAttribute('opacity', '1');
    tip.textContent = `${values[best].label}: ${fmt(values[best].v, opts.digits ?? 1)}`;
  };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', pick);
  wrap.append(svg, tip);
  return wrap;
}

/** Heatmap D1–D20 + Bull: eine Farbe (grün), hell → dunkel nach Trefferquote; Werte stehen in jeder Zelle. */
export function doubleHeatmap(m: DoubleMatrix): HTMLElement {
  return h('div', { class: 'heat', role: 'table', 'aria-label': 'Doppel-Matrix' },
    MATRIX_TARGETS.map((tg) => {
      const c = m.get(tg)!;
      const rate = c.attempts ? c.hits / c.attempts : 0;
      const strength = c.attempts ? Math.round(12 + rate * 78) : 0;
      const bg = c.attempts ? `color-mix(in oklab, var(--green) ${strength}%, var(--bg2))` : 'var(--bg2)';
      const fg = strength > 55 ? '#fff' : 'var(--fg)';
      return h('div', { class: 'cell', role: 'cell', style: `background:${bg}; color:${fg}`, title: `${doubleTargetLabel(tg)}: ${c.hits}/${c.attempts}` },
        h('b', null, doubleTargetLabel(tg)),
        h('span', null, c.attempts ? pct(rate) : '–'),
        h('span', { style: 'opacity:.8' }, c.attempts ? `${c.hits}/${c.attempts}` : ''),
      );
    }),
  );
}
