// Vibration, Sound, Wake Lock – alles optional und fehlertolerant
import type { AppSettings } from '../storage/db';
import { getSettings } from '../storage/db';

let settings: AppSettings | null = null;
export async function loadFeedbackSettings() {
  settings = await getSettings();
}
export function setFeedbackSettings(s: AppSettings) {
  settings = s;
}

export function vibrate(pattern: number | number[] = 12) {
  if (!settings?.vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* nicht verfügbar */
  }
}

let ctx: AudioContext | null = null;
export function beep(freq = 880, ms = 60) {
  if (!settings?.sound) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = freq;
    g.gain.value = 0.08;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + ms / 1000);
  } catch {
    /* ignorieren */
  }
}

export function feedbackDart() {
  vibrate(12);
  beep(880, 40);
}
export function feedbackBust() {
  vibrate([60, 40, 60]);
  beep(220, 220);
}
export function feedbackCheckout() {
  vibrate([30, 30, 30, 30, 120]);
  beep(1320, 250);
}

// ---------- Wake Lock ----------
type Sentinel = { release(): Promise<void>; released?: boolean };
let lock: Sentinel | null = null;
let wanted = false;

async function acquire() {
  try {
    const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
    if (!wl) return;
    lock = await wl.request('screen');
  } catch {
    lock = null;
  }
}

function onVisibility() {
  if (wanted && document.visibilityState === 'visible') void acquire();
}

export function keepAwake(on: boolean) {
  wanted = on;
  if (on) {
    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
  } else {
    document.removeEventListener('visibilitychange', onVisibility);
    lock?.release().catch(() => undefined);
    lock = null;
  }
}
