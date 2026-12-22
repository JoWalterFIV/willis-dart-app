import { h, toast, choose, confirmDialog, fmt } from '../dom';
import { t } from '../../i18n';
import { getGame, saveGame, setKV } from '../../storage/db';
import { type AILevel, type Dart, type GameRecord, type Player, dartLabel, doubleTargetLabel, doubleTargetValue } from '../../core/dart';
import { pushEvent, syncRecord, undoToHuman, type AnyState } from '../../core/engine';
import { x01LiveStats, x01Suggestion, type X01Event, type X01State } from '../../core/x01';
import { canCheckout, isValidVisitScore, isOneDartFinish } from '../../core/checkout';
import { drCurrentTarget, DR_ROUNDS, DR_TARGETS, type DoubleRoundState, type DoubleRoundSettings } from '../../core/doubleRound';
import { bobsCurrentTarget, type Bobs27State } from '../../core/bobs27';
import { CRICKET_FIELDS, cricketMPR, isDead, markSymbol, type CricketEvent, type CricketState } from '../../core/cricket';
import { aiCricketDart } from '../../core/cricketAI';
import { aiDoubleDart, aiX01Dart, visitForm } from '../../core/ai';
import { adaptiveKey, adaptiveLevel, adaptiveOf, legWinners } from '../../core/adaptive';
import { cricketKeypad, keypad, visitPad } from '../components/keypad';
import { dartboard } from '../components/dartboard';
import { appSettings, playerMap, playerName, updateSettings } from '../app';
import { feedbackEvent, type HapticKind } from '../haptics';
import { keepAwake } from '../wakelock';
import { go } from '../router';

type InputMode = 'keypad' | 'board' | 'visit';

function flash(text: string, good = false) {
  const el = h('div', { class: `banner-bust ${good ? 'good' : ''}`, 'aria-hidden': 'true' }, h('span', null, text));
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 950);
}

export async function gameScreen(root: HTMLElement, params: string[]) {
  const g = await getGame(params[0] ?? '');
  if (!g) return go('home', true);
  if (g.finishedAt) return go(`result/${g.id}`, true);

  const players = await playerMap();
  const pl = (id: string): Player | undefined => players.get(id);
  const isAI = (id: string) => pl(id)?.isAI ?? false;

  let st: AnyState = syncRecord(g);
  let inputMode: InputMode = appSettings().inputMode;
  let bobsPerDart = false;
  let aiTimer: number | undefined;
  let busy = false; // KI wirft oder Dialog offen
  let disposed = false;

  keepAwake(true);

  const scoreArea = h('div');
  const inputArea = h('div', { class: 'input-area' });
  root.append(scoreArea, inputArea);

  const curId = () => st.s.players[st.s.current].id;
  const adaptive = adaptiveOf(g.settings);

  /** Aktuelle KI-Stufe (bei „Mitwachsend" aus dem Spielverlauf berechnet). */
  function aiLevelOf(p: Player): AILevel {
    if (adaptive && p.id === adaptive.aiId) return adaptiveLevel(adaptive, legWinners(st));
    return p.aiLevel ?? 3;
  }

  /** Mitwachsende Stufe des menschlichen Spielers speichern (idempotent, auch nach Undo korrekt). */
  function persistAdaptive() {
    if (!adaptive) return;
    void setKV(adaptiveKey(adaptive.humanId), adaptiveLevel(adaptive, legWinners(st)));
  }

  /** Ereignis-Haptik nach der Verarbeitung (zweiter Impuls), nur bei menschlichen Eingaben. */
  function eventKind(ev: unknown, before: AnyState): HapticKind | null {
    if (st.s.finished) return 'win';
    if (st.mode === 'x01') {
      if (st.s.lastBust) return 'error';
      if (st.s.lastCheckout) return 'win';
      const e = ev as X01Event;
      if (e.type === 'visit' && e.score === 180) return 'strong';
      if (e.type === 'dart' && ['D', 'T', 'DB'].includes(e.dart.ring)) return 'strong';
      const lt = st.s.turns[st.s.turns.length - 1];
      if (e.type === 'dart' && lt && before.s.turns.length !== st.s.turns.length && lt.meta.scored === 180) return 'strong';
    } else if (st.mode === 'cricket') {
      if (st.s.lastLegWon) return 'win';
      if (st.s.lastClosed) return 'strong';
    } else if (st.mode === 'bobs27') {
      if (st.s.players.some((q, i) => q.eliminated && before.mode === 'bobs27' && !before.s.players[i].eliminated)) return 'error';
      if ((ev as { hit?: boolean }).hit === true) return 'strong';
    } else if ((ev as { hit?: boolean }).hit === true) return 'strong';
    return null;
  }

  // ---------- Ereignisse ----------
  async function apply(ev: unknown, opts: { silent?: boolean } = {}) {
    const before = st;
    try {
      st = pushEvent(g!, ev);
    } catch (e) {
      if (!opts.silent) feedbackEvent('error');
      toast((e as Error).message);
      return;
    }
    // Ereignis-Haptik sofort nach der Berechnung (Tipp-Haptik kam bereits im pointerdown)
    const kind = opts.silent ? null : eventKind(ev, before);
    if (kind) feedbackEvent(kind);
    if (st.mode === 'x01' && st.s.lastBust) flash(t('game.bust'));
    else if (st.mode === 'x01' && st.s.lastCheckout) flash(t('game.checkout'), true);
    await saveGame(g!);
    persistAdaptive();
    afterChange();
  }

  function afterChange() {
    if (disposed) return;
    if (st.s.finished) {
      busy = true;
      render();
      setTimeout(() => !disposed && go(`result/${g!.id}`), 900);
      return;
    }
    render();
    scheduleAI();
  }

  /** Undo bis einschließlich des letzten menschlichen Ereignisses (KI-Würfe werden mit zurückgenommen). */
  async function undoAction() {
    if (g!.events.length === 0) return;
    clearTimeout(aiTimer);
    busy = false;
    st = undoToHuman(g!, isAI)!;
    await saveGame(g!);
    persistAdaptive();
    render();
    scheduleAI();
  }

  // ---------- KI ----------
  function scheduleAI() {
    clearTimeout(aiTimer);
    if (st.s.finished || disposed) return;
    const id = curId();
    const p = pl(id);
    if (!p?.isAI) {
      if (busy) {
        busy = false;
        render();
      }
      return;
    }
    busy = true;
    render();
    const delay = appSettings().aiAnimation ? 600 : 30;
    aiTimer = window.setTimeout(() => void aiStep(p), delay);
  }

  async function aiStep(p: Player) {
    if (disposed || st.s.finished || curId() !== p.id) return;
    const lvl = aiLevelOf(p);
    // Formschwankung: gleicher Faktor für alle Pfeile einer Aufnahme
    const form = visitForm(`${g!.id}:${st.s.turns.length}:${p.id}`);
    if (st.mode === 'x01') {
      await apply({ type: 'dart', dart: aiX01Dart(st.s, lvl, Math.random, form) } satisfies X01Event, { silent: true });
    } else if (st.mode === 'doubleRound') {
      const r = aiDoubleDart(drCurrentTarget(st.s), lvl, (g!.settings as DoubleRoundSettings).sbCounts, Math.random, form);
      await apply({ hit: r.hit, dart: r.dart }, { silent: true });
    } else if (st.mode === 'cricket') {
      await apply({ type: 'dart', dart: aiCricketDart(st.s, lvl, Math.random, form) } satisfies CricketEvent, { silent: true });
    } else {
      const r = aiDoubleDart(bobsCurrentTarget(st.s), lvl, false, Math.random, form);
      await apply({ type: 'dart', hit: r.hit, dart: r.dart }, { silent: true });
    }
  }

  // ---------- X01 Aufnahme-Eingabe ----------
  async function submitVisit(score: number) {
    if (st.mode !== 'x01') return;
    const s = st.s;
    const mode = s.settings.outMode;
    const rem = s.players[s.current].remaining;
    const newRem = rem - score;
    busy = true;
    try {
      if (newRem === 0 && s.players[s.current].isIn !== false) {
        const options = [1, 2, 3].filter((k) => canCheckout(score, k, mode));
        if (options.length === 0) {
          toast(t('game.notCheckable', { darts: 3 }));
          return;
        }
        const darts = options.length === 1 ? options[0] : await choose(t('game.checkoutDart'), options.map((k) => ({ label: `${k}.`, value: k, cls: 'primary' })));
        if (darts === null) return;
        let lastDouble = true;
        if (mode !== 'single') {
          const r = await choose(mode === 'master' ? t('game.lastDoubleMaster') : t('game.lastDouble'), [
            { label: t('yes'), value: true, cls: 'good' },
            { label: t('no'), value: false, cls: 'danger' },
          ]);
          if (r === null) return;
          lastDouble = r;
        }
        let attempts = 1;
        if (lastDouble && mode !== 'single' && darts > 1) {
          const maxAtt = isOneDartFinish(rem, mode) ? darts : darts - 1;
          if (maxAtt > 1) {
            const a = await choose(t('game.doubleAttempts'), Array.from({ length: maxAtt }, (_, i) => ({ label: String(i + 1), value: i + 1 })));
            if (a === null) return;
            attempts = a;
          }
        }
        busy = false;
        await apply({ type: 'visit', score, darts, lastDouble, doubleAttempts: attempts } satisfies X01Event);
        return;
      }
      let attempts = 0;
      const bust = newRem < 0 || (newRem === 1 && mode !== 'single');
      if (!bust && mode !== 'single' && rem <= 110 && canCheckout(rem, 2, mode)) {
        const maxAtt = isOneDartFinish(rem, mode) ? 3 : 2;
        const a = await choose(t('game.doubleAttempts'), Array.from({ length: maxAtt + 1 }, (_, i) => ({ label: String(i), value: i })));
        if (a === null) return;
        attempts = a;
      }
      busy = false;
      await apply({ type: 'visit', score, doubleAttempts: attempts } satisfies X01Event);
    } finally {
      busy = false;
      if (!disposed && !st.s.finished) render();
    }
  }

  // ---------- Darstellung ----------
  function toolbar(withModes: boolean, withVisit = true): HTMLElement {
    const modeBtn = (m: InputMode, label: string) =>
      h('button', {
        class: `btn ${inputMode === m ? 'active' : ''}`, 'aria-pressed': String(inputMode === m),
        onclick: () => {
          inputMode = m;
          if (m !== 'visit') void updateSettings({ inputMode: m });
          render();
        },
      }, label);
    return h('div', { class: 'stack', style: 'gap:6px' },
      h('div', { class: 'toolbar' },
        h('button', {
          class: 'btn ghost menu', 'aria-label': t('game.menu'),
          onclick: async () => { if (await confirmDialog(t('game.leaveConfirm'), t('game.menu'))) go('home'); },
        }, '☰'),
        h('button', { class: 'btn undo', 'data-haptic': 'undo', disabled: g!.events.length === 0, onclick: () => void undoAction() }, `↶ ${t('undo')}`),
      ),
      withModes ? h('div', { class: 'toolbar modes', role: 'group', 'aria-label': t('settings.input') },
        modeBtn('keypad', t('game.input.keypad')), modeBtn('board', t('game.input.board')), withVisit ? modeBtn('visit', t('game.input.visit')) : null) : null,
    );
  }

  function pname(id: string) {
    const p = pl(id);
    return h('div', { class: 'pname' }, h('span', { class: 'dot', style: `background:${p?.color ?? '#888'}` }),
      p?.isAI ? `KI · Stufe ${aiLevelOf(p)}` : playerName(p));
  }

  // Aufnahmezeile: neuer Pfeil erscheint mit kurzer Animation
  let shownVisit = 0;
  function visitRow(darts: Dart[]) {
    const fresh = darts.length > shownVisit ? darts.length - 1 : -1;
    shownVisit = darts.length;
    return h('div', { class: 'visit', 'aria-label': 'Aktuelle Aufnahme' },
      [0, 1, 2].map((i) => {
        const d = darts[i];
        return h('span', { class: `chip ${d ? '' : 'empty'} ${i === fresh ? 'pop' : ''}` }, d ? dartLabel(d) : '·');
      }),
    );
  }

  function boardClass(n: number) {
    return `scoreboard n${n}`;
  }
  function cols(n: number) {
    return `--cols:${n <= 2 ? n : 2}`;
  }

  function renderX01(s: X01State) {
    const n = s.players.length;
    const turns = s.turns;
    const lastTurn = (id: string) => [...turns].reverse().find((tt) => tt.playerId === id && tt.meta.leg === s.legIndex);
    scoreArea.replaceChildren(
      h('div', { class: boardClass(n), style: cols(n) },
        s.players.map((p, i) => {
          const live = x01LiveStats(s, p.id);
          const lt = lastTurn(p.id);
          const ltText = lt ? `${lt.meta.visitInput ? '' : lt.darts.map(dartLabel).join(' ') + ' = '}${lt.meta.bust ? 'Bust' : lt.meta.scored}` : '–';
          return h('div', { class: `pcard ${i === s.current ? 'active' : ''}`, 'aria-current': i === s.current ? 'true' : undefined },
            pname(p.id),
            h('div', { class: 'rem', 'aria-label': `Rest ${p.remaining}` }, String(p.remaining)),
            h('div', { class: 'meta' },
              h('span', null, `${t('game.avg')} `, h('b', null, fmt(live.average))),
              h('span', null, `${t('game.darts')} `, h('b', null, String(live.dartsInLeg))),
              s.settings.setsToWin > 0 ? h('span', null, `S `, h('b', null, String(p.setsWon))) : null,
              h('span', null, `L `, h('b', null, String(p.legsWon))),
              s.settings.doubleIn && !p.isIn ? h('span', null, 'nicht im Spiel') : null,
            ),
            h('div', { class: 'meta' }, h('span', { class: 'small' }, ltText)),
          );
        }),
      ),
      visitRow(s.visitDarts),
      h('div', { class: 'suggest', 'aria-live': 'polite' }, (() => {
        if (busy && isAI(s.players[s.current].id)) return t('game.aiThinking');
        const sug = x01Suggestion(s);
        return sug ? sug.map(dartLabel).join('  ') : '';
      })()),
    );

    const disabled = busy;
    let input: HTMLElement;
    if (inputMode === 'board') {
      input = dartboard((d) => void apply({ type: 'dart', dart: d }), { magnifier: appSettings().magnifier, disabled });
    } else if (inputMode === 'visit') {
      const canVisit = s.visitDarts.length === 0;
      input = canVisit
        ? visitPad((score) => void submitVisit(score), isValidVisitScore, disabled)
        : h('p', { class: 'muted center' }, 'Aufnahme-Eingabe erst zu Beginn einer Aufnahme.');
    } else {
      input = keypad((d: Dart) => void apply({ type: 'dart', dart: d }), disabled);
    }
    inputArea.replaceChildren(toolbar(true), input);
  }

  function renderDR(s: DoubleRoundState) {
    const n = s.players.length;
    const cur = s.players[s.current];
    const target = drCurrentTarget(s);
    const roundTargets = DR_TARGETS[s.round];
    const myHits = cur.hits.slice(s.round * 3, s.round * 3 + 3);
    scoreArea.replaceChildren(
      h('div', { class: boardClass(n), style: cols(n) },
        s.players.map((p, i) =>
          h('div', { class: `pcard ${i === s.current ? 'active' : ''}` },
            pname(p.id),
            h('div', { class: 'rem' }, String(p.score)),
            h('div', { class: 'meta' }, h('span', null, `${t('game.hits')} `, h('b', null, `${p.score}/${p.hits.length}`))),
          ),
        ),
      ),
      h('div', { class: 'target-sub', style: 'margin-top: 10px' }, `${t('game.round')} ${s.round + 1}/${DR_ROUNDS} · ${t('game.dart')} ${s.dartInRound + 1}/3`),
      h('div', { class: 'target-big', 'aria-live': 'polite' }, doubleTargetLabel(target)),
      h('div', { class: 'progress-dots', 'aria-hidden': 'true' },
        roundTargets.map((_, i) => h('span', { class: i < myHits.length ? (myHits[i] ? 'hit' : 'miss') : i === s.dartInRound ? 'cur' : '' })),
      ),
      h('div', { class: 'target-sub small' }, roundTargets.map(doubleTargetLabel).join(' → ')),
      h('div', { class: 'suggest' }, busy && isAI(cur.id) ? t('game.aiThinking') : ''),
    );
    inputArea.replaceChildren(
      toolbar(false),
      h('div', { class: 'hitmiss' },
        h('button', { class: 'btn danger', disabled: busy, onclick: () => void apply({ hit: false }) }, `✗ ${t('game.missed')}`),
        h('button', { class: 'btn good', disabled: busy, onclick: () => void apply({ hit: true }) }, `✓ ${t('game.hit')}`),
      ),
    );
  }

  function renderBobs(s: Bobs27State) {
    const n = s.players.length;
    const cur = s.players[s.current];
    const target = bobsCurrentTarget(s);
    const val = doubleTargetValue(target);
    scoreArea.replaceChildren(
      h('div', { class: boardClass(n), style: cols(n) },
        s.players.map((p, i) =>
          h('div', { class: `pcard ${i === s.current ? 'active' : ''} ${p.eliminated ? 'out' : ''}` },
            pname(p.id),
            h('div', { class: 'rem' }, String(p.score)),
            h('div', { class: 'meta' },
              p.eliminated ? h('span', null, t('game.eliminated')) : h('span', null, `${t('game.target')} `, h('b', null, doubleTargetLabel(s.targets[Math.min(p.targetIndex, s.targets.length - 1)]))),
            ),
          ),
        ),
      ),
      h('div', { class: 'target-sub', style: 'margin-top: 10px' }, `${t('game.target')} ${cur.targetIndex + 1}/${s.targets.length}`),
      h('div', { class: 'target-big', 'aria-live': 'polite' }, doubleTargetLabel(target)),
      h('div', { class: 'progress-dots', 'aria-hidden': 'true' },
        [0, 1, 2].map((i) => h('span', { class: i < s.pending.length ? (s.pending[i] ? 'hit' : 'miss') : i === s.pending.length ? 'cur' : '' })),
      ),
      h('div', { class: 'suggest' }, busy && isAI(cur.id) ? t('game.aiThinking') : `+${val} / −${val}`),
    );
    const perDart = bobsPerDart || s.pending.length > 0;
    const modeToggle = h('div', { class: 'seg' },
      h('button', { class: `btn ${!perDart ? 'active' : ''}`, disabled: s.pending.length > 0, onclick: () => { bobsPerDart = false; render(); } }, t('game.quick')),
      h('button', { class: `btn ${perDart ? 'active' : ''}`, onclick: () => { bobsPerDart = true; render(); } }, t('game.perDart')),
    );
    const input = perDart
      ? h('div', { class: 'hitmiss' },
          h('button', { class: 'btn danger', disabled: busy, onclick: () => void apply({ type: 'dart', hit: false }) }, `✗ ${t('game.missed')}`),
          h('button', { class: 'btn good', disabled: busy, onclick: () => void apply({ type: 'dart', hit: true }) }, `✓ ${t('game.hit')}`),
        )
      : h('div', { class: 'quick' },
          [0, 1, 2, 3].map((k) =>
            h('button', { class: `btn ${k === 0 ? 'danger' : 'good'}`, disabled: busy, 'aria-label': `${k} ${t('game.hits')}`, onclick: () => void apply({ type: 'turn', hits: k }) },
              String(k), h('small', null, k === 0 ? `−${val}` : `+${k * val}`)),
          ),
        );
    inputArea.replaceChildren(toolbar(false), modeToggle, input);
  }

  function renderCricket(s: CricketState) {
    const n = s.players.length;
    const variant = s.settings.variant;
    const cell = (pi: number, f: number) => {
      const m = s.players[pi].marks[f];
      return h('div', { class: `ck-cell ${pi === s.current ? 'active' : ''} m${Math.min(3, m)}`, 'aria-label': `${m} Marks` }, markSymbol(m));
    };
    const left = Array.from({ length: Math.ceil(n / 2) }, (_, i) => i);
    const right = Array.from({ length: n - left.length }, (_, i) => i + left.length);
    if (n === 1) right.length = 0;
    const cols = [...left.map((i) => ({ type: 'p' as const, i })), { type: 'f' as const, i: -1 }, ...right.map((i) => ({ type: 'p' as const, i }))];
    const head = cols.map((c) => {
      if (c.type === 'f') return h('div', { class: 'ck-head ck-mid' }, variant === 'cutthroat' ? 'CT' : variant === 'noscore' ? '—' : '');
      const p = s.players[c.i];
      return h('div', { class: `ck-head ${c.i === s.current ? 'active' : ''}`, 'aria-current': c.i === s.current ? 'true' : undefined },
        pname(p.id),
        variant !== 'noscore' ? h('div', { class: 'ck-pts', 'aria-label': `${p.points} Punkte` }, String(p.points)) : null,
        h('div', { class: 'small muted' }, `L ${p.legsWon}`),
      );
    });
    const rows = CRICKET_FIELDS.flatMap((f) => {
      const dead = isDead(s, f);
      return cols.map((c) => c.type === 'f'
        ? h('div', { class: `ck-field ${dead ? 'dead' : ''}` }, f === 25 ? 'Bull' : String(f))
        : h('div', { class: dead ? 'dead-wrap' : '' }, cell(c.i, f)));
    });
    const cur = s.players[s.current];
    scoreArea.replaceChildren(
      h('div', { class: 'cricket-board', style: `--ck-cols:${cols.length}` }, ...head, ...rows),
      visitRow(s.visitDarts),
      h('div', { class: 'suggest', 'aria-live': 'polite' },
        busy && isAI(cur.id) ? t('game.aiThinking') : `${t('game.mpr')} ${fmt(cricketMPR(s, cur.id), 2)}`),
    );
    const disabled = busy;
    let input: HTMLElement;
    if (inputMode === 'board') {
      input = dartboard((d) => void apply({ type: 'dart', dart: d } satisfies CricketEvent), { magnifier: appSettings().magnifier, disabled });
    } else {
      input = cricketKeypad(
        (d, other) => void apply({ type: 'dart', dart: d, ...(other ? { other: true } : {}) } satisfies CricketEvent),
        () => void apply({ type: 'endVisit' } satisfies CricketEvent),
        { disabled, canEndVisit: s.visitDarts.length > 0, dead: (f) => isDead(s, f) },
      );
    }
    inputArea.replaceChildren(toolbar(true, false), input);
  }

  function render() {
    if (disposed) return;
    if (st.mode === 'x01') renderX01(st.s);
    else if (st.mode === 'doubleRound') renderDR(st.s);
    else if (st.mode === 'cricket') renderCricket(st.s);
    else renderBobs(st.s);
  }

  render();
  scheduleAI();

  return () => {
    disposed = true;
    clearTimeout(aiTimer);
    keepAwake(false);
  };
}

export type { GameRecord };
