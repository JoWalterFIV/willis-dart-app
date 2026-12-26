// Hilfe – für Spieler mit Dart-Grundkenntnissen: erklärt die App, nicht das Dartspiel an sich
import { h, header } from '../dom';
import { t } from '../../i18n';

type Block = string | string[];
interface Section { title: string; body: Block[] }

const SECTIONS: Section[] = [
  {
    title: 'Schnellstart',
    body: [
      'Spieler anlegen (👥), Modus wählen, im Setup Spieler antippen und mit ▲/▼ die Reihenfolge festlegen, optional einen KI-Gegner dazunehmen, bei Bedarf ein Ergebnis-Profil wählen – „Spiel starten".',
      'Ein laufendes Spiel wird nach jedem Pfeil gespeichert. App schließen, Handy sperren: über „Spiel fortsetzen" geht es genau dort weiter. Es gibt immer nur ein offenes Spiel – wer ein neues startet, wird gefragt, ob das alte verworfen werden soll.',
    ],
  },
  {
    title: 'Eingabe & Korrektur',
    body: [
      [
        'Keypad (pfeilweise): Modifier Double/Triple antippen, dann die Zahl. Der Modifier springt danach auf Single zurück. „25" = Single-Bull, „Bull" = Bullseye (50), „Miss" = daneben.',
        'Aufnahme (nur X01): die Summe der Aufnahme eintippen, „OK". Liegt der Rest im Doppelbereich, fragt die App, wie viele Pfeile aufs Doppel gingen – das braucht die Checkout-Quote. Beim Checkout fragt sie, mit dem wievielten Pfeil gecheckt wurde.',
        '↶ Rückgängig nimmt den letzten eigenen Pfeil zurück – beliebig oft, auch über Aufnahme- und Leg-Grenzen hinweg. KI-Würfe danach werden mit zurückgenommen. Auch nach Spielende im Ergebnis-Bildschirm möglich.',
        'Jeder Wurf gibt sofort Haptik (Bust: kräftiger, Sieg: eigenes Muster). Stärke und Töne in den Einstellungen.',
      ],
    ],
  },
  {
    title: 'X01',
    body: [
      [
        'Startwert 301/501/701/901 oder frei. Single-, Double- oder Master-Out (Double oder Triple), optional Double-In.',
        'Bust nach den üblichen Regeln: Rest unter 0, Rest 1 (auch bei Master-Out) oder 0 ohne gültigen Abschluss – die Aufnahme zählt dann 0.',
        'Legs „First to N", optional Sets. Der Anwurf wechselt mit jedem Leg.',
        'Unter der Punktzahl steht die letzte Aufnahme jedes Spielers; die des Spielers, der gerade geworfen hat, ist fett. Darüber der Checkout-Vorschlag für die verbleibenden Pfeile.',
      ],
    ],
  },
  {
    title: 'Cricket',
    body: [
      [
        'Felder 15–20 und Bull. Single = 1 Mark, Double = 2, Triple = 3; 25 = 1 Mark, Bull = 2 Marks. Drei Marks schließen ein Feld ( / X Ⓧ ).',
        'Standard: Überzählige Marks auf einem eigenen geschlossenen Feld bringen Punkte, solange mindestens ein Gegner es noch offen hat. Gewonnen hat, wer alles zu hat und mindestens gleich viele Punkte hat; sonst wird weitergespielt.',
        'Cut-Throat: Die Punkte gehen an alle Gegner, die das Feld noch offen haben – wer alles zu hat und die wenigsten Punkte, gewinnt.',
        'Ohne Punkte: Nur Schließen zählt.',
        'Tote Felder (alle haben geschlossen) sind ausgegraut und zählen nichts.',
        '„Andere Zahl" zählt wie Miss, wird aber als Wurf vermerkt. „Rest daneben" beendet die Aufnahme mit Fehlwürfen.',
        'Live-Anzeige MPR (Marks pro Runde = zählende Marks pro 3 Pfeile) des aktiven Spielers.',
      ],
    ],
  },
  {
    title: 'Double-Round',
    body: [
      '10 Runden à 3 Pfeile auf halbierende Doppel: Start mit D20, D18 … D2, jeweils gefolgt von der Hälfte und deren Hälfte (z. B. D20 → D10 → D5). Ist die Hälfte keine ganze Zahl, ist das Ziel Bull und die Runde endet dort. Jeder Treffer = 1 Punkt, maximal 30. Optional zählt Single-Bull beim Bull-Ziel.',
    ],
  },
  {
    title: "Bob's 27",
    body: [
      'Start mit 27 Punkten, Ziele D1 bis D20 und optional Bull. Je Ziel 3 Pfeile: jeder Treffer bringt den Wert des Doppels, kein Treffer kostet ihn einmal (D1 = 2, Bull = 50). Wer auf 0 oder darunter fällt, scheidet aus – außer „Weiterspielen trotz Minus" ist an.',
      'Eingabe wahlweise schnell (0–3 Treffer je Ziel) oder pfeilweise (Treffer/Daneben).',
    ],
  },
  {
    title: 'KI-Gegner',
    body: [
      [
        '10 Stufen von „Anfänger" (Ø ~15, ca. 100 Pfeile pro 501-Leg) bis „Profi" (Ø ~100). Die Stufen sind per Simulation auf den angegebenen 3-Dart-Average kalibriert.',
        'Die KI wirft physikalisch: Sie zielt auf echte Board-Koordinaten und streut normalverteilt, mit Formschwankung pro Aufnahme. Aufs Doppel streut sie stärker als beim Scoring. Stufe 1–3 spielen wie in der Kneipe (auf die 20, ab ca. 60 Rest auf einen geraden Rest, kein Bull-Finish), ab Stufe 4 mit Profi-Checkoutwegen (Stufe 4–6 erst ab 100 Rest, darüber immer auf die Triple-20), bei denen sie sich gelegentlich verrechnet – je höher die Stufe, desto seltener.',
        'Steckende Pfeile können im Weg sein: meist Ablenker, selten Bouncer (0 Punkte). Treffer auf Ziffern, Board-Rand oder einen Draht können abprallen und zählen dann ebenfalls 0 – wie am echten Board.',
        'Mitwachsend (nur mit genau einem menschlichen Spieler): nach jedem gewonnenen Leg +1 Stufe, nach jedem verlorenen −1. Die Stufe wird pro Spieler gespeichert.',
        '„Wie ich" (ab 10 eigenen X01-Legs): schlägt die Stufe knapp unter dem eigenen Average vor.',
        'Darstellung in den Einstellungen: Sofort, Schnell (Scheibe, ca. 3–4 s pro Aufnahme) oder Realistisch (ca. 10 s); Flugtempo Zeitlupe oder Echt. Antippen der Scheibe spult die laufende Aufnahme vor.',
      ],
    ],
  },
  {
    title: 'Statistik',
    body: [
      [
        '3-Dart-Average: Punkte pro 3 Pfeile, Busts zählen mit 0 Punkten und immer als volle Aufnahme (3 Pfeile).',
        'First-9: Average der ersten drei Aufnahmen jedes Legs.',
        'Checkout-Quote: gecheckte Legs ÷ Pfeile aufs Doppel. Als Doppelversuch zählt jeder Pfeil, der bei einem mit einem Pfeil checkbaren Rest geworfen wird – gerader Rest bis 40 oder 50 – (bei Aufnahme-Eingabe die angegebene Zahl).',
        'Best Leg: wenigste Pfeile für ein gewonnenes Leg. 100+/140+/180: Anzahl der Aufnahmen in diesen Bereichen.',
        'Cricket: MPR gesamt und je Spiel, Siege/Niederlagen je Variante, Trefferanteil je Feld, Anteil Triples, höchste Runde, 9-Mark-Runden und White Horse (drei verschiedene Triples 15–20 in einer Aufnahme).',
        'Doppel-Matrix: Trefferquote je Doppel aus Double-Round und Bob\'s 27.',
        'Ergebnis-Profile: Beim Spielstart wählst du, wohin das Ergebnis zählt (Vorgabe „Just for fun", eigene Profile z. B. „Training" oder „Kneipe"). Die Statistik zeigt alle oder ein einzelnes Profil. Im Ergebnis-Bildschirm lässt sich das Profil noch ändern, umbenennen und löschen geht in den Einstellungen.',
        'Gezählt werden nur beendete Spiele. KI-Spieler erscheinen nicht in der Statistik.',
      ],
    ],
  },
  {
    title: 'Installation, Offline & Backup',
    body: [
      [
        'iPhone: in Safari öffnen → Teilen → „Zum Home-Bildschirm". Android: in Chrome → Menü → „App installieren".',
        'Nach dem ersten Öffnen läuft die App komplett offline. Updates erscheinen als Hinweis – nie mitten im Spiel.',
        'Alle Daten liegen nur auf dem Gerät. Safari kann Daten nicht installierter Web-Apps nach längerer Nichtnutzung löschen – daher regelmäßig unter Einstellungen → Backup exportieren. Der Import ersetzt alle lokalen Daten.',
        'iPhone: Haptik gibt es ab iOS 18. Spürst du nichts, in den Einstellungen „Haptik-Tick: beim Loslassen" wählen. Im Stummmodus spielt Safari meist keine Töne ab.',
      ],
    ],
  },
];

function block(b: Block): HTMLElement {
  return Array.isArray(b) ? h('ul', null, b.map((li) => h('li', null, li))) : h('p', null, b);
}

export async function helpScreen(root: HTMLElement) {
  root.append(header(t('help.title')));
  root.append(
    h('div', { class: 'help' },
      SECTIONS.map((sec, i) =>
        h('details', { class: 'card help-sec', open: i === 0 },
          h('summary', null, sec.title),
          sec.body.map(block),
        ),
      ),
    ),
  );
}
