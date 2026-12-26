import { h, header, toast, choose } from '../dom';
import { t } from '../../i18n';
import { listPlayers, listGames, getKV, setKV, getAIPlayer, saveGame, uid, getOpenGame, pruneOpenGames } from '../../storage/db';
import { AI_LEVELS, type AILevel, type GameMode, type GameRecord, type Player } from '../../core/dart';
import { aiLevelLabel, clampLevel, levelBelowAverage } from '../../core/ai';
import { adaptiveKey, adaptiveOf, type AdaptiveInfo } from '../../core/adaptive';
import { x01Stats } from '../../core/stats';
import { fmt } from '../dom';
import { DEFAULT_X01, type X01Settings } from '../../core/x01';
import { DEFAULT_DOUBLE_ROUND, type DoubleRoundSettings } from '../../core/doubleRound';
import { DEFAULT_BOBS27, type Bobs27Settings } from '../../core/bobs27';
import { DEFAULT_CRICKET, type CricketSettings } from '../../core/cricket';
import { newRecord } from '../../core/engine';
import { newPlayerDialog } from './players';
import { go } from '../router';
import { FUN_PROFILE, listProfiles } from '../../storage/profiles';
import { newProfileDialog, profileOptions } from '../components/profiles';

interface SetupState {
  settings: X01Settings | DoubleRoundSettings | Bobs27Settings | CricketSettings;
  selected: string[]; // menschliche Spieler in Reihenfolge
  aiOn: boolean;
  aiLevel: AILevel;
  aiAdaptive: boolean;
}

const DEFAULTS: Record<GameMode, SetupState['settings']> = {
  x01: DEFAULT_X01,
  doubleRound: DEFAULT_DOUBLE_ROUND,
  bobs27: DEFAULT_BOBS27,
  cricket: DEFAULT_CRICKET,
};

export async function loadSetup(mode: GameMode): Promise<SetupState> {
  const saved = await getKV<SetupState>(`setup:${mode}`);
  return {
    settings: { ...DEFAULTS[mode], ...(saved?.settings ?? {}) },
    selected: saved?.selected ?? [],
    aiOn: saved?.aiOn ?? false,
    aiLevel: clampLevel(saved?.aiLevel ?? 3),
    aiAdaptive: saved?.aiAdaptive ?? false,
  };
}

/** Gespeicherte mitwachsende Stufe eines Spielers. */
export async function adaptiveLevelFor(humanId: string, fallback: AILevel): Promise<AILevel> {
  const v = await getKV<number>(adaptiveKey(humanId));
  return typeof v === 'number' ? clampLevel(v) : fallback;
}

/** Revanche: bei „Mitwachsend" mit der inzwischen erreichten Stufe. */
export async function rematch(g: GameRecord) {
  const ad = adaptiveOf(g.settings);
  if (!ad) return startGame(g.mode, g.settings, g.playerIds, g.profileId);
  const lvl = await adaptiveLevelFor(ad.humanId, ad.startLevel);
  const ai = await getAIPlayer(lvl);
  const aiAdaptive: AdaptiveInfo = { humanId: ad.humanId, aiId: ai.id, startLevel: lvl };
  return startGame(g.mode, { ...g.settings, aiAdaptive }, g.playerIds.map((id) => (id === ad.aiId ? ai.id : id)), g.profileId);
}

/** Startet ein Spiel. Ist noch ein Spiel offen, wird gefragt: verwerfen, fortsetzen oder abbrechen. */
export async function startGame(mode: GameMode, settings: object, playerIds: string[], profileId?: string) {
  const open = await getOpenGame();
  if (open) {
    const pick = await choose(t('setup.openGameExists'), [
      { label: t('setup.openGameDiscard'), value: 'new' as const, cls: 'danger' },
      { label: t('home.continue'), value: 'continue' as const, cls: 'primary' },
    ]);
    if (pick === null) return;
    if (pick === 'continue') return go(`game/${open.id}`);
  }
  const g = newRecord(uid(), mode, settings, playerIds, profileId);
  await saveGame(g);
  await pruneOpenGames(g.id); // höchstens ein offenes Spiel
  go(`game/${g.id}`);
}

function toggle(label: string, value: boolean, onChange: (v: boolean) => void) {
  return h('label', { class: 'switch' },
    h('span', null, label),
    h('input', { type: 'checkbox', checked: value, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) }),
  );
}

function segmented<T>(options: { label: string; value: T }[], current: T, onPick: (v: T) => void, label: string) {
  return h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
    options.map((o) =>
      h('button', {
        class: `btn ${o.value === current ? 'active' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(o.value === current),
        onclick: () => onPick(o.value),
      }, o.label),
    ),
  );
}

export async function setupScreen(root: HTMLElement, params: string[]) {
  const mode = (params[0] as GameMode) || 'x01';
  if (!['x01', 'doubleRound', 'bobs27', 'cricket'].includes(mode)) return go('home', true);
  let players: Player[] = await listPlayers();
  const games = await listGames();
  const st = await loadSetup(mode);
  // Startet bewusst immer mit „Just for fun“, damit nichts versehentlich in einem ernsthaften Profil landet
  let profiles = await listProfiles();
  let profileId = FUN_PROFILE.id;
  st.selected = st.selected.filter((id) => players.some((p) => p.id === id));
  if (st.selected.length === 0 && players.length > 0) st.selected = [players[0].id];

  const body = h('div', { class: 'grow' });
  root.append(header(`${t('setup.title')}: ${t(`mode.${mode}`)}`), body);

  const total = () => st.selected.length + (st.aiOn ? 1 : 0);

  // Mitwachsende Stufen der Spieler (vorab geladen)
  const adaptiveLevels = new Map<string, AILevel>();
  for (const p of players) adaptiveLevels.set(p.id, await adaptiveLevelFor(p.id, st.aiLevel));

  const render = () => {
    body.replaceChildren();
    const s = st.settings;

    if (mode === 'x01') {
      const x = s as X01Settings;
      const presets = [301, 501, 701, 901];
      const custom = h('input', {
        type: 'number', inputmode: 'numeric', min: 2, max: 9999, value: presets.includes(x.startScore) ? '' : String(x.startScore),
        placeholder: t('setup.custom'), 'aria-label': t('setup.custom'), style: 'max-width: 110px',
        onchange: (e: Event) => {
          const v = parseInt((e.target as HTMLInputElement).value, 10);
          if (v >= 2 && v <= 9999) { x.startScore = v; render(); }
        },
      });
      body.append(
        h('div', { class: 'field' }, h('span', { class: 'label' }, t('setup.startScore')),
          h('div', { class: 'seg' },
            presets.map((p) => h('button', { class: `btn ${x.startScore === p ? 'active' : ''}`, type: 'button', onclick: () => { x.startScore = p; render(); } }, String(p))),
            custom,
          ),
        ),
        h('div', { class: 'field' }, h('span', { class: 'label' }, t('setup.out')),
          segmented([
            { label: t('setup.out.double'), value: 'double' as const },
            { label: t('setup.out.single'), value: 'single' as const },
            { label: t('setup.out.master'), value: 'master' as const },
          ], x.outMode, (v) => { x.outMode = v; render(); }, t('setup.out')),
        ),
        toggle(t('setup.doubleIn'), x.doubleIn, (v) => { x.doubleIn = v; }),
        h('div', { class: 'row', style: 'margin-top: 12px' },
          h('div', { class: 'field' }, h('label', null, t('setup.legs')),
            h('select', { onchange: (e: Event) => { x.legsToWin = Number((e.target as HTMLSelectElement).value); } },
              [1, 2, 3, 4, 5, 6, 7, 9, 11].map((n) => h('option', { value: n, selected: n === x.legsToWin }, String(n))),
            ),
          ),
          h('div', { class: 'field' }, h('label', null, t('setup.sets')),
            h('select', { onchange: (e: Event) => { x.setsToWin = Number((e.target as HTMLSelectElement).value); } },
              [0, 1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === x.setsToWin }, String(n))),
            ),
          ),
        ),
      );
    } else if (mode === 'cricket') {
      const c = s as CricketSettings;
      body.append(
        h('div', { class: 'field' }, h('span', { class: 'label' }, t('setup.variant')),
          segmented([
            { label: t('setup.variant.standard'), value: 'standard' as const },
            { label: t('setup.variant.cutthroat'), value: 'cutthroat' as const },
            { label: t('setup.variant.noscore'), value: 'noscore' as const },
          ], c.variant, (v) => { c.variant = v; render(); }, t('setup.variant')),
        ),
        h('p', { class: 'muted small', style: 'margin:4px 0 0' }, t(`setup.variantHint.${c.variant}`)),
        h('div', { class: 'row', style: 'margin-top: 12px' },
          h('div', { class: 'field' }, h('label', null, t('setup.legs')),
            h('select', { onchange: (e: Event) => { c.legs = Number((e.target as HTMLSelectElement).value); } },
              [1, 2, 3, 4, 5, 6, 7].map((n) => h('option', { value: n, selected: n === c.legs }, String(n))),
            ),
          ),
        ),
      );
    } else if (mode === 'doubleRound') {
      const d = s as DoubleRoundSettings;
      body.append(toggle(t('setup.sbCounts'), d.sbCounts, (v) => { d.sbCounts = v; }));
    } else {
      const b = s as Bobs27Settings;
      body.append(
        toggle(t('setup.withBull'), b.withBull, (v) => { b.withBull = v; }),
        toggle(t('setup.continueNegative'), b.continueNegative, (v) => { b.continueNegative = v; }),
      );
    }

    // Spielerauswahl & Reihenfolge
    body.append(h('h2', null, t('setup.players')), h('p', { class: 'muted small', style: 'margin-top:0' }, t('setup.playersHint')));
    const plist = h('div', { class: 'stack' });
    const ordered = [...st.selected.map((id) => players.find((p) => p.id === id)!), ...players.filter((p) => !st.selected.includes(p.id))];
    for (const p of ordered) {
      const idx = st.selected.indexOf(p.id);
      const sel = idx >= 0;
      const move = (dir: -1 | 1) => {
        const j = idx + dir;
        if (j < 0 || j >= st.selected.length) return;
        [st.selected[idx], st.selected[j]] = [st.selected[j], st.selected[idx]];
        render();
      };
      plist.append(
        h('div', { class: `player-pick ${sel ? 'selected' : ''}` },
          h('span', { class: 'order', 'aria-hidden': 'true' }, sel ? String(idx + 1) : ''),
          h('span', { class: 'dot', style: `background:${p.color}` }),
          h('span', {
            class: 'name', role: 'checkbox', 'aria-checked': String(sel), tabindex: 0,
            onclick: () => {
              if (sel) st.selected.splice(idx, 1);
              else if (total() >= 4) return toast(t('setup.tooMany'));
              else st.selected.push(p.id);
              render();
            },
            onkeydown: (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); (e.target as HTMLElement).click(); } },
          }, p.name),
          sel ? h('button', { class: 'btn', type: 'button', 'aria-label': `${p.name} nach oben`, disabled: idx === 0, onclick: () => move(-1) }, '▲') : null,
          sel ? h('button', { class: 'btn', type: 'button', 'aria-label': `${p.name} nach unten`, disabled: idx === st.selected.length - 1, onclick: () => move(1) }, '▼') : null,
        ),
      );
    }
    plist.append(
      h('button', {
        class: 'btn block', type: 'button',
        onclick: async () => {
          const np = await newPlayerDialog(players.length);
          if (np) {
            players = await listPlayers();
            if (total() < 4) st.selected.push(np.id);
            render();
          }
        },
      }, t('setup.newPlayer')),
    );
    body.append(plist);

    // KI
    body.append(h('h2', null, t('setup.ai')));
    body.append(toggle(t('setup.ai'), st.aiOn, (v) => {
      if (v && total() >= 4) { toast(t('setup.tooMany')); render(); return; }
      st.aiOn = v;
      render();
    }));
    if (st.aiOn) {
      const single = st.selected.length === 1 ? players.find((p) => p.id === st.selected[0]) : undefined;
      const adaptiveOn = st.aiAdaptive && !!single;
      const shown = adaptiveOn ? adaptiveLevels.get(single!.id) ?? st.aiLevel : st.aiLevel;
      const pick = (v: AILevel) => {
        if (adaptiveOn) {
          adaptiveLevels.set(single!.id, v);
          void setKV(adaptiveKey(single!.id), v);
        } else st.aiLevel = v;
        render();
      };
      body.append(h('div', { class: 'field', style: 'margin-top: 8px' },
        h('span', { class: 'label' }, adaptiveOn ? t('setup.aiAdaptiveCurrent', { name: single!.name }) : t('setup.aiLevel')),
        h('div', { class: 'seg levels' }, AI_LEVELS.map((l) =>
          h('button', {
            class: `btn ${l === shown ? 'active' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(l === shown),
            'aria-label': aiLevelLabel(l), onclick: () => pick(l),
          }, String(l)))),
        h('div', { class: 'level-label', 'aria-live': 'polite' }, aiLevelLabel(shown)),
      ));
      // „Wie ich": ab 10 gespeicherten X01-Legs
      const me = single ?? players.find((p) => p.id === st.selected[0]);
      if (me) {
        const xs = x01Stats(games, me.id);
        if (xs.legsPlayed >= 10) {
          const sug = levelBelowAverage(xs.average);
          body.append(h('div', { class: 'stack', style: 'margin-top: 8px; gap: 4px' },
            h('button', { class: 'btn block', type: 'button', onclick: () => pick(sug) }, t('setup.likeMe', { label: aiLevelLabel(sug) })),
            h('div', { class: 'muted small center' }, t('setup.likeMeHint', { avg: fmt(xs.average), legs: xs.legsPlayed })),
          ));
        }
      }
      body.append(toggle(t('setup.aiAdaptive'), st.aiAdaptive, (v) => { st.aiAdaptive = v; render(); }));
      if (st.aiAdaptive && !single) body.append(h('p', { class: 'muted small', style: 'margin:4px 0 0' }, t('setup.aiAdaptiveHint')));
    }

    // Anwurf
    if ((mode === 'x01' || mode === 'cricket') && total() > 1) {
      const x = s as X01Settings | CricketSettings;
      const names = [...st.selected.map((id) => players.find((p) => p.id === id)!.name), ...(st.aiOn ? ['KI'] : [])];
      if (x.startingPlayer >= names.length) x.startingPlayer = 0;
      body.append(h('div', { class: 'field', style: 'margin-top: 12px' }, h('span', { class: 'label' }, t('setup.starter')),
        segmented(names.map((n, i) => ({ label: n, value: i })), x.startingPlayer, (v) => { x.startingPlayer = v; render(); }, t('setup.starter')),
      ));
    }

    // Ergebnis-Profil
    body.append(
      h('h2', null, t('profile.title')),
      h('div', { class: 'profile-row' },
        h('select', { 'aria-label': t('profile.title'), onchange: (e: Event) => { profileId = (e.target as HTMLSelectElement).value; } }, profileOptions(profiles, profileId)),
        h('button', {
          class: 'btn', type: 'button',
          onclick: async () => {
            const p = await newProfileDialog();
            if (!p) return;
            profiles = await listProfiles();
            profileId = p.id;
            render();
          },
        }, t('profile.add')),
      ),
      h('p', { class: 'muted small', style: 'margin:6px 0 0' }, t('profile.hint')),
    );

    body.append(
      h('button', {
        class: 'btn big primary block', style: 'margin-top: 20px',
        onclick: async () => {
          if (st.selected.length === 0) return toast(t('setup.needPlayer'));
          if (total() > 4) return toast(t('setup.tooMany'));
          await setKV(`setup:${mode}`, st);
          const ids = [...st.selected];
          const settings: SetupState['settings'] & { aiAdaptive?: AdaptiveInfo } = { ...st.settings };
          if (st.aiOn) {
            const adaptiveOn = st.aiAdaptive && st.selected.length === 1;
            const humanId = st.selected[0];
            const lvl = adaptiveOn ? adaptiveLevels.get(humanId) ?? st.aiLevel : st.aiLevel;
            const ai = await getAIPlayer(lvl);
            ids.push(ai.id);
            if (adaptiveOn) {
              await setKV(adaptiveKey(humanId), lvl);
              settings.aiAdaptive = { humanId, aiId: ai.id, startLevel: lvl };
            }
          }
          if (mode === 'x01' || mode === 'cricket') (settings as X01Settings | CricketSettings).startingPlayer = Math.min((settings as X01Settings | CricketSettings).startingPlayer ?? 0, ids.length - 1);
          await startGame(mode, settings, ids, profileId);
        },
      }, t('start')),
    );
  };
  render();
}
