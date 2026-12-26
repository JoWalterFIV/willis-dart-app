import { h, header, fmt, pct } from '../dom';
import { t } from '../../i18n';
import { listPlayers, listGames, getKV, setKV } from '../../storage/db';
import { x01Stats, doubleMatrix, doubleRoundStats, bobsStats, cricketStats } from '../../core/stats';
import { bobsTargets } from '../../core/bobs27';
import { doubleTargetLabel } from '../../core/dart';
import { listProfiles, profileIdOf } from '../../storage/profiles';
import { profileOptions } from '../components/profiles';
import { lineChart, doubleHeatmap } from '../components/charts';

type Tab = 'x01' | 'cricket' | 'doubleRound' | 'bobs27' | 'matrix';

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
  const allGames = await listGames();
  const profiles = await listProfiles();
  const ALL = 'all';
  let profile = (await getKV<string>('stats:profile')) ?? ALL;
  if (!profiles.some((p) => p.id === profile)) profile = ALL;
  let playerId = (await getKV<string>('stats:player')) ?? players[0].id;
  if (!players.some((p) => p.id === playerId)) playerId = players[0].id;
  let tab: Tab = (await getKV<Tab>('stats:tab')) ?? 'x01';

  const body = h('div');
  const select = h('select', {
    'aria-label': t('stats.player'),
    onchange: (e: Event) => { playerId = (e.target as HTMLSelectElement).value; void setKV('stats:player', playerId); render(); },
  }, players.map((p) => h('option', { value: p.id, selected: p.id === playerId }, p.name)));
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const profileSelect = h('select', {
    'aria-label': t('profile.title'),
    onchange: (e: Event) => { profile = (e.target as HTMLSelectElement).value; void setKV('stats:profile', profile); render(); },
  }, h('option', { value: ALL, selected: profile === ALL }, t('profile.all')), profileOptions(profiles, profile));
  root.append(h('div', { class: 'field' }, select, profileSelect), tabs, body);

  const render = () => {
    const games = profile === ALL ? allGames : allGames.filter((g) => profileIdOf(g, profiles) === profile);
    tabs.replaceChildren(...([
      ['x01', t('mode.x01')], ['cricket', t('mode.cricket')], ['doubleRound', t('mode.doubleRound')], ['bobs27', t('mode.bobs27')], ['matrix', t('stats.matrix')],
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
    } else if (tab === 'cricket') {
      const s = cricketStats(games, playerId);
      if (!s.games) return body.append(h('p', { class: 'muted center' }, t('stats.noData')));
      const wl = (v: 'standard' | 'cutthroat' | 'noscore') => `${s.byVariant[v].wins} / ${s.byVariant[v].losses}`;
      const maxRate = Math.max(0.0001, ...s.fieldHits.map((f) => f.rate));
      body.append(
        h('div', { class: 'kpis', style: 'margin-top:10px' },
          kpi(t('stats.mpr'), fmt(s.mpr, 2)),
          kpi(t('stats.games'), String(s.games)),
          kpi(t('stats.tripleRate'), pct(s.tripleRate)),
          kpi(t('stats.highestRound'), String(s.highestRound)),
          kpi(t('stats.nineMarks'), String(s.nineMarks)),
          kpi(t('stats.whiteHorse'), String(s.whiteHorses)),
        ),
        h('h2', null, t('stats.byVariant')),
        h('div', { class: 'kpis' },
          kpi(t('setup.variant.standard'), wl('standard')),
          kpi(t('setup.variant.cutthroat'), wl('cutthroat')),
          kpi(t('setup.variant.noscore'), wl('noscore')),
        ),
        h('h2', null, t('stats.fieldHits')),
        h('p', { class: 'muted small', style: 'margin-top:0' }, t('stats.fieldHitsHint')),
        h('div', { class: 'field-bars' }, s.fieldHits.map((f) =>
          h('div', { class: 'fbar' },
            h('span', { class: 'fl' }, f.field === 25 ? 'Bull' : String(f.field)),
            h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(f.rate / maxRate) * 100}%` })),
            h('span', { class: 'fv' }, `${pct(f.rate)} (${f.hits})`),
          ))),
        h('h2', null, `${t('stats.trend')}: MPR`),
        lineChart(s.series.map((p) => ({ label: dateLabel(p.t), v: p.mpr })), { digits: 2, title: `${t('stats.trend')} MPR` }),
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
          kpi(t('stats.hitRate'), `${pct(s.hitRate)} (${s.hits}/${s.darts})`),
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
