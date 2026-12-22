// Haptik, Klick-Ton und visuelles Tipp-Feedback – zentral für alle Eingaben.
// Android/Chrome: navigator.vibrate(). iOS (Safari ≥ 18): kein vibrate → System-Tick über
// das Umschalten eines versteckten <input type="checkbox" switch> per <label>.click().
import type { AppSettings } from '../storage/db';

export type HapticKind = 'tap' | 'light' | 'strong' | 'error' | 'undo' | 'win';
export type VibrationStrength = AppSettings['vibrationStrength'];

/** Android-Muster (ms): gerade Indizes = Vibration, ungerade = Pause. */
export const HAPTIC_PATTERNS: Record<HapticKind, number[]> = {
  tap: [25],
  light: [15],
  strong: [45],
  error: [50, 60, 50],
  undo: [15, 40, 15],
  win: [60, 80, 60, 80, 120],
};

export const STRENGTH_FACTOR: Record<VibrationStrength, number> = { weak: 0.6, normal: 1, strong: 1.6 };

/** iOS kennt nur einen einheitlichen Tick: Anzahl Ticks je Art (Abstand ca. 100 ms). */
export const IOS_TICKS: Record<HapticKind, number> = { tap: 1, light: 1, strong: 1, undo: 1, error: 2, win: 3 };
const IOS_TICK_GAP = 100;

/** Muster mit Stärkefaktor (nur die Vibrationsdauern, Pausen bleiben). */
export function scaledPattern(kind: HapticKind, strength: VibrationStrength = 'normal'): number[] {
  const f = STRENGTH_FACTOR[strength] ?? 1;
  return HAPTIC_PATTERNS[kind].map((ms, i) => (i % 2 === 0 ? Math.max(1, Math.round(ms * f)) : ms));
}

export function patternDuration(p: number[]): number {
  return p.reduce((a, b) => a + b, 0);
}

export type HapticPlatform = 'vibrate' | 'ios' | 'none';

interface NavLike {
  vibrate?: unknown;
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

/** Feature-Erkennung: vibrate vorhanden → Android-Weg; sonst iOS-Workaround nur auf iOS. */
export function detectPlatform(nav: NavLike | undefined): HapticPlatform {
  if (!nav) return 'none';
  if (typeof nav.vibrate === 'function') return 'vibrate';
  const ua = nav.userAgent ?? '';
  const iOS = /iPhone|iPad|iPod/.test(ua) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1);
  return iOS ? 'ios' : 'none';
}

// ---------- Zustand ----------
interface HapticSettings {
  vibration: boolean;
  vibrationStrength: VibrationStrength;
  iosHapticOn: 'down' | 'up';
  sound: boolean;
  clickTone: boolean;
}
let cfg: HapticSettings = { vibration: true, vibrationStrength: 'normal', iosHapticOn: 'down', sound: false, clickTone: false };
let platform: HapticPlatform = 'none';
let lastPulseEnd = 0;

export function setHapticSettings(s: Pick<AppSettings, 'vibration' | 'vibrationStrength' | 'iosHapticOn' | 'sound' | 'clickTone'>) {
  cfg = { ...cfg, ...s };
}

export function hapticPlatform(): HapticPlatform {
  return platform;
}

// ---------- iOS-Tick ----------
let iosLabel: HTMLLabelElement | null = null;
function iosTick() {
  if (!iosLabel) {
    iosLabel = document.createElement('label');
    iosLabel.setAttribute('aria-hidden', 'true');
    iosLabel.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    iosLabel.appendChild(input);
    document.body.appendChild(iosLabel);
  }
  iosLabel.click();
}

/** Löst sofort einen Haptik-Impuls aus (im Tap-Handler aufrufen, synchron zur Nutzergeste). */
export function haptic(kind: HapticKind = 'tap') {
  if (!cfg.vibration) return;
  try {
    if (platform === 'vibrate') {
      const p = scaledPattern(kind, cfg.vibrationStrength);
      navigator.vibrate(p);
      lastPulseEnd = performance.now() + patternDuration(p);
    } else if (platform === 'ios') {
      const n = IOS_TICKS[kind];
      iosTick();
      for (let i = 1; i < n; i++) setTimeout(iosTick, i * IOS_TICK_GAP); // Folge-Ticks ggf. nicht zuverlässig
      lastPulseEnd = performance.now() + (n - 1) * IOS_TICK_GAP + 20;
    }
  } catch {
    /* nicht verfügbar */
  }
}

/**
 * Ereignis-Haptik (Bust, Checkout, Feld geschlossen, Sieg): zweiter, deutlich anderer Impuls
 * nach der Verarbeitung – wartet, bis der Tipp-Impuls vorbei ist, damit er ihn nicht abschneidet.
 */
export function hapticEvent(kind: HapticKind) {
  const wait = Math.max(0, lastPulseEnd + 70 - performance.now());
  if (wait === 0) haptic(kind);
  else setTimeout(() => haptic(kind), wait);
}

// ---------- Ton ----------
let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

function tone(freq: number, ms: number, gain: number, type: OscillatorType = 'sine') {
  try {
    const c = audio();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t0 = c.currentTime;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + ms / 1000 + 0.01);
  } catch {
    /* ignorieren */
  }
}

/** Kurzer, lokal erzeugter Klick (keine Datei nötig). */
export function clickTone() {
  if (cfg.clickTone) tone(1800, 18, 0.06, 'square');
}

/** Signaltöne für Ereignisse. */
export function eventTone(kind: HapticKind) {
  if (!cfg.sound) return;
  if (kind === 'error') tone(220, 220, 0.08);
  else if (kind === 'win') tone(1320, 250, 0.08);
  else if (kind === 'strong') tone(990, 60, 0.06);
}

/** Ereignis-Feedback = Haptik + optionaler Signalton. */
export function feedbackEvent(kind: HapticKind) {
  hapticEvent(kind);
  eventTone(kind);
}

// ---------- Visuelles Tipp-Feedback ----------
/** Taste ca. 120 ms invertiert aufleuchten lassen (Overlay, übersteht Neu-Rendern der Taste). */
export function flashElement(el: Element) {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const f = document.createElement('div');
  f.className = 'tap-flash';
  const radius = getComputedStyle(el).borderRadius;
  f.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${radius}`;
  document.body.appendChild(f);
  setTimeout(() => f.remove(), 160);
}

// ---------- Zentraler Listener ----------
const TAPPABLE = 'button, [role=button], [role=checkbox], [role=radio], [role=tab], a.btn, label.switch, select';

function tappable(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>(TAPPABLE);
  if (!el) return null;
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return null;
  if (el.closest('[data-haptic="off"]')) return null;
  return el;
}

function kindOf(el: HTMLElement): HapticKind {
  const k = el.closest<HTMLElement>('[data-haptic]')?.dataset.haptic as HapticKind | undefined;
  if (k && k in HAPTIC_PATTERNS) return k;
  if (el.tagName === 'A' || el.closest('nav, .topbar')) return 'light';
  return 'tap';
}

let installed = false;
/** Einmalig: ein delegierter pointerdown-Listener für alle Buttons der App. */
export function installHaptics() {
  if (installed) return;
  installed = true;
  platform = detectPlatform(typeof navigator === 'undefined' ? undefined : navigator);
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = tappable(e.target);
    if (!el) return;
    flashElement(el);
    clickTone();
    if (!(platform === 'ios' && cfg.iosHapticOn === 'up')) haptic(kindOf(el));
  };
  const onUp = (e: PointerEvent) => {
    if (platform !== 'ios' || cfg.iosHapticOn !== 'up') return;
    const el = tappable(e.target);
    if (el) haptic(kindOf(el));
  };
  document.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  document.addEventListener('pointerup', onUp, { capture: true, passive: true });
}
