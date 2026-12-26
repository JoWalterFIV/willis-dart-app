// Spieltasten (Würfe, Modifier, Ziffern, Undo), die schon beim Aufsetzen des Fingers zählen – im selben Moment wie Klick und Vibration.
// Ein `click` käme erst nach dem Loslassen und entfällt ganz, wenn der Finger dabei etwas rutscht:
// Dann wäre der Wurf mit Haptik quittiert, aber nie gezählt.
import { h } from '../dom';

let swallowClick = false;
let installed = false;

/** Den `click` nach einem schon gezählten Tipp verwerfen: Er könnte sonst eine inzwischen dort liegende Taste treffen. */
function install() {
  if (installed) return;
  installed = true;
  // Läuft vor dem pointerdown der Taste: jede neue Berührung beginnt ohne Sperre
  document.addEventListener('pointerdown', () => { swallowClick = false; }, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    if (!swallowClick || e.detail === 0) return; // detail 0 = Tastatur, Vorlesehilfe oder Skript
    e.stopPropagation();
    e.preventDefault();
  }, { capture: true });
}

type Attrs = Record<string, unknown> & { class: string };

/** Taste ohne Wurf-Haptik (Modifier, Ziffern, Undo). */
export function pressButton(attrs: Attrs, onPress: () => void, ...children: (Node | string)[]): HTMLButtonElement {
  install();
  return h('button', {
    ...attrs,
    'data-press': '', // Haptik beim Aufsetzen (haptics.ts), nicht erst beim click
    onpointerdown: (e: PointerEvent) => {
      if (attrs.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      swallowClick = true;
      onPress();
    },
    onclick: () => onPress(), // nur noch Tastatur, Vorlesehilfe oder Skript
  }, ...children);
}

/** Taste für eine Wurfeingabe. */
export function throwButton(attrs: Attrs, onThrow: () => void, ...children: (Node | string)[]): HTMLButtonElement {
  return pressButton({ ...attrs, 'data-haptic': 'throw' }, onThrow, ...children);
}
