// Segment-Keypad: Modifier Single/Double/Triple, 1–20, 25, Bull, Miss
import { h } from '../dom';
import { t } from '../../i18n';
import type { Dart } from '../../core/dart';

export function keypad(onDart: (d: Dart) => void, disabled = false): HTMLElement {
  let mod: 'S' | 'D' | 'T' = 'S';
  const wrap = h('div', { class: 'keypad', role: 'group', 'aria-label': 'Segment-Keypad' });

  const render = () => {
    const modBtn = (m: 'S' | 'D' | 'T', label: string, cls: string) =>
      h('button', {
        class: `btn ${cls} ${mod === m ? 'active' : ''}`, 'aria-pressed': String(mod === m), disabled,
        onclick: () => { mod = mod === m ? 'S' : m; render(); },
      }, label);
    const fire = (d: Dart) => {
      mod = 'S';
      render();
      onDart(d);
    };
    const nums = Array.from({ length: 20 }, (_, i) => i + 1).map((n) =>
      h('button', {
        class: 'btn', 'data-haptic': 'throw', disabled, 'aria-label': `${mod === 'S' ? '' : mod === 'D' ? 'Double ' : 'Triple '}${n}`,
        onclick: () => fire({ ring: mod, number: n }),
      }, `${mod === 'S' ? '' : mod}${n}`),
    );
    wrap.replaceChildren(
      h('div', { class: 'mods' }, modBtn('S', t('game.single'), 's'), modBtn('D', t('game.double'), 'd'), modBtn('T', t('game.triple'), 't')),
      ...nums,
      h('button', { class: 'btn', 'data-haptic': 'throw', disabled: disabled || mod === 'T', onclick: () => fire(mod === 'D' ? { ring: 'DB', number: null } : { ring: 'SB', number: null }) }, mod === 'D' ? 'Bull' : '25'),
      h('button', { class: 'btn wide', 'data-haptic': 'throw', disabled, onclick: () => fire({ ring: 'DB', number: null }) }, t('game.bull')),
      h('button', { class: 'btn wide miss', 'data-haptic': 'throw', disabled, onclick: () => fire({ ring: 'MISS', number: null }) }, t('game.miss')),
    );
  };
  render();
  return wrap;
}

/** Cricket-Keypad: 15–20, 25, Bull, Miss + Modifier; „Andere Zahl" (zählt wie Miss) und „Rest daneben". */
export function cricketKeypad(
  onDart: (d: Dart, other?: boolean) => void,
  onEndVisit: () => void,
  opts: { disabled?: boolean; canEndVisit?: boolean; dead?: (field: number) => boolean } = {},
): HTMLElement {
  let mod: 'S' | 'D' | 'T' = 'S';
  const disabled = !!opts.disabled;
  const wrap = h('div', { class: 'keypad cricket-pad', role: 'group', 'aria-label': 'Cricket-Keypad' });
  const render = () => {
    const modBtn = (m: 'S' | 'D' | 'T', label: string, cls: string) =>
      h('button', {
        class: `btn ${cls} ${mod === m ? 'active' : ''}`, 'aria-pressed': String(mod === m), disabled,
        onclick: () => { mod = mod === m ? 'S' : m; render(); },
      }, label);
    const fire = (d: Dart, other = false) => {
      mod = 'S';
      render();
      onDart(d, other);
    };
    const nums = [20, 19, 18, 17, 16, 15].map((n) =>
      h('button', {
        class: `btn ${opts.dead?.(n) ? 'dead' : ''}`, 'data-haptic': 'throw', disabled,
        'aria-label': `${mod === 'S' ? '' : mod === 'D' ? 'Double ' : 'Triple '}${n}`,
        onclick: () => fire({ ring: mod, number: n }),
      }, `${mod === 'S' ? '' : mod}${n}`),
    );
    const bullDead = opts.dead?.(25) ? 'dead' : '';
    wrap.replaceChildren(
      h('div', { class: 'mods' }, modBtn('S', t('game.single'), 's'), modBtn('D', t('game.double'), 'd'), modBtn('T', t('game.triple'), 't')),
      ...nums,
      h('button', { class: `btn ${bullDead}`, 'data-haptic': 'throw', disabled: disabled || mod === 'T', onclick: () => fire(mod === 'D' ? { ring: 'DB', number: null } : { ring: 'SB', number: null }) }, mod === 'D' ? 'Bull' : '25'),
      h('button', { class: `btn ${bullDead}`, 'data-haptic': 'throw', disabled, onclick: () => fire({ ring: 'DB', number: null }) }, t('game.bull')),
      h('button', { class: 'btn miss', 'data-haptic': 'throw', disabled, onclick: () => fire({ ring: 'MISS', number: null }) }, t('game.miss')),
      h('button', { class: 'btn wide small-txt', 'data-haptic': 'throw', disabled, onclick: () => fire({ ring: 'MISS', number: null }, true) }, t('game.otherNumber')),
      h('button', { class: 'btn small-txt', 'data-haptic': 'throw', disabled: disabled || !opts.canEndVisit, onclick: () => onEndVisit() }, t('game.endVisit')),
    );
  };
  render();
  return wrap;
}

/** Aufnahme-Eingabe (Summe 0–180). */
export function visitPad(onSubmit: (score: number) => void, validate: (score: number) => boolean, disabled = false): HTMLElement {
  let val = '';
  const display = h('div', { class: 'display', 'aria-live': 'polite' }, '0');
  const wrap = h('div', { class: 'visitpad', role: 'group', 'aria-label': 'Aufnahme-Eingabe' });
  const okBtn = h('button', { class: 'btn primary', 'data-haptic': 'throw', disabled, onclick: () => submit() }, 'OK');
  const update = () => {
    display.textContent = val || '0';
    const n = Number(val || '0');
    display.classList.toggle('invalid', val !== '' && !validate(n));
  };
  const press = (d: string) => {
    if ((val + d).length > 3 || Number(val + d) > 180) return;
    val = val === '0' ? d : val + d;
    update();
  };
  const submit = () => {
    const n = Number(val || '0');
    if (!validate(n)) {
      display.classList.add('invalid');
      return;
    }
    val = '';
    update();
    onSubmit(n);
  };
  wrap.append(
    display,
    ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => h('button', { class: 'btn', disabled, onclick: () => press(d) }, d)),
    h('button', { class: 'btn', disabled, 'aria-label': 'Löschen', onclick: () => { val = val.slice(0, -1); update(); } }, '⌫'),
    h('button', { class: 'btn', disabled, onclick: () => press('0') }, '0'),
    okBtn,
  );
  return wrap;
}
