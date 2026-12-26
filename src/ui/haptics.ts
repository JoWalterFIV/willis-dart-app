// Haptik, Klick-Ton und visuelles Tipp-Feedback – zentral für alle Eingaben.
// Android/Chrome: navigator.vibrate(). iOS (Safari ≥ 18): kein vibrate → System-Tick über
// das Umschalten eines versteckten <input type="checkbox" switch> per <label>.click().
import type { AppSettings } from '../storage/db';

/**
 * ui    – Bedienknöpfe (Modifier, Undo, Menüs, Einstellungen): etwas leichter
 * throw – jede Wurfeingabe, einheitlich (Zahl, Miss, Bull, Treffer/Daneben, 0–3, Aufnahme-OK)
 * bust  – Bust / ungültige Eingabe / ausgeschieden: kräftiger als ein Wurf
 * win   – Leg oder Spiel gewonnen: eigenes Muster
 */
export type HapticKind = 'ui' | 'throw' | 'bust' | 'win';
export type VibrationStrength = AppSettings['vibrationStrength'];

/** Android-Muster (ms): gerade Indizes = Vibration, ungerade = Pause. */
export const HAPTIC_PATTERNS: Record<HapticKind, number[]> = {
  ui: [40],
  throw: [45, 50, 75], // fühlt sich an wie bisher ein Triple („stark"): Tipp + kräftiger Nachimpuls
  bust: [110, 60, 110, 60, 160],
  win: [70, 90, 70, 90, 70, 90, 260],
};

export const STRENGTH_FACTOR: Record<VibrationStrength, number> = { weak: 0.7, normal: 1, strong: 1.5 };

/** iOS kennt nur einen einheitlichen Tick: Anzahl Ticks je Art (Abstand ca. 100 ms). */
export const IOS_TICKS: Record<HapticKind, number> = { ui: 1, throw: 1, bust: 2, win: 3 };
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
  plopSound: boolean;
}
let cfg: HapticSettings = { vibration: true, vibrationStrength: 'normal', iosHapticOn: 'down', sound: false, clickTone: false, plopSound: true };
let platform: HapticPlatform = 'none';
let lastPulseEnd = 0;

export function setHapticSettings(s: Pick<AppSettings, 'vibration' | 'vibrationStrength' | 'iosHapticOn' | 'sound' | 'clickTone' | 'plopSound'>) {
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
export function haptic(kind: HapticKind = 'ui') {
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
 * Ereignis-Haptik (Bust, Sieg) nach der Verarbeitung: ersetzt den noch laufenden Wurf-Impuls sofort
 * (vibrate() bricht ein laufendes Muster ab), damit das Ergebnis ohne Verzögerung spürbar ist.
 * Auf iOS wird gewartet, bis der Tipp-Tick vorbei ist.
 */
export function hapticEvent(kind: HapticKind) {
  if (platform !== 'ios') return haptic(kind);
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
  if (kind === 'bust') tone(220, 220, 0.08);
  else if (kind === 'win') tone(1320, 250, 0.08);
}

/** „Plopp" eines Pfeils im Board: kurzer, dumpfer Einschlag (gefiltertes Rauschen + tiefer Ton), lokal erzeugt. */
export function plop(volume = 1) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    // Rauschimpuls (Sisal) durch Bandpass
    const len = Math.floor(c.sampleRate * 0.05);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const noise = c.createBufferSource();
    noise.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650; // tiefer = dumpfer (vorher 1700 Hz)
    bp.Q.value = 0.7;
    const ng = c.createGain();
    ng.gain.value = 0.42 * volume;
    // gemeinsamer Tiefpass nimmt die Höhen weg
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    lp.Q.value = 0.5;
    lp.connect(c.destination);
    noise.connect(bp).connect(ng).connect(lp);
    // tiefer „Plopp"-Körper mit Pitch-Abfall
    const o = c.createOscillator();
    const og = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(170, t0);
    o.frequency.exponentialRampToValueAtTime(65, t0 + 0.09);
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.exponentialRampToValueAtTime(0.6 * volume, t0 + 0.005);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
    o.connect(og).connect(lp);
    noise.start(t0);
    o.start(t0);
    o.stop(t0 + 0.16);
  } catch {
    /* ignorieren */
  }
}

/** Hilfsfunktion: kurzer gefilterter Rauschimpuls. */
function noiseBurst(c: AudioContext, t0: number, ms: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
  const len = Math.max(1, Math.floor(c.sampleRate * (ms / 1000)));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

/** Hilfsfunktion: abklingender Sinuston (Teilton). */
function ping(c: AudioContext, t0: number, freq: number, ms: number, gain: number, endFreq?: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.frequency.setValueAtTime(freq, t0);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t0 + ms / 1000);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + ms / 1000 + 0.02);
}

/** „Klack": Metall auf Metall (Pfeil trifft Pfeil) – rau und kratzig statt glockenrein. */
export function klack(volume = 1) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    // harter Anschlag mit breitem Rauschanteil
    noiseBurst(c, t0, 30, 3200, 0.5, 0.55 * volume);
    noiseBurst(c, t0, 12, 6500, 0.8, 0.35 * volume, 'highpass');
    // leicht verstimmte, kurz abklingende Teiltöne (unharmonisch = metallisch-schräg)
    ping(c, t0, 2480, 55, 0.12 * volume, 2380);
    ping(c, t0, 2530, 45, 0.1 * volume, 2420);
    ping(c, t0, 3710, 35, 0.07 * volume);
    ping(c, t0, 1340, 70, 0.06 * volume, 1250);
    // kurzes Nachschleifen Metall an Metall
    scrapeNoise(c, t0 + 0.012, 55, 0.18 * volume, 4200);
  } catch {
    /* ignorieren */
  }
}

/** Rauschen mit Rauheit (Amplitudenmodulation) und Filterschwenk – Grundlage für Schrappgeräusche. */
function scrapeNoise(c: AudioContext, t0: number, ms: number, gain: number, freq: number, short = false) {
  const len = Math.max(1, Math.floor(c.sampleRate * (ms / 1000)));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  let grain = 0;
  for (let i = 0; i < len; i++) {
    if (i % 90 === 0) grain = 0.35 + Math.random() * 0.65; // körnig: wechselnde Lautstärke
    const x = i / len;
    // short: sofort laut, schnell abfallend (knapper); sonst weicher Bogen
    const env = short ? Math.min(1, x * 25) * (1 - x) ** 2.2 : Math.sin(Math.PI * x) ** 0.7;
    data[i] = (Math.random() * 2 - 1) * grain * env;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.1;
  f.frequency.setValueAtTime(freq, t0);
  f.frequency.exponentialRampToValueAtTime(freq * 0.6, t0 + ms / 1000);
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

/** Schrappen: Pfeil streift die Flights eines steckenden Pfeils – kurzes „tsch" mit hartem Abschluss („ck"). */
export function scrape(volume = 1, delayMs = 0) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime + delayMs / 1000;
    const ms = 32 + Math.random() * 14;
    // „tsch": kurz, körnig, schnell abklingend
    scrapeNoise(c, t0, ms, 0.3 * volume, 3400 + Math.random() * 700, true);
    // „ck": harter, sehr kurzer Anschlag am Ende
    const tc = t0 + (ms - 6) / 1000;
    noiseBurst(c, tc, 5, 5200, 1.4, 0.38 * volume, 'highpass');
    ping(c, tc, 1900, 14, 0.16 * volume, 1500);
  } catch {
    /* ignorieren */
  }
}

/** Abgeprallter Pfeil landet auf dem Boden: dumpfer Aufprall, Klirren, kleiner Nachhüpfer. */
export function floorDrop(volume = 1) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    ping(c, t0, 140, 110, 0.35 * volume, 55);
    noiseBurst(c, t0, 40, 900, 0.8, 0.35 * volume);
    noiseBurst(c, t0 + 0.005, 25, 3200, 1.5, 0.25 * volume);
    ping(c, t0 + 0.005, 2300, 70, 0.07 * volume);
    // Nachhüpfer
    noiseBurst(c, t0 + 0.17, 20, 2800, 1.5, 0.14 * volume);
    ping(c, t0 + 0.17, 120, 60, 0.12 * volume, 60);
    noiseBurst(c, t0 + 0.27, 12, 2600, 1.5, 0.06 * volume);
  } catch {
    /* ignorieren */
  }
}

/** Robin Hood: Spitze bohrt sich in den Schaft des anderen Pfeils – trockenes „Tock". */
export function robinTock(volume = 1) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    ping(c, t0, 720, 70, 0.35 * volume, 420);
    noiseBurst(c, t0, 25, 1500, 1, 0.3 * volume);
  } catch {
    /* ignorieren */
  }
}

/** „Pff": Pfeil im Schaumstoff-Surround – weich, gedämpft. */
export function foamPff(volume = 1) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    const len = Math.floor(c.sampleRate * 0.09);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const x = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.min(1, x * 12) * (1 - x) ** 1.5;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const g = c.createGain();
    g.gain.value = 0.32 * volume;
    src.connect(lp).connect(g).connect(c.destination);
    src.start(t0);
    ping(c, t0, 110, 60, 0.12 * volume, 70);
  } catch {
    /* ignorieren */
  }
}

/** „Brrck": Spitze knallt auf den harten Rand der Scheibe – laut, hart, mit kurzem Rattern. */
export function edgeBrrck(volume = 1) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    // „brr": kurzes Rattern aus schnellen harten Anschlägen
    for (let k = 0; k < 4; k++) noiseBurst(c, t0 + k * 0.011, 8, 1500 + k * 250, 0.9, (0.55 - k * 0.08) * volume);
    ping(c, t0, 240, 90, 0.5 * volume, 110);
    // „ck": harter Abschluss
    noiseBurst(c, t0 + 0.05, 10, 3200, 1.2, 0.5 * volume, 'highpass');
    ping(c, t0 + 0.05, 1400, 25, 0.22 * volume, 1100);
  } catch {
    /* ignorieren */
  }
}

/** Lautes „Tock": Spitze trifft Draht, Ziffer oder die Wand. */
export function hardTock(volume = 1) {
  if (!cfg.plopSound) return;
  try {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime;
    ping(c, t0, 950, 55, 0.5 * volume, 520);
    ping(c, t0, 2100, 25, 0.18 * volume);
    noiseBurst(c, t0, 18, 2400, 0.9, 0.45 * volume);
  } catch {
    /* ignorieren */
  }
}

/** Audio im Tap-Handler entsperren (iOS/Chrome erlauben Ton erst nach einer Nutzergeste). */
export function unlockAudio() {
  if (!cfg.plopSound && !cfg.sound && !cfg.clickTone) return;
  try {
    audio();
  } catch {
    /* ignorieren */
  }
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

/** Wurfeingaben sind mit data-haptic="throw" markiert, alles andere ist Bedienung (ui). */
function kindOf(el: HTMLElement): HapticKind {
  const k = el.closest<HTMLElement>('[data-haptic]')?.dataset.haptic as HapticKind | undefined;
  if (k && k in HAPTIC_PATTERNS) return k;
  return 'ui';
}

let installed = false;
/**
 * Einmalig: delegierte Listener für alle Buttons der App.
 * Spieltasten (data-press) antworten schon beim Aufsetzen – da zählen sie auch.
 * Alle anderen Knöpfe antworten erst beim echten `click`, damit Scrollen nichts auslöst.
 */
export function installHaptics() {
  if (installed) return;
  installed = true;
  platform = detectPlatform(typeof navigator === 'undefined' ? undefined : navigator);
  /** Beim Aufsetzen getroffene Tastenart je Finger (die Taste kann beim Loslassen schon ersetzt sein). */
  const downKind = new Map<number, HapticKind>();
  /** Letzte Berührung galt einer Spieltaste: Der `click` danach ist schon quittiert (und trifft evtl. einen neuen Knopf). */
  let pressed = false;
  const onDown = (e: PointerEvent) => {
    pressed = false;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = tappable(e.target);
    if (!el?.matches('[data-press]')) return;
    pressed = true;
    flashElement(el);
    unlockAudio();
    clickTone();
    if (platform === 'ios' && cfg.iosHapticOn === 'up') downKind.set(e.pointerId, kindOf(el));
    else haptic(kindOf(el));
  };
  const onUp = (e: PointerEvent) => {
    const kind = downKind.get(e.pointerId);
    downKind.delete(e.pointerId);
    if (kind) haptic(kind);
  };
  const onClick = (e: MouseEvent) => {
    if (pressed && e.detail !== 0) return;
    const el = tappable(e.target);
    if (!el || el.matches('[data-press]')) return;
    // Schalter: Der Browser schickt nach dem Klick auf die Zeile noch einen auf das Kästchen – nur der zählt
    if (el.matches('label.switch') && !(e.target instanceof HTMLInputElement)) return;
    unlockAudio();
    clickTone();
    haptic(kindOf(el));
  };
  document.addEventListener('click', onClick, { capture: true, passive: true });
  document.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  document.addEventListener('pointerup', onUp, { capture: true, passive: true });
  document.addEventListener('pointercancel', (e) => downKind.delete(e.pointerId), { capture: true, passive: true });
}
