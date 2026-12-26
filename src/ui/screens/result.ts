import { h, header, fmt, pct } from '../dom';
import { t } from '../../i18n';
import { getGame, saveGame } from '../../storage/db';
import { computeState, undoToHuman } from '../../core/engine';
import { x01Stats, bobsStats, cricketStats } from '../../core/stats';
import { cricketMPR } from '../../core/cricket';
import { doubleTargetLabel } from '../../core/dart';
import { playerMap, playerName } from '../app';
import { rematch } from './setup';
import { go } from '../router';
import { listProfiles, profileIdOf } from '../../storage/profiles';
import { profileOptions } from '../components/profiles';

/** Quote in Prozent, darunter Treffer/Versuche; „–“ ohne Versuche. */
function rateCell(hits: number, attempts: number) {
  if (!attempts) return h('td', null, '–');
  return h('td', { class: 'rate' }, pct(hits / attempts), h('small', null, `${hits}/${attempts}`));
}

export async function resultScreen(root: HTMLElement, params: string[]) {
  const g = await getGame(params[0] ?? '');
  if (!g) return go('home', true);
  if (!g.finishedAt) return go(`game/${g.id}`, true);
  const players = await playerMap();
  const profiles = await listProfiles();
  const name = (id: string) => playerName(players.get(id));
  const st = computeState(g);

  root.append(header(t('result.title'), null));
  root.append(
    h('div', { class: 'winner' },
      h('div', { class: 'trophy', 'aria-hidden': 'true' }, '🏆'),
      h('div', { class: 'muted' }, g.winnerId ? t('result.winner') : t('result.draw')),
      g.winnerId ? h('div', { class: 'wname', style: `color:${players.get(g.winnerId)?.color ?? 'inherit'}` }, name(g.winnerId)) : null,
    ),
  );

  let table: HTMLElement;
  if (st.mode === 'x01') {
    const withSets = st.s.settings.setsToWin > 0;
    table = h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, h('th', null, ''), withSets ? h('th', null, 'Sets') : null, h('th', null, 'Legs'), h('th', null, 'Ø'), h('th', null, 'F9'), h('th', null, t('result.quote')), h('th', null, t('result.maxCheckout')), h('th', null, 'Top'))),
      h('tbody', null, st.s.players.map((p) => {
        const s = x01Stats([g], p.id);
        const top = Math.max(0, ...g.turns.filter((tt) => tt.playerId === p.id && !(tt.meta as { bust: boolean }).bust).map((tt) => (tt.meta as { scored: number }).scored));
        return h('tr', null,
          h('td', null, name(p.id)),
          withSets ? h('td', null, String(p.setsWon)) : null,
          h('td', null, String(p.totalLegsWon)),
          h('td', null, fmt(s.average)),
          h('td', null, fmt(s.first9)),
          rateCell(s.checkoutHits, s.checkoutAttempts),
          h('td', null, s.highestCheckout ? String(s.highestCheckout) : '–'),
          h('td', null, String(top)),
        );
      })),
    );
  } else if (st.mode === 'doubleRound') {
    table = h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, t('game.score')), h('th', null, t('stats.hitRate')))),
      h('tbody', null, st.s.players.map((p) => {
        return h('tr', null, h('td', null, name(p.id)), h('td', null, `${p.score}/30`), rateCell(p.score, p.hits.length));
      })),
    );
  } else if (st.mode === 'cricket') {
    const s = st.s;
    const withPts = s.settings.variant !== 'noscore';
    table = h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Legs'), withPts ? h('th', null, t('game.score')) : null, h('th', null, 'MPR'), h('th', null, 'Top'))),
      h('tbody', null, s.players.map((p) => {
        const cs = cricketStats([g], p.id);
        return h('tr', null,
          h('td', null, name(p.id)),
          h('td', null, String(p.legsWon)),
          withPts ? h('td', null, String(p.points)) : null,
          h('td', null, fmt(cricketMPR(s, p.id), 2)),
          h('td', null, String(cs.highestRound)),
        );
      })),
    );
  } else {
    const s = st.s;
    table = h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, t('game.score')), h('th', null, t('stats.hitRate')), h('th', null, t('game.target')))),
      h('tbody', null, s.players.map((p) => {
        const bs = bobsStats([g], p.id);
        return h('tr', null,
          h('td', null, name(p.id)),
          h('td', null, String(p.score)),
          rateCell(bs.hits, bs.darts),
          h('td', null, `${doubleTargetLabel(s.targets[Math.max(0, p.targetIndex - 1)])}${p.eliminated ? ' ✗' : ''}`),
        );
      })),
    );
  }
  root.append(h('div', { class: 'card tbl-scroll' }, table));
  if (st.mode === 'x01' && st.s.settings.outMode !== 'single') root.append(h('p', { class: 'muted small', style: 'margin:6px 0 0' }, t('result.quoteHint')));
  root.append(
    h('div', { class: 'field', style: 'margin-top: 14px' }, h('span', { class: 'label' }, t('profile.title')),
      h('select', {
        'aria-label': t('profile.title'),
        onchange: async (e: Event) => {
          g.profileId = (e.target as HTMLSelectElement).value;
          await saveGame(g);
        },
      }, profileOptions(profiles, profileIdOf(g, profiles))),
    ),
  );

  root.append(
    h('div', { class: 'stack', style: 'margin-top: auto; padding-top: 20px' },
      h('button', { class: 'btn big primary block', onclick: () => void rematch(g) }, `↻ ${t('result.rematch')}`),
      h('a', { class: 'btn big block', href: '#/' }, t('result.menu')),
      h('button', {
        class: 'btn ghost block',
        onclick: async () => {
          // Letzten menschlichen Wurf zurücknehmen und ins Spiel zurückkehren (KI-Würfe davor ebenfalls)
          undoToHuman(g, (id) => players.get(id)?.isAI ?? false);
          await saveGame(g);
          go(`game/${g.id}`, true);
        },
      }, `↶ ${t('result.undoLast')}`),
    ),
  );
}
