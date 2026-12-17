// Kleine DOM-Helfer ohne Framework
import { t } from '../i18n';
type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown> & { class?: string; style?: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'class') {
        el.className = String(v);
      } else if (k === 'style') {
        el.setAttribute('style', String(v));
      } else if (k in el && typeof v !== 'string') {
        (el as unknown as Record<string, unknown>)[k] = v;
      } else {
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs?: Record<string, string | number | undefined>, ...children: (SVGElement | string | null)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v));
  for (const c of children) {
    if (c === null) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

export function clear(el: Element) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Header-Leiste mit Zurück-Button. */
export function header(title: string, backHref: string | null = '#/', extra?: Node): HTMLElement {
  return h('header', { class: 'topbar' },
    backHref ? h('a', { class: 'btn icon', href: backHref, 'aria-label': t('back') }, '‹') : h('span', { class: 'spacer' }),
    h('h1', null, title),
    extra ?? h('span', { class: 'spacer' }),
  );
}

let toastTimer: number | undefined;
export function toast(msg: string, ms = 2200) {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('show'), ms);
}

/** Modaler Dialog mit Auswahlbuttons. Liefert den Wert des gewählten Buttons oder null (Abbrechen). */
export function choose<T>(title: string, options: { label: string; value: T; cls?: string }[], opts: { cancel?: boolean; body?: Node } = {}): Promise<T | null> {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const close = (v: T | null) => {
      overlay.remove();
      prevFocus?.focus?.();
      resolve(v);
    };
    const dialog = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h2', null, title),
      opts.body ?? null,
      h('div', { class: 'dialog-buttons' },
        options.map((o) => h('button', { class: `btn big ${o.cls ?? ''}`, onclick: () => close(o.value) }, o.label)),
      ),
      opts.cancel !== false ? h('button', { class: 'btn ghost', onclick: () => close(null) }, t('cancel')) : null,
    );
    const overlay = h('div', { class: 'overlay' }, dialog);
    document.body.appendChild(overlay);
    (dialog.querySelector('button') as HTMLButtonElement | null)?.focus();
  });
}

export async function confirmDialog(msg: string, okLabel = 'OK', danger = false): Promise<boolean> {
  const r = await choose(msg, [{ label: okLabel, value: true, cls: danger ? 'danger' : 'primary' }]);
  return r === true;
}

export function promptDialog(title: string, initial = ''): Promise<string | null> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'text', value: initial, maxlength: 24, 'aria-label': title, class: 'text-input' });
    const close = (v: string | null) => {
      overlay.remove();
      resolve(v);
    };
    const form = h('form', { class: 'dialog', onsubmit: (e: Event) => { e.preventDefault(); close(input.value.trim() || null); } },
      h('h2', null, title),
      input,
      h('div', { class: 'dialog-buttons' }, h('button', { class: 'btn big primary', type: 'submit' }, t('ok'))),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => close(null) }, t('cancel')),
    );
    const overlay = h('div', { class: 'overlay' }, form);
    document.body.appendChild(overlay);
    input.focus();
    input.select();
  });
}

export function fmt(n: number, digits = 1): string {
  return n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function pct(n: number): string {
  return `${Math.round(n * 100)} %`;
}
