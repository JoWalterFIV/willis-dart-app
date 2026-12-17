import { h, header, fmt, pct } from '../dom';
import { t } from '../../i18n';
import { listPlayers, listGames, getKV, setKV } from '../../storage/db';
import { x01Stats, doubleMatrix, doubleRoundStats, bobsStats } from '../../core/stats';
import { bobsTargets } from '../../core/bobs27';
import { doubleTargetLabel } from '../../core/dart';
import { lineChart, doubleHeatmap } from '../components/charts';

type Tab = 'x01' | 'doubleRound' | 'bobs27' | 'matrix';

const dateLabel = (ts: number) => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });

function kpi(label: string, value: string) {
  return h('div', { class: 'kpi' }, h('div', { class: 'v' }, value), h('div', { class: 'k' }, label));
}

export async function statsScreen(root: HTMLElement) {
  root.append(header(t('stats.title')));
  const players = await listPlayers(); // KI-Spieler sind nicht in den Bestenlisten
  if (players.length === 0) {
    root.append(h('p', { class: 'muted center' }, t('stats.noPlayers')));
    return;
  }
  const games = await listGames();
  let playerId = (await getKV<string>('stats:player')) ?? players[0].id;
  if (!players.some((p) => p.id === playerId)) playerId = players[0].id;
  let tab: Tab = (await getKV<Tab>('stats:tab')) ?? 'x01';

  const body = h('div');
  const select = h('select', {
    'aria-label': t('stats.player'),
    onchange: (e: Event) => { playerId = (e.target as HTMLSelectElement).value; void setKV('stats:player', playerId); render(); },
  }, players.map((p) => h('option', { value: p.id, selected: p.id === playerId }, p.name)));
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  root.append(h('div', { class: 'field' }, select), tabs, body);

  const render = () => {
    tabs.replaceChildren(...([
      ['x01', t('mode.x01')], ['doubleRound', t('mode.doubleRound')], ['bobs27', t('mode.bobs27')], ['matrix', t('stats.matrix')],
    ] as [Tab, string][]).map(([k, label]) =>
      h('button', { class: `btn ${tab === k ? 'active' : ''}`, role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; void setKV('stats:tab', k); render(); } }, label),
    ));
    body.replaceChildren();
    if (tab === 'x01') {
      const s = x01Stats(games, playerId);
      if (!s.games) return body.append(h('p', { class: 'muted center' }, t('stats.noData')));
      body.append(
        h('div', { class: 'kpis', style: 'margin-top:10px' },
          kpi(t('stats.average'), fmt(s.average)),
          kpi(t('stats.first9'), fmt(s.first9)),
          kpi(t('stats.checkoutQuote'), s.checkoutAttempts ? `${pct(s.checkoutQuote)} (${s.checkoutHits}/${s.checkoutAttempts})` : '–'),
          kpi(t('stats.highestCheckout'), s.highestCheckout ? String(s.highestCheckout) : '–'),
          kpi('100+ / 140+ / 180', `${s.count100} / ${s.count140} / ${s.count180}`),
          kpi(t('stats.bestLeg'), s.bestLeg ? String(s.bestLeg) : '–'),
          kpi(`${t('stats.games')} / ${t('stats.wins')}`, `${s.games} / ${s.wins}`),
          kpi(t('stats.legsWon'), String(s.legsWon)),
        ),
        h('h2', null, `${t('stats.trend')}: ${t('stats.average')}`),
        lineChart(s.series.map((p) => ({ label: dateLabel(p.t), v: p.avg })), { title: `${t('stats.trend')} ${t('stats.average')}` }),
      );
    } else if (tab === 'doubleRound') {
      const s = doubleRoundStats(games, playerId);
      if (!s.games) return body.append(h('p', { class: 'muted center' }, t('stats.noData')));
      body.append(
        h('div', { class: 'kpis', style: 'margin-top:10px' },
          kpi(t('stats.games'), String(s.games)),
          kpi(t('stats.best'), `${s.best}/30`),
          kpi(t('stats.avgScore'), fmt(s.avgScore)),
          kpi(t('stats.hitRate'), pct(s.hitRate)),
        ),
        h('h2', null, `${t('stats.trend')}: ${t('game.score')}`),
        lineChart(s.series.map((p) => ({ label: dateLabel(p.t), v: p.score })), { digits: 0, title: `${t('stats.trend')} ${t('game.score')}` }),
        h('h2', null, t('stats.matrix')),
        doubleHeatmap(doubleMatrix(games.filter((g) => g.mode === 'doubleRound'), playerId)),
      );
    } else if (tab === 'bobs27') {
      const s = bobsStats(games, playerId);
      if (!s.games) return body.append(h('p', { class: 'muted center' }, t('stats.noData')));
      const targets = bobsTargets(true);
      body.append(
        h('div', { class: 'kpis', style: 'margin-top:10px' },
          kpi(t('stats.games'), String(s.games)),
          kpi(t('stats.best'), String(s.best ?? '–')),
          kpi(t('stats.avgScore'), fmt(s.avgScore)),
          kpi(t('stats.reached'), s.bestReached ? doubleTargetLabel(targets[s.bestReached - 1]) : '–'),
        ),
        h('h2', null, `${t('stats.trend')}: ${t('game.score')}`),
        lineChart(s.series.map((p) => ({ label: dateLabel(p.t), v: p.score })), { digits: 0, title: `${t('stats.trend')} ${t('game.score')}` }),
        h('h2', null, `${t('stats.lastGame')}`),
        lineChart(s.lastHistory.map((v, i) => ({ label: doubleTargetLabel(targets[i]), v })), { digits: 0, title: t('stats.lastGame') }),
        h('h2', null, t('stats.matrix')),
        doubleHeatmap(doubleMatrix(games.filter((g) => g.mode === 'bobs27'), playerId)),
      );
    } else {
      body.append(
        h('p', { class: 'muted small' }, t('stats.matrixHint')),
        doubleHeatmap(doubleMatrix(games, playerId)),
      );
    }
  };
  render();
}
