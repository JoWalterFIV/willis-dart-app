import { h, header, confirmDialog, promptDialog, toast } from '../dom';
import { t } from '../../i18n';
import { listPlayers, createPlayer, savePlayer, deletePlayer } from '../../storage/db';
import type { Player } from '../../core/dart';
import { go } from '../router';

export const PLAYER_COLORS = ['#ffc531', '#e0283f', '#17a37f', '#3b82f6', '#a371f7', '#ff7b72', '#39c5cf', '#f0f6fc'];

export function colorPicker(initial: string, onPick: (c: string) => void): HTMLElement {
  let cur = initial;
  const wrap = h('div', { class: 'colors', role: 'radiogroup', 'aria-label': t('players.color') });
  const render = () => {
    wrap.replaceChildren(
      ...PLAYER_COLORS.map((c) =>
        h('button', {
          class: `color-swatch ${c === cur ? 'selected' : ''}`,
          style: `background:${c}`,
          role: 'radio',
          'aria-checked': String(c === cur),
          'aria-label': c,
          type: 'button',
          onclick: () => {
            cur = c;
            onPick(c);
            render();
          },
        }),
      ),
    );
  };
  render();
  return wrap;
}

/** Dialog: neuen Spieler anlegen. */
export function newPlayerDialog(existingCount: number): Promise<Player | null> {
  return new Promise((resolve) => {
    let color = PLAYER_COLORS[existingCount % PLAYER_COLORS.length];
    const input = h('input', { type: 'text', class: 'text-input', maxlength: 24, placeholder: t('players.name'), 'aria-label': t('players.name') });
    const close = (p: Player | null) => {
      overlay.remove();
      resolve(p);
    };
    const form = h('form', {
      class: 'dialog',
      onsubmit: async (e: Event) => {
        e.preventDefault();
        const name = input.value.trim();
        if (!name) {
          toast(t('players.nameRequired'));
          return;
        }
        close(await createPlayer(name, color));
      },
    },
      h('h2', null, t('players.add')),
      input,
      colorPicker(color, (c) => (color = c)),
      h('div', { class: 'dialog-buttons' }, h('button', { class: 'btn big primary', type: 'submit' }, t('save'))),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => close(null) }, t('cancel')),
    );
    const overlay = h('div', { class: 'overlay' }, form);
    document.body.appendChild(overlay);
    input.focus();
  });
}

export async function playersScreen(root: HTMLElement) {
  const players = await listPlayers();
  root.append(header(t('players.title')));

  const list = h('div', { class: 'stack' });
  if (players.length === 0) list.append(h('p', { class: 'muted center' }, t('players.empty')));
  for (const p of players) {
    list.append(
      h('div', { class: 'list-item' },
        h('span', { class: 'dot', style: `background:${p.color}; width:24px; height:24px` }),
        h('span', { class: 'name' }, p.name),
        h('button', {
          class: 'btn', 'aria-label': `${t('players.rename')}: ${p.name}`,
          onclick: async () => {
            const name = await promptDialog(t('players.rename'), p.name);
            if (name) {
              await savePlayer({ ...p, name });
              go('players', true);
            }
          },
        }, '✎'),
        h('button', {
          class: 'btn', 'aria-label': `${t('players.color')}: ${p.name}`,
          onclick: async () => {
            const idx = (PLAYER_COLORS.indexOf(p.color) + 1) % PLAYER_COLORS.length;
            await savePlayer({ ...p, color: PLAYER_COLORS[idx] });
            go('players', true);
          },
        }, '🎨'),
        h('button', {
          class: 'btn', 'aria-label': `${t('delete')}: ${p.name}`,
          onclick: async () => {
            if (await confirmDialog(t('players.deleteConfirm', { name: p.name }), t('delete'), true)) {
              await deletePlayer(p.id);
              go('players', true);
            }
          },
        }, '🗑'),
      ),
    );
  }
  root.append(
    list,
    h('button', {
      class: 'btn big primary block', style: 'margin-top: 16px',
      onclick: async () => {
        if (await newPlayerDialog(players.length)) go('players', true);
      },
    }, `+ ${t('players.add')}`),
  );
}
