// Verrutschte Tipps retten: Rutscht der Finger auf einem Knopf ein paar Millimeter, wertet der Browser das als
// Ziehen und schickt keinen `click` – Klick und Vibration kamen aber schon. Hier wird der `click` nachgeholt.
// Gilt für alle Bedienknöpfe; Spieltasten (pressButton) zählen ohnehin schon beim Aufsetzen.
import { TAPPABLE } from './haptics';

/** Ab dieser Bewegung (px) greift die Rettung; darunter liefert der Browser den `click` selbst. */
const MIN_SLIP = 5;
/** Größte Bewegung, die noch als Tipp gilt – enger, wenn die Seite dabei gescrollt hat. */
export const MAX_SLIP = 40;
export const MAX_SLIP_SCROLLED = 24;

/** Ist eine Berührung mit dieser größten Bewegung ein verrutschter Tipp, der nachgeholt werden muss? */
export function isSlippedTap(maxMove: number, scrolled: boolean): boolean {
  return maxMove > MIN_SLIP && maxMove <= (scrolled ? MAX_SLIP_SCROLLED : MAX_SLIP);
}

let installed = false;
export function installSlipTap() {
  if (installed) return;
  installed = true;
  let cur: { id: number; el: HTMLElement; x: number; y: number; max: number; scrolled: boolean } | null = null;
  const track = (e: TouchEvent) => {
    const p = cur && [...e.changedTouches].find((q) => q.identifier === cur!.id);
    if (cur && p) cur.max = Math.max(cur.max, Math.hypot(p.clientX - cur.x, p.clientY - cur.y));
    return p;
  };

  document.addEventListener('touchstart', (e) => {
    cur = null;
    if (e.touches.length !== 1 || !(e.target instanceof Element)) return; // Mehrfinger-Gesten nie
    const el = e.target.closest<HTMLElement>(TAPPABLE);
    // Auswahllisten öffnet nur der Browser selbst; Spieltasten haben schon gezählt
    if (!el || el.matches('select, [data-press], :disabled, [aria-disabled=true]')) return;
    const p = e.changedTouches[0];
    cur = { id: p.identifier, el, x: p.clientX, y: p.clientY, max: 0, scrolled: false };
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', track, { capture: true, passive: true });
  document.addEventListener('scroll', () => { if (cur) cur.scrolled = true; }, { capture: true, passive: true });
  document.addEventListener('touchcancel', () => { cur = null; }, { capture: true, passive: true });
  document.addEventListener('touchend', (e) => {
    if (!track(e) || !cur) return;
    const { el, max, scrolled } = cur;
    cur = null;
    if (!el.isConnected || !isSlippedTap(max, scrolled)) return;
    if (e.cancelable) e.preventDefault(); // sonst käme evtl. zusätzlich der `click` des Browsers
    el.click();
  }, { capture: true, passive: false });
}
