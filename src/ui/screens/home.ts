import { h, confirmDialog } from '../dom';
import { t } from '../../i18n';
import { getOpenGame, deleteGame } from '../../storage/db';
import { playerMap, playerName } from '../app';
import type { GameMode } from '../../core/dart';
import { go } from '../router';

const MODES: GameMode[] = ['x01', 'cricket', 'doubleRound', 'bobs27'];

export async function homeScreen(root: HTMLElement) {
  const open = await getOpenGame();
  const players = await playerMap();

  root.append(
    h('div', { class: 'hero' },
      h('img', { src: `${import.meta.env.BASE_URL}willis-dart-icon.svg`, alt: '' }),
      h('h1', null, t('appName')),
    ),
  );

  if (open) {
    const names = open.playerIds.map((id) => playerName(players.get(id))).join(' · ');
    const modeLabel = open.mode === 'x01' ? `${(open.settings as { startScore: number }).startScore}` : t(`mode.${open.mode}`);
    root.append(
      h('div', { class: 'stack card', style: 'margin-bottom: 8px' },
        h('a', { class: 'btn big primary block', href: `#/game/${open.id}` }, `▶ ${t('home.continue')}`),
        h('div', { class: 'center muted small' }, `${modeLabel} – ${names}`),
        h('button', {
          class: 'btn ghost small',
          onclick: async () => {
            if (await confirmDialog(t('home.discardConfirm'), t('delete'), true)) {
              await deleteGame(open.id);
              go('home', true);
            }
          },
        }, t('home.discard')),
      ),
    );
  }

  root.append(
    h('h2', null, t('home.chooseMode')),
    h('div', { class: 'stack' },
      MODES.map((m) =>
        h('a', { class: 'btn mode-btn block', href: `#/setup/${m}` },
          h('span', { class: 'title' }, t(`mode.${m}`)),
          h('span', { class: 'desc' }, t(`mode.${m}.desc`)),
        ),
      ),
    ),
    h('nav', { class: 'nav-grid', 'aria-label': 'Navigation' },
      h('a', { class: 'btn', href: '#/players' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '👥'), t('home.players')),
      h('a', { class: 'btn', href: '#/stats' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '📊'), t('home.stats')),
      h('a', { class: 'btn', href: '#/settings' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '⚙️'), t('home.settings')),
      h('a', { class: 'btn', href: '#/help' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '❓'), t('home.help')),
    ),
  );
}
