// Start-Animation: T20, T20 – und ein Bouncer 😅 (Antippen überspringt)
import { aiBoard } from './components/dartboard';
import { resolveThrow, type DartPose, type ResolvedThrow } from '../core/dartPhysics';
import { aimPoint } from '../core/board';
import { T } from '../core/dart';
import type { Shot } from '../core/ai';
import { h } from './dom';
import { t } from '../i18n';

const GAP_MS = 1000; // Abstand zwischen den Würfen und Pause danach

function t20Shot(dx: number, dy: number): Shot {
  const aim = aimPoint(T(20));
  return { target: T(20), dart: T(20), aim, x: aim.x + dx, y: aim.y + dy };
}

/** Würfelt so lange, bis das gewünschte Ergebnis herauskommt (Animation soll immer gleich ausgehen). */
function forced(shot: Shot, stuck: DartPose[], ok: (r: ResolvedThrow) => boolean): ResolvedThrow {
  let r = resolveThrow(shot, 3, stuck);
  for (let i = 0; i < 400 && !ok(r); i++) r = resolveThrow(shot, 3, stuck);
  return r;
}

export function showSplash(): Promise<void> {
  return new Promise((resolve) => {
    const board = aiBoard({ speed: 'fast', flight: 'slowmo' });
    const layer = h('div', { class: 'splash', role: 'presentation' },
      h('div', { class: 'splash-board' }, board.el),
      h('div', { class: 'splash-title' }, t('appName')),
    );
    document.body.appendChild(layer);
    // Scheibe so groß wie möglich
    const [vw, vh] = (board.el.style.aspectRatio || '1 / 1').split('/').map(Number);
    const fit = () => {
      const slot = layer.querySelector<HTMLElement>('.splash-board')!;
      board.el.style.maxWidth = 'none';
      board.el.style.width = `${Math.floor(Math.min(slot.clientWidth, slot.clientHeight * (vw / vh)))}px`;
    };
    fit();

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      board.cancel();
      layer.classList.add('out');
      setTimeout(() => {
        layer.remove();
        resolve();
      }, 320);
    };
    // Antippen überspringt die Animation
    layer.addEventListener('pointerdown', finish, { capture: true });

    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      await wait(250);
      const stuck: DartPose[] = [];
      const throwAt = async (shot: Shot, ok: (r: ResolvedThrow) => boolean) => {
        const t0 = performance.now();
        const r = forced(shot, stuck, ok);
        if (r.pose) stuck.push(r.pose);
        await board.throwDart(shot, r);
        const left = GAP_MS - (performance.now() - t0);
        if (left > 0) await wait(left);
      };
      const cleanT20 = (r: ResolvedThrow) => r.contact.kind === 'clean' && r.dart.ring === 'T' && r.dart.number === 20;
      await throwAt(t20Shot(-3, 0.5), cleanT20);
      if (done) return;
      await throwAt(t20Shot(6, -0.5), cleanT20);
      if (done) return;
      // dritter Pfeil genau auf den ersten → Bouncer
      const first = stuck[0].tip;
      await throwAt({ ...t20Shot(0, 0), x: first.x + 0.3, y: -first.y }, (r) => r.contact.kind === 'bounce' && r.contact.surface === 'dart');
      if (done) return;
      finish();
    })();
  });
}
