import { h, toast, choose, confirmDialog, fmt } from '../dom';
import { t } from '../../i18n';
import { getGame, saveGame, setKV } from '../../storage/db';
import { type AILevel, type Dart, type GameRecord, type Player, dartLabel, doubleTargetLabel, doubleTargetValue, hitsDoubleTarget } from '../../core/dart';
import { pushEvent, syncRecord, undoToHuman, type AnyState } from '../../core/engine';
import { x01LiveStats, x01Suggestion, type X01Event, type X01State } from '../../core/x01';
import { canCheckout, isValidVisitScore, isOneDartFinish } from '../../core/checkout';
import { drCurrentTarget, DR_ROUNDS, DR_TARGETS, type DoubleRoundState, type DoubleRoundSettings } from '../../core/doubleRound';
import { bobsCurrentTarget, type Bobs27State } from '../../core/bobs27';
import { CRICKET_FIELDS, cricketMPR, isDead, markSymbol, type CricketEvent, type CricketState } from '../../core/cricket';
import { aiCricketShot } from '../../core/cricketAI';
import { resolveThrow, type DartPose } from '../../core/dartPhysics';
import { AI_PROFILES, aiDoubleShot, aiX01Shot, visitForm, type Shot } from '../../core/ai';
import { adaptiveKey, adaptiveLevel, adaptiveOf, legWinners } from '../../core/adaptive';
import { cricketKeypad, keypad, visitPad } from '../components/keypad';
import { aiBoard, type AIBoard } from '../components/dartboard';
import { appSettings, playerMap, playerName } from '../app';
import { feedbackEvent, type HapticKind } from '../haptics';
import { throwButton } from '../components/throwButton';
import { keepAwake } from '../wakelock';
import { go } from '../router';

type InputMode = 'keypad' | 'visit';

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
  let inputMode: InputMode = 'keypad';
  let bobsPerDart = false;
  let aiTimer: number | undefined;
  let busy = false; // KI wirft oder Dialog offen
  let disposed = false;
  /** Animierte Scheibe der laufenden KI-Aufnahme (nur Modus „realistisch"). */
  let aiView: AIBoard | null = null;
  /** Wird bei Undo/Verlassen erhöht: laufende KI-Animation verwirft ihr Ergebnis. */
  let aiRun = 0;
  /** Steckende Pfeile der laufenden KI-Aufnahme (für Kollisionen). */
  let stuck: DartPose[] = [];
  let stuckKey = '';
  const animMode = () => appSettings().aiAnim;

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

  /**
   * Ereignis-Haptik nach der Verarbeitung, nur bei menschlichen Eingaben. Jeder Wurf fühlt sich gleich an
   * (Impuls kommt schon im pointerdown); nur Bust (kräftiger) und Sieg (eigenes Muster) heben sich ab.
   */
  function eventKind(before: AnyState): HapticKind | null {
    if (st.s.finished) return 'win';
    if (st.mode === 'x01') {
      if (st.s.lastBust) return 'bust';
      if (st.s.lastCheckout) return 'win';
    } else if (st.mode === 'cricket') {
      if (st.s.lastLegWon) return 'win';
    } else if (st.mode === 'bobs27') {
      if (st.s.players.some((q, i) => q.eliminated && before.mode === 'bobs27' && !before.s.players[i].eliminated)) return 'bust';
    }
    return null;
  }

  // ---------- Ereignisse ----------
  async function apply(ev: unknown, opts: { silent?: boolean; ai?: boolean } = {}) {
    // Kein menschlicher Wurf, während die KI dran ist oder das Spiel vorbei ist
    if (!opts.ai && (busy || st.s.finished || isAI(curId()))) return;
    const before = st;
    try {
      st = pushEvent(g!, ev);
    } catch (e) {
      if (!opts.silent) feedbackEvent('bust');
      toast((e as Error).message);
      return;
    }
    // Ereignis-Haptik sofort nach der Berechnung (Tipp-Haptik kam bereits im pointerdown)
    const kind = opts.silent ? null : eventKind(before);
    if (kind) feedbackEvent(kind);
    if (st.mode === 'x01' && st.s.lastBust) flash(t('game.bust'));
    else if (st.mode === 'x01' && st.s.lastCheckout) flash(t('game.checkout'), true);
    await saveGame(g!);
    persistAdaptive();
    // KI-Aufnahme vorbei: Pfeile kurz stecken lassen, dann ziehen
    if (opts.ai && aiView && st.s.turns.length !== before.s.turns.length) {
      const run = aiRun;
      // Infozeile zeigt während der Pause die komplette Aufnahme der KI
      if (aiInfo) aiInfo.replaceChildren(...aiInfoContent(st.s.turns[st.s.turns.length - 1]));
      if (!st.s.finished) await aiView.pullOut();
      if (run !== aiRun || disposed) return;
      aiView = null;
    }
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
    stopAIView();
    busy = false;
    st = undoToHuman(g!, isAI)!;
    await saveGame(g!);
    persistAdaptive();
    render();
    scheduleAI();
  }

  // ---------- KI ----------
  function stopAIView() {
    aiRun++;
    stuck = [];
    stuckKey = '';
    aiView?.cancel();
    aiView = null;
  }

  function scheduleAI() {
    clearTimeout(aiTimer);
    if (st.s.finished || disposed) return;
    const id = curId();
    const p = pl(id);
    if (!p?.isAI) {
      aiView = null;
      if (busy) {
        busy = false;
        render();
      }
      return;
    }
    busy = true;
    const mode = animMode();
    if (mode !== 'off' && !aiView) aiView = aiBoard({ speed: mode, flight: appSettings().flightTempo });
    render();
    let delay = 30;
    if (mode === 'realistic') delay = aiView!.skipped() ? 120 : visitDartCount() === 0 ? 700 : 1000;
    else if (mode === 'fast') delay = aiView!.skipped() ? 80 : visitDartCount() === 0 ? 250 : 220;
    // menschlicher Rhythmus: Pausen streuen, gelegentlich kurz zögern / neu ansetzen
    if (mode !== 'off' && !aiView!.skipped()) delay *= humanJitter(mode === 'realistic' ? 0.12 : 0.06);
    aiTimer = window.setTimeout(() => void aiStep(p), delay);
  }

  /** Zufallsfaktor ~0,7–1,45; mit Wahrscheinlichkeit pHesitate zusätzlich längeres Zögern. */
  function humanJitter(pHesitate: number): number {
    let f = 0.7 + Math.random() * 0.75;
    if (Math.random() < pHesitate) f += 0.8 + Math.random() * 0.9;
    return f;
  }

  function visitDartCount(): number {
    switch (st.mode) {
      case 'x01': return st.s.visitDarts.length;
      case 'cricket': return st.s.visitDarts.length;
      case 'doubleRound': return st.s.dartInRound;
      default: return st.s.pending.length;
    }
  }

  async function aiStep(p: Player) {
    if (disposed || st.s.finished || curId() !== p.id) return;
    const run = aiRun;
    const lvl = aiLevelOf(p);
    // Formschwankung: gleicher Faktor für alle Pfeile einer Aufnahme
    const form = visitForm(`${g!.id}:${st.s.turns.length}:${p.id}`);
    let shot: Shot;
    let toEvent: (d: Dart) => unknown;
    if (st.mode === 'x01') {
      shot = aiX01Shot(st.s, lvl, Math.random, form);
      toEvent = (d) => ({ type: 'dart', dart: d }) satisfies X01Event;
    } else if (st.mode === 'doubleRound') {
      const target = drCurrentTarget(st.s);
      const sb = (g!.settings as DoubleRoundSettings).sbCounts;
      shot = aiDoubleShot(target, lvl, sb, Math.random, form);
      toEvent = (d) => ({ hit: hitsDoubleTarget(d, target, sb), dart: d });
    } else if (st.mode === 'cricket') {
      shot = aiCricketShot(st.s, lvl, Math.random, form);
      toEvent = (d) => ({ type: 'dart', dart: d }) satisfies CricketEvent;
    } else {
      const target = bobsCurrentTarget(st.s);
      shot = aiDoubleShot(target, lvl, false, Math.random, form);
      toEvent = (d) => ({ type: 'dart', hit: hitsDoubleTarget(d, target, false), dart: d });
    }
    // Kollision mit den steckenden Pfeilen dieser Aufnahme (Ablenker, Bouncer, Robin Hood) – in jedem Animationsmodus
    const visitKey = `${st.s.turns.length}:${p.id}`;
    if (stuckKey !== visitKey) {
      stuck = [];
      stuckKey = visitKey;
    }
    const res = resolveThrow(shot, AI_PROFILES[lvl].tilt, stuck);
    if (res.pose) stuck.push(res.pose);
    if (aiView) {
      await aiView.throwDart(shot, res);
      if (run !== aiRun || disposed) return;
    } else if (res.contact.kind === 'bounce' || res.contact.kind === 'robin') {
      toast(res.contact.kind === 'bounce' ? t('game.bouncer') : t('game.robinHood'));
    }
    await apply(toEvent(res.dart), { silent: true, ai: true });
  }

  // ---------- X01 Aufnahme-Eingabe ----------
  async function submitVisit(score: number) {
    if (st.mode !== 'x01') return;
    const s = st.s;
    const mode = s.settings.outMode;
    const rem = s.players[s.current].remaining;
    const newRem = rem - score;
    busy = true;
    let applied = false; // ab apply() gehört busy dem weiteren Spielablauf (KI-Zug)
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
        applied = true;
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
      applied = true;
      await apply({ type: 'visit', score, doubleAttempts: attempts } satisfies X01Event);
    } finally {
      if (!applied) {
        busy = false;
        if (!disposed) render();
      }
    }
  }

  // ---------- Darstellung ----------
  function toolbar(withModes: boolean, withVisit = true): HTMLElement {
    const modeBtn = (m: InputMode, label: string) =>
      h('button', {
        class: `btn ${inputMode === m ? 'active' : ''}`, 'aria-pressed': String(inputMode === m),
        onclick: () => {
          inputMode = m;
          render();
        },
      }, label);
    return h('div', { class: 'stack', style: 'gap:6px' },
      h('div', { class: 'toolbar' },
        h('button', {
          class: 'btn ghost menu', 'aria-label': t('game.menu'),
          onclick: async () => { if (await confirmDialog(t('game.leaveConfirm'), t('game.menu'))) go('home'); },
        }, '☰'),
        h('button', { class: 'btn undo', disabled: g!.events.length === 0, onclick: () => void undoAction() }, `↶ ${t('undo')}`),
      ),
      withModes ? h('div', { class: 'toolbar modes', role: 'group', 'aria-label': t('settings.input') },
        modeBtn('keypad', t('game.input.keypad')), withVisit ? modeBtn('visit', t('game.input.visit')) : null) : null,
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
    // Wer zuletzt geworfen hat (im laufenden Leg): dessen letzte Aufnahme wird hervorgehoben
    const lastThrower = [...turns].reverse().find((tt) => tt.meta.leg === s.legIndex)?.playerId;
    scoreArea.replaceChildren(
      h('div', { class: boardClass(n), style: cols(n) },
        s.players.map((p, i) => {
          const live = x01LiveStats(s, p.id);
          const lt = lastTurn(p.id);
          const ltText = lt ? `${lt.meta.visitInput ? '' : lt.darts.map(dartLabel).join(' / ') + ' = '}${lt.meta.bust ? 'Bust' : lt.meta.scored}` : '–';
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
            h('div', { class: 'meta' }, h('span', { class: 'last-visit' }, lt && p.id === lastThrower ? h('b', null, ltText) : ltText)),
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
    if (inputMode === 'visit') {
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
        throwButton({ class: 'btn danger', disabled: busy }, () => void apply({ hit: false }), `✗ ${t('game.missed')}`),
        throwButton({ class: 'btn good', disabled: busy }, () => void apply({ hit: true }), `✓ ${t('game.hit')}`),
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
          throwButton({ class: 'btn danger', disabled: busy }, () => void apply({ type: 'dart', hit: false }), `✗ ${t('game.missed')}`),
          throwButton({ class: 'btn good', disabled: busy }, () => void apply({ type: 'dart', hit: true }), `✓ ${t('game.hit')}`),
        )
      : h('div', { class: 'quick' },
          [0, 1, 2, 3].map((k) =>
            throwButton({ class: `btn ${k === 0 ? 'danger' : 'good'}`, disabled: busy, 'aria-label': `${k} ${t('game.hits')}` }, () => void apply({ type: 'turn', hits: k }),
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
    const input = cricketKeypad(
      (d, other) => void apply({ type: 'dart', dart: d, ...(other ? { other: true } : {}) } satisfies CricketEvent),
      () => void apply({ type: 'endVisit' } satisfies CricketEvent),
      { disabled, canEndVisit: s.visitDarts.length > 0, dead: (f) => isDead(s, f) },
    );
    inputArea.replaceChildren(toolbar(false), input);
  }

  function render() {
    if (disposed) return;
    if (st.mode === 'x01') renderX01(st.s);
    else if (st.mode === 'doubleRound') renderDR(st.s);
    else if (st.mode === 'cricket') renderCricket(st.s);
    else renderBobs(st.s);
    // Während die KI wirft: animierte Scheibe statt Eingabe
    if (aiView && busy && !st.s.finished && isAI(curId())) showAILayer();
    else hideAILayer();
  }

  // ---------- KI-Ebene: Scheibe maximal groß über allem, solange die KI wirft ----------
  let aiLayer: HTMLElement | null = null;
  let aiInfo: HTMLElement | null = null;

  function aiInfoContent(finished?: { playerId: string; darts: Dart[] }): (Node | string)[] {
    const p = finished ? st.s.players.find((q) => q.id === finished.playerId)! : st.s.players[st.s.current];
    const pp = pl(p.id);
    const name = pp ? `KI · Stufe ${aiLevelOf(pp)}` : 'KI';
    let status = '';
    let darts: Dart[] = [];
    if (st.mode === 'x01') {
      status = `Rest ${(p as X01State['players'][number]).remaining}`;
      darts = st.s.visitDarts;
    } else if (st.mode === 'cricket') {
      status = st.s.settings.variant === 'noscore' ? '' : `${(p as CricketState['players'][number]).points} Punkte`;
      darts = st.s.visitDarts;
    } else if (st.mode === 'doubleRound') {
      status = `${t('game.target')} ${doubleTargetLabel(drCurrentTarget(st.s))}`;
      darts = st.s.pending;
    } else {
      status = `${t('game.target')} ${doubleTargetLabel(bobsCurrentTarget(st.s))} · ${st.s.players[st.s.current].score}`;
      darts = st.s.pendingDarts;
    }
    if (finished) darts = finished.darts;
    return [
      humanStandings(),
      h('div', { class: 'ai-layer-name' }, name, status ? h('b', null, ` · ${status}`) : null),
      h('div', { class: 'visit' }, [0, 1, 2].map((i) => h('span', { class: `chip ${darts[i] ? '' : 'empty'}` }, darts[i] ? dartLabel(darts[i]) : '·'))),
    ];
  }

  /** Stand der menschlichen Spieler (steht über der Scheibe, solange die KI wirft). */
  function humanStandings(): HTMLElement {
    const card = (id: string, score: string, detail: string) =>
      h('div', { class: 'ai-layer-human' }, h('span', { class: 'who' }, playerName(pl(id))), h('b', null, score), detail ? h('span', { class: 'detail' }, detail) : null);
    let cards: HTMLElement[];
    if (st.mode === 'x01') {
      const s = st.s;
      cards = s.players.filter((p) => !isAI(p.id)).map((p) => {
        const lt = [...s.turns].reverse().find((x) => x.playerId === p.id && x.meta.leg === s.legIndex);
        return card(p.id, String(p.remaining), lt ? (lt.meta.bust ? t('game.bust') : `(−${lt.meta.scored})`) : '');
      });
    } else if (st.mode === 'cricket') {
      const s = st.s;
      cards = s.players.filter((p) => !isAI(p.id)).map((p) => card(
        p.id,
        s.settings.variant === 'noscore' ? '' : String(p.points),
        CRICKET_FIELDS.filter((f) => p.marks[f] > 0).map((f) => `${f === 25 ? 'Bull' : f} ${markSymbol(p.marks[f])}`).join(' · '),
      ));
    } else if (st.mode === 'doubleRound') {
      cards = st.s.players.filter((p) => !isAI(p.id)).map((p) => card(p.id, `${p.score}/${p.hits.length}`, t('game.hits')));
    } else {
      cards = st.s.players.filter((p) => !isAI(p.id)).map((p) => card(p.id, String(p.score), p.eliminated ? t('game.eliminated') : ''));
    }
    return h('div', { class: `ai-layer-humans n${cards.length}` }, cards);
  }

  function showAILayer() {
    if (!aiView) return;
    if (!aiLayer) {
      aiInfo = h('div', { class: 'ai-layer-info' });
      aiLayer = h('div', { class: 'ai-layer', role: 'dialog', 'aria-label': t('game.aiThinking') },
        aiInfo,
        h('div', { class: 'ai-layer-board' }),
        h('button', { class: 'btn undo ai-layer-undo', onclick: () => void undoAction() }, `↶ ${t('undo')}`),
      );
      document.body.appendChild(aiLayer);
    }
    const slot = aiLayer.querySelector('.ai-layer-board')!;
    if (aiView.el.parentElement !== slot) slot.replaceChildren(aiView.el);
    aiInfo!.replaceChildren(...aiInfoContent());
    fitAIBoard();
  }

  function hideAILayer() {
    aiLayer?.remove();
    aiLayer = null;
    aiInfo = null;
  }

  /** Scheibe so groß wie möglich im freien Bereich der Ebene. */
  function fitAIBoard() {
    const el = aiView?.el;
    const slot = aiLayer?.querySelector<HTMLElement>('.ai-layer-board');
    if (!el || !slot) return;
    const [vw, vh] = (el.style.aspectRatio || '1 / 1').split('/').map(Number);
    const ratio = vw / vh;
    const w = Math.min(slot.clientWidth, slot.clientHeight * ratio);
    el.style.maxWidth = 'none';
    el.style.width = `${Math.floor(w)}px`;
  }
  const onResize = () => fitAIBoard();
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);

  render();
  scheduleAI();

  return () => {
    disposed = true;
    clearTimeout(aiTimer);
    stopAIView();
    hideAILayer();
    window.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('resize', onResize);
    keepAwake(false);
  };
}

export type { GameRecord };
