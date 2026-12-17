# Willi's Dart-App – Arbeitsanweisung für Claude Code

## 0. Ziel und Rahmen

**App-Name:** „Willi's Dart-App“ (Kurzname für den Homescreen: „Willi's Darts“)

Baue eine **Dart-Scoring-App** für das Handy (iOS und Android) als **installierbare Progressive Web App (PWA)** auf Basis von HTML/CSS/JavaScript. Die App läuft komplett offline, braucht kein Backend und speichert alle Daten lokal auf dem Gerät.

Drei Spielmodi:

1. **X01** (301/501/701/901, Double-In/Double-Out, 1–4 Spieler, optional KI-Gegner)
2. **Double-Round** (Halbierungs-Doppel-Training)
3. **Bob's 27** (Doppel-Training)

Arbeite in kleinen, testbaren Schritten (siehe Abschnitt 9). Frage nach, bevor du von Spielregeln in diesem Dokument abweichst.

---

## 1. Technik

- **Build:** Vite + **TypeScript** (Vanilla, kein schweres Framework). Wenn ein UI-Framework sinnvoll erscheint, dann höchstens Preact oder Lit – vorher kurz begründen.
- **PWA:** `manifest.webmanifest` (Name, Icons 192/512, `display: standalone`, `orientation: portrait`, Theme-Farbe) und Service Worker (z. B. `vite-plugin-pwa`) mit Offline-Cache aller Assets.
- **Icon:** Vorlage ist `willis-dart-icon.svg` (liegt dem Projekt bei, nach `public/` kopieren). Daraus per Build-Skript (z. B. `sharp` oder `@vite-pwa/assets-generator`) erzeugen: PNG 192 und 512 (`purpose: any`), 512 maskable (Motiv liegt bereits in der sicheren Zone), `apple-touch-icon` 180×180 und Favicon. Theme- und Hintergrundfarbe: `#0d1117`.
- **iOS-Besonderheiten:** `apple-touch-icon`, `apple-mobile-web-app-capable`, Safe-Area-Insets (`env(safe-area-inset-*)`) beachten, kein Hover-abhängiges UI, Doppeltipp-Zoom unterbinden (`touch-action: manipulation`).
- **Speicher:** IndexedDB (z. B. über `idb`), Zugriff gekapselt in einem Storage-Modul. Kein `localStorage` für Spieldaten.
  - Hinweis: Safari kann Speicher nicht installierter Web-Apps nach längerer Nichtnutzung löschen. Deshalb **Export/Import aller Daten als JSON** einbauen (Einstellungen → Backup).
- **Offline-Strategie (wichtig, Einsatz in Kneipe mit schlechtem Netz):** Alle Assets werden beim ersten Aufruf vollständig **vorab gecacht** (Precache). Seitenaufrufe werden **immer sofort aus dem Cache** bedient (Cache-First), nie „Network-First“: Ein langsames oder hängendes Netz darf den Start nie verzögern. Die Suche nach Updates läuft nur im Hintergrund. In den Einstellungen anzeigen: „Offline bereit ✓“, sobald der Precache vollständig ist.
- **Wake Lock:** Während eines laufenden Spiels Bildschirm wach halten (Screen Wake Lock API, wo verfügbar; ohne Fehler, wenn nicht).
- **Keine** externen Netzwerkzugriffe zur Laufzeit, keine Tracker, keine CDNs.
- **Tests:** Vitest für die gesamte Spiellogik. Die Spiellogik ist **reine, UI-unabhängige** TypeScript-Logik.

### Projektstruktur (Vorschlag)

```
src/
  core/            # reine Spiellogik, keine DOM-Zugriffe
    board.ts       # Board-Geometrie, Segmente, Wertberechnung
    dart.ts        # Typen: Dart, Turn, Segment
    x01.ts
    doubleRound.ts
    bobs27.ts
    checkout.ts    # Checkout-Vorschläge
    ai.ts          # KI-Gegner
    stats.ts
  storage/
    db.ts          # IndexedDB-Wrapper
    backup.ts      # JSON Export/Import
  ui/
    screens/       # Home, Spieler, Setup, Spiel, Ergebnis, Statistik, Einstellungen
    components/    # Keypad, Dartboard-Input, Scoreboard
  main.ts
tests/
```

---

## 2. Datenmodell

```ts
type Ring = 'S' | 'D' | 'T' | 'SB' | 'DB' | 'MISS'; // SB = Single Bull (25), DB = Bull (50)
interface Dart { ring: Ring; number: number | null; } // number 1–20, null bei Bull/Miss
// Wert: S=n, D=2n, T=3n, SB=25, DB=50, MISS=0. DB zählt als Double.

interface Player {
  id: string; name: string; color: string;
  isAI: boolean; aiLevel?: 1|2|3|4|5;
  createdAt: number;
}

interface GameRecord {
  id: string; mode: 'x01' | 'doubleRound' | 'bobs27';
  settings: object;          // modusabhängig
  playerIds: string[];
  turns: { playerId: string; darts: Dart[]; meta?: object }[];
  startedAt: number; finishedAt?: number;
  winnerId?: string; result: object;   // modusabhängig
}
```

- Jedes Spiel wird **pfeilgenau** gespeichert (nicht nur Aufnahmesummen), damit Statistiken nachträglich berechenbar sind.
- Ein laufendes Spiel wird nach jedem Pfeil persistiert und kann nach App-Neustart **fortgesetzt** werden.
- **Undo** (beliebig viele Schritte innerhalb des laufenden Spiels) ist Pflicht – leicht erreichbar, groß.

---

## 3. Eingabe (wichtigster UX-Punkt)

Zwei Eingabearten, in den Einstellungen umschaltbar, im Spiel per Toggle wechselbar:

1. **Segment-Keypad (Standard):** Tasten `Single / Double / Triple` als Modifier, darunter 1–20, `25`, `Bull`, `Miss`. Modifier springt nach jedem Pfeil auf Single zurück.
2. **Dartboard-Tap:** SVG-Dartscheibe in Standardreihenfolge (20 oben, dann 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5). Tippen ermittelt Segment per Polarkoordinaten. Optional Lupe/Vergrößerung beim Drücken für die schmalen Ringe.

Zusätzlich nur für X01: **Aufnahme-Eingabe** (Summe der Aufnahme als Zahl, 0–180), ungültige Summen (z. B. 179, 178, 176, 175, 173, 172, 169, 166, 163) ablehnen. Bei dieser Eingabe wird beim Checkout nachgefragt, mit dem wievielten Pfeil gecheckt wurde und ob das letzte ein Double war (für Statistik / Double-Out-Prüfung).

Große Touch-Ziele (min. 48 px), einhändig bedienbar, Hochformat. Haptisches Feedback (`navigator.vibrate`, wo verfügbar).

---

## 4. Spielmodus X01

### Einstellungen
- Startwert: 301, 501, 701, 901, frei wählbar
- **Double-In** an/aus, **Double-Out** an/aus (optional zusätzlich: Master-Out = Double oder Triple)
- Spieler: 1–4, aus gespeicherten Spielern wählen oder neu anlegen
- **KI-Gegner** zuschaltbar (Stärke 1–5), z. B. als Gegner im Singlemodus
- Legs/Sets: „First to N Legs“ (Standard 1), optional Sets; Anwurf wechselt pro Leg

### Regeln
- Pro Aufnahme 3 Pfeile, Punktzahl wird abgezogen.
- **Double-In:** Punkte zählen erst ab dem ersten Double-Treffer (inkl. Bull); dieser Pfeil zählt schon mit. Pfeile davor zählen 0.
- **Bust** (Aufnahme ungültig, Stand zurück auf Beginn der Aufnahme, Aufnahme sofort beendet):
  - Rest < 0
  - Rest = 1 bei Double-Out
  - Rest = 0, aber letzter Pfeil kein Double (bei Double-Out) bzw. kein Double/Triple (Master-Out)
- Leg gewonnen bei Rest = 0 mit gültigem Abschluss.

### Anzeige
- Großer Restwert pro Spieler, aktiver Spieler hervorgehoben, Pfeile der laufenden Aufnahme
- **Checkout-Vorschlag** bei Rest ≤ 170 (mit Double-Out) bzw. passende Wege ohne Double-Out; berücksichtigt die Anzahl verbleibender Pfeile. Vorschläge als Tabelle/Algorithmus in `checkout.ts`, bevorzugt gängige Wege (z. B. 170 = T20 T20 Bull, 32 = D16).
- Live-Statistik: 3-Dart-Average, Pfeile im Leg

### Statistik (pro Spieler, gespeichert)
- 3-Dart-Average (gesamt / pro Spiel), First-9-Average
- Checkout-Quote (Treffer auf Double ÷ Würfe auf ein Double, wenn checkbar)
- Höchster Checkout, 100+/140+/180er-Anzahl, Best Leg (Pfeile)

---

## 5. KI-Gegner

Realistische Simulation über **Streuung auf der echten Board-Geometrie**, nicht über Zufallspunkte:

1. KI wählt ein **Ziel** (Strategie): Scoring auf T20 (bei Bedarf T19 als Ausweichziel), im Finish den Checkout-Weg aus `checkout.ts`, Setup-Würfe, um auf ein gutes Double zu kommen (bevorzugt D16, D20, D8).
2. Zielpunkt in mm auf der Scheibe → normalverteilte Abweichung (σ abhängig von Stärke) → getroffenes Segment über echte Ringradien (Bull 6,35 mm, Single-Bull 15,9 mm, Triple 99–107 mm, Double 162–170 mm).
3. Stärkestufen per σ kalibrieren, sodass grob folgende 3-Dart-Averages entstehen (per Simulation in einem Test verifizieren und σ entsprechend einstellen):

| Stufe | Ziel-Average |
|---|---|
| 1 | ~30 |
| 2 | ~45 |
| 3 | ~60 |
| 4 | ~75 |
| 5 | ~90 |

- KI-Würfe werden animiert nacheinander angezeigt (ca. 600 ms pro Pfeil, in Einstellungen abschaltbar).
- Die KI ist intern ein Spieler mit `isAI: true`, ihre Statistiken werden aber separat bzw. gar nicht in die Bestenlisten übernommen.

### Verfügbarkeit in allen Modi
- Der KI-Gegner ist in **allen drei Spielmodi** verfügbar und im Spiel-Setup **zuschaltbar** (Standard: aus), auch zusammen mit mehreren menschlichen Spielern (insgesamt max. 4 Teilnehmer).
- **X01:** Strategie wie oben (Scoring, Setup, Checkout).
- **Double-Round und Bob's 27:** Die KI zielt jeweils auf das vorgegebene Double bzw. Bull. Treffer oder Fehlwurf ergibt sich aus demselben Streuungsmodell. Die Stärkestufe wirkt dadurch automatisch auf die Doppelquote.

---

## 6. Spielmodus Double-Round

Trainingsspiel auf Doppel, Halbierungsfolge.

### Ablauf
10 Runden, Startzahlen 20, 18, 16, …, 2. Jede Runde hat **drei Ziele**: Zahl n, dann n/2, dann n/4 – ist ein Wert nicht ganzzahlig, wird er durch **Bull** ersetzt und die Runde endet dort.

| Runde | Ziel 1 | Ziel 2 | Ziel 3 |
|---|---|---|---|
| 1 | D20 | D10 | D5 |
| 2 | D18 | D9 | Bull |
| 3 | D16 | D8 | D4 |
| 4 | D14 | D7 | Bull |
| 5 | D12 | D6 | D3 |
| 6 | D10 | D5 | Bull |
| 7 | D8 | D4 | D2 |
| 8 | D6 | D3 | Bull |
| 9 | D4 | D2 | D1 |
| 10 | D2 | D1 | Bull |

- **Pro Ziel genau ein Pfeil** → 3 Pfeile pro Runde, 30 Pfeile insgesamt.
- Alle Ziele sind **Doubles**; „Bull“ bedeutet Bull (50, Double-Bull). Ob Single-Bull (25) als Treffer zählt: Einstellung, Standard **nein**.
- Die Ziel-Tabelle wird im Code **algorithmisch** erzeugt (n, n/2, n/4 bzw. Bull) und per Test gegen die obige Tabelle geprüft.

### Wertung
- **1 Punkt pro Treffer**, Maximum 30 Punkte.
- Pro Ziel (Feld) **genau ein Pfeil**, kein Nachwerfen.

### Eingabe
Da jeder Pfeil genau ein bekanntes Ziel hat, reicht pro Pfeil **Treffer / Daneben** (zwei große Buttons). Das aktuelle Ziel wird groß angezeigt, Fortschritt (Runde x/10, Pfeil y/3) sichtbar.

### Mehrspieler & Statistik
1–4 Spieler, reihum je eine Runde (3 Pfeile). Statistik: Gesamtpunkte, Trefferquote gesamt und **pro Double** (D1–D20, Bull), Bestwert. Trefferquoten pro Double werden mit Bob's 27 zusammengeführt (gemeinsame „Doppel-Matrix“ in der Statistik).

---

## 7. Spielmodus Bob's 27

### Regeln
- Startstand **27 Punkte**.
- Ziele nacheinander D1, D2, …, D20, optional zum Schluss Bull (Einstellung, Standard: an).
- Pro Ziel **3 Pfeile**.
- Jeder Treffer: **+ Wert des Doubles** (D1 = +2, D20 = +40, Bull = +50).
- **Kein einziger Treffer** mit den 3 Pfeilen: **− Wert des Doubles** (z. B. −2 bei D1).
- Fällt der Stand auf **0 oder darunter**, ist das Spiel sofort vorbei (Einstellung „Weiterspielen trotz Minus“ für Training, Standard aus).
- Maximalwert: 1437 mit Bull, 1287 ohne Bull (per Test prüfen).

### Eingabe
Pro Ziel Auswahl **0 / 1 / 2 / 3 Treffer** (vier große Buttons) als Schnelleingabe, alternativ pfeilweise Treffer/Daneben.

### Mehrspieler & Statistik
1–4 Spieler, reihum pro Ziel. Ausgeschiedene Spieler werden übersprungen. Statistik: Endstand, erreichtes Double, Bestwert, Verlauf, Trefferquote pro Double (siehe Doppel-Matrix).

---

## 8. Screens

1. **Home:** Spielmodus wählen, „Spiel fortsetzen“ (falls offen), Zugang zu Spieler, Statistik, Einstellungen
2. **Spieler:** anlegen, umbenennen, Farbe, löschen (mit Bestätigung; Spiele bleiben anonymisiert erhalten)
3. **Spiel-Setup:** modusabhängige Optionen, Spielerauswahl und Reihenfolge (Drag oder Pfeile), Anwurf
4. **Spiel:** Scoreboard oben, Eingabe unten, Undo immer sichtbar
5. **Ergebnis:** Gewinner, Kennzahlen, „Revanche“ (gleiche Einstellungen), „Zum Menü“
6. **Statistik:** pro Spieler und Modus, Verlaufsdiagramm (einfaches SVG, keine Chart-Bibliothek nötig), Doppel-Matrix (Heatmap D1–D20 + Bull)
7. **Einstellungen:** Eingabeart, Sounds/Vibration, KI-Animation, Hell/Dunkel (Standard: System), Sprache Deutsch (Texte zentral in einer Datei, damit Englisch später leicht ergänzbar ist), Backup Export/Import, Alle Daten löschen

Gestaltung: klar, hoher Kontrast, gut lesbar aus 2–3 m Entfernung (Restwert sehr groß), Dark Mode als gute Standardoption am Board.

---

## 9. Vorgehen / Meilensteine

Jeden Meilenstein mit lauffähigem Stand und grünen Tests abschließen, danach kurz zusammenfassen, was fertig ist.

1. **Gerüst:** Vite + TS, PWA-Manifest, Service Worker, Routing zwischen Screens, Dark Mode
2. **Core-Logik + Tests:** `board.ts`, `x01.ts` (inkl. Bust/Double-In/Out), `checkout.ts`, `doubleRound.ts`, `bobs27.ts`
3. **Storage:** IndexedDB, Spieler-CRUD, Spiel-Persistenz, Fortsetzen, Backup
4. **X01-UI** mit Keypad-Eingabe, Undo, Ergebnis-Screen
5. **Double-Round- und Bob's-27-UI**
6. **Dartboard-Tap-Eingabe**
7. **KI-Gegner** inkl. Kalibrierungs-Test
8. **Statistik-Screens**
9. **Feinschliff:** Wake Lock, Vibration, Accessibility (Labels, Fokus), Test auf iOS-Safari und Android-Chrome (Installation auf Homescreen, Offline-Start)

Hinweis: Das Deployment (Abschnitt 10) bereits nach Meilenstein 1 einrichten, damit jeder weitere Stand sofort auf dem Handy testbar ist.

---

## 10. Deployment (GitHub Pages)

Die App ist öffentlich erreichbar und wird über **GitHub Pages** gehostet (kostenlos, HTTPS inklusive). Das übernimmt Claude Code selbst; der Auftraggeber muss nur einmalig angemeldet sein.

### Voraussetzungen (einmalig, macht der Auftraggeber)
- GitHub-Konto vorhanden
- `git` und GitHub CLI (`gh`) installiert, `gh auth login` ausgeführt

Prüfe das zu Beginn mit `gh auth status`. Fehlt etwas, erkläre kurz, was zu tun ist, und warte.

### Einrichtung (macht Claude Code)
1. Git-Repository anlegen, sinnvolle `.gitignore` (u. a. `node_modules`, `dist`).
2. Öffentliches Repo erstellen: `gh repo create willis-dart-app --public --source . --push`.
3. In `vite.config.ts` `base: '/willis-dart-app/'` setzen. Manifest-`start_url` und `scope` sowie der Service-Worker-Scope müssen dazu passen.
4. GitHub Action `.github/workflows/deploy.yml`: bei Push auf `main` → `npm ci`, `npm test`, `npm run build`, Deploy von `dist/` über `actions/upload-pages-artifact` und `actions/deploy-pages`. Schlagen die Tests fehl, wird nicht deployt.
5. Pages auf „GitHub Actions“ als Quelle stellen (`gh api -X POST repos/{owner}/willis-dart-app/pages -f build_type=workflow`).
6. Nach erfolgreichem Lauf die URL ausgeben (`https://<benutzer>.github.io/willis-dart-app/`) und prüfen, dass sie lädt.

### Updates
- Jeder Push auf `main` aktualisiert die App automatisch.
- Der Service Worker nutzt `registerType: 'prompt'`: Liegt eine neue Version vor, zeigt die App den Hinweis „Neue Version verfügbar – aktualisieren?“. **Nie mitten in einem laufenden Spiel automatisch neu laden.**
- Versionsnummer (aus `package.json`) in den Einstellungen anzeigen.

### Installation auf dem Handy (in die README aufnehmen)
- **iPhone:** URL in Safari öffnen → Teilen → „Zum Home-Bildschirm“
- **Android:** URL in Chrome öffnen → Menü → „App installieren“

## 11. Akzeptanzkriterien

- App lässt sich auf iPhone (Safari → „Zum Home-Bildschirm“) und Android (Chrome → „Installieren“) installieren und startet **im Flugmodus**. Zusätzlich mit gedrosseltem Netz testen (DevTools „Slow 3G“ bzw. hohe Latenz): Die App startet ohne Verzögerung.
- Alle Spielregeln aus Abschnitt 4, 6, 7 sind durch Unit-Tests abgedeckt, insbesondere: Bust-Fälle, Double-In, Checkout-Erkennung, Double-Round-Zieltabelle, Bob's-27-Maximalwerte und Ausscheiden bei ≤ 0.
- Laufendes Spiel übersteht App-Schließen/Neustart.
- Undo funktioniert in allen Modi über Aufnahme-/Rundengrenzen hinweg.
- Backup-Export und -Import stellen alle Spieler und Spiele identisch wieder her.
- Keine Netzwerkanfragen zur Laufzeit (im DevTools-Network-Tab prüfen).
- App ist unter der GitHub-Pages-URL erreichbar, ein Push auf `main` aktualisiert sie, und die installierte App zeigt den Update-Hinweis.
- Homescreen-Icon und Name „Willi's Darts“ erscheinen korrekt auf iOS und Android.
