# Willi's Dart-App – Erweiterungen (Runde 1)

Diese Anweisung baut auf dem bestehenden Projekt auf (Grundlage: `DART-APP-SPEC.md`). Lies zuerst den aktuellen Code, bevor du etwas änderst. Bestehende Daten (Spieler, Spiele, Statistiken in IndexedDB) müssen erhalten bleiben. Wird das Datenmodell geändert, schreibe eine **DB-Migration** mit Test.

Reihenfolge der Umsetzung: **1. Haptik → 2. KI-Stärke → 3. Cricket.** Jeden Punkt mit grünen Tests, Commit und Deploy abschließen und danach kurz berichten.

---

## 1. Haptisches Feedback bei der Eingabe

### Ziel
Jeder angenommene Wurf ist **sofort fühlbar**, ohne aufs Display zu schauen.

### Plattformlage (wichtig)
- **Android (Chrome):** `navigator.vibrate()` funktioniert.
- **iOS (Safari / Homescreen-App):** `navigator.vibrate()` wird **nicht unterstützt**. Die bisherige Umsetzung in `src/ui/feedback.ts` nutzt nur `navigator.vibrate` und ist auf dem iPhone daher wirkungslos. `feedback.ts` in das neue Modul überführen statt doppelt zu pflegen. Workaround ab iOS 18: Wird ein `<input type="checkbox" switch>` über ein zugehöriges `<label>` umgeschaltet, löst Safari einen System-Haptik-Tick aus. Diesen Weg nutzen:
  - Ein unsichtbares `<label>` mit verstecktem `<input type="checkbox" switch>` einmalig in den DOM legen.
  - Bei Feedback innerhalb des Tap-Handlers (also synchron zur Nutzergeste) `label.click()` aufrufen.
  - Nur auf iOS verwenden (Feature-Erkennung: `'vibrate' in navigator` ist false und die Plattform ist iOS).
  - Falls das auf dem Testgerät nicht funktioniert: im Bericht klar sagen, nicht stillschweigend weglassen.

### Befund im aktuellen Code
- Rückmeldung vom Android-Gerät: Die Zahleneingabe vibriert, **andere Buttons nicht**.
- Ursache: Vibriert wird nur in `game.ts → apply()` über `feedbackDart()`, und das auch erst **nach** `await saveGame()`. Modifier (Single/Double/Triple), Undo, Umschalter (Schnell/Pro Pfeil), Toolbar, Dialoge und alle Menü-Buttons lösen gar keine Haptik aus.
- Die Dauer von 12 ms ist auf vielen Android-Geräten kaum spürbar.

### Umsetzung
- **Zentral statt pro Aufruf:** Ein einziger delegierter `pointerdown`-Listener auf `document` löst für **jedes** `button`-Element und `[role=button]` sofort einen Haptik-Tick aus, bevor irgendetwas verarbeitet oder gespeichert wird. Ausnahmen sind deaktivierte Buttons und Elemente mit `data-haptic="off"`. Über `data-haptic="strong"` usw. kann die Art gesteuert werden.
- Die bisherigen `feedbackDart()`-Aufrufe in `apply()` und `undoAction()` entfernen, damit es nicht doppelt brummt. **Ereignis-Haptik** (Bust, Checkout, Feld geschlossen, Sieg) bleibt nach der Verarbeitung, weil das Ergebnis erst dann feststeht. Sie folgt als zweiter, deutlich anderer Impuls.
- Dartboard-Tap (`dartboard.ts`) und Cricket-Tafel ebenfalls an das zentrale Modul anbinden.
- Gekapseltes Modul `src/ui/haptics.ts` mit einer Funktion `haptic(kind)` und den Arten:
  | Art | Anlass | Android-Muster |
  |---|---|---|
  | `tap` | jeder Button, Wurf angenommen | 25 ms |
  | `light` | Menü-/Navigations-Buttons | 15 ms |
  | `strong` | Treffer auf Double/Triple, Bull, 180, Cricket-Feld geschlossen | 45 ms |
  | `error` | Bust, ungültige Eingabe | `[50, 60, 50]` |
  | `undo` | Undo | `[15, 40, 15]` |
  | `win` | Leg/Spiel gewonnen | `[60, 80, 60, 80, 120]` |
  
  Auf iOS gibt es nur einen einheitlichen Tick. `error` und `win` dort als zwei bzw. drei Ticks mit ca. 100 ms Abstand (Folge-Ticks ggf. nicht zuverlässig, dann nur einer).
- Haptik **im `pointerdown`** auslösen, nicht erst nach Verarbeitung oder bei `click`, damit die Rückmeldung ohne Verzögerung kommt.
- **Ergänzend visuelles Feedback**, unabhängig von der Haptik: Taste kurz (ca. 120 ms) invertiert aufleuchten lassen, der neue Pfeil erscheint mit kurzer Animation in der Aufnahmezeile.
- **Optional akustisch:** kurzer Klick-Ton über Web Audio (lokal erzeugt, keine Datei nötig), in den Einstellungen abschaltbar, Standard **aus**.
- Einstellungen: „Vibration“ an/aus (Standard an), „Klick-Ton“ an/aus.
- Gilt für **alle Eingabearten** (Keypad, Dartboard-Tap, Treffer/Daneben-Buttons, 0–3-Treffer-Buttons, Aufnahme-Eingabe beim Bestätigen).

### Akzeptanz
- Android: **Jeder** Button vibriert spürbar (Zahlen, Single/Double/Triple, Treffer/Daneben, 0–3, Undo, Umschalter, Menüs, Dialoge). Bust fühlt sich anders an als ein normaler Wurf.
- In den Einstellungen gibt es zusätzlich die Stärke „Vibration: schwach / normal / stark“ (Faktor 0,6 / 1 / 1,6 auf die Dauer).
- iPhone (iOS 18+): Jeder Tap erzeugt einen Haptik-Tick, oder der Bericht nennt klar, warum nicht.
- Kein Feedback geht verloren, auch bei schnellem Tippen von 3 Pfeilen hintereinander.

---

## 2. KI-Gegner schwächer und feiner einstellbar

### Problem
Rückmeldung aus der Praxis: Schon **Stufe 1 ist zu stark**, der Spieler will sie regelmäßig schlagen können.

### Schritt 1: Befund (bereits geprüft)
Eine Nachsimulation des aktuellen `src/core/ai.ts` (501, Double-Out) ergab:

| σ (mm) | Ø 3 Darts | Pfeile/Leg | Trefferquote D16 |
|---|---|---|---|
| 28 (aktuelle Stufe 1) | 29,5 | 50 | 7,4 % |
| 40 | 21,2 | 71 | 4,3 % |
| 55 | 15,0 | 100 | 2,6 % |
| 70 | 10,7 | 133 | 1,1 % |

Die Kalibrierung ist also **korrekt**, es gibt keinen Bug. Das Problem ist die Skala: Ø 30 mit ca. 50 Pfeilen pro Leg ist schon ein solider Kneipenspieler. Die Skala muss **nach unten erweitert** werden. Die Werte oben sind Startpunkte für die neue Kalibrierung.

Schreibe trotzdem `npm run ai:report`, das pro Stufe 2.000 Legs simuliert und Average, Doppelquote und Pfeile pro Leg ausgibt.

### Schritt 2: Neue Stufen
**10 Stufen** statt 5. Die Stufen werden nicht über σ benannt, sondern über **Zielwerte**. σ (getrennt für x und y, vertikal etwas größer, wie bei echten Spielern) wird per Simulation so kalibriert, dass die Werte grob stimmen (±10 %):

| Stufe | Bezeichnung | Ø 3 Darts | Doppelquote | Pfeile pro 501-Leg ca. |
|---|---|---|---|---|
| 1 | Anfänger | 15 | 3 % | 100 |
| 2 | Gelegenheit | 20 | 4 % | 75 |
| 3 | Kneipe | 26 | 6 % | 58 |
| 4 | Hobby | 33 | 9 % | 46 |
| 5 | Vereinsneuling | 40 | 13 % | 38 |
| 6 | Vereinsspieler | 50 | 18 % | 30 |
| 7 | Liga | 60 | 23 % | 25 |
| 8 | Stark | 70 | 28 % | 21 |
| 9 | Sehr stark | 85 | 35 % | 18 |
| 10 | Profi | 100 | 42 % | 15 |

Die Doppelquote und die Pfeile pro Leg sind Richtwerte. Sie ergeben sich aus dem Streuungsmodell, maßgeblich ist der Average.

- Zusätzlich ein **Zufallsfaktor pro Aufnahme** (kleine Formschwankung), damit die KI nicht unnatürlich konstant wirkt.
- Schwache Stufen (1–3) werfen beim Scoring öfter auf ein falsches Ziel (z. B. „zielt“ auf 20, aber mit großem σ), und im Finish wählen sie nicht immer den optimalen Weg.
- Die Kalibrierung landet als Konstanten-Tabelle im Code, ein Unit-Test prüft per Simulation (mit festem Seed, kleinerer Stichprobe), dass jede Stufe im Toleranzband liegt und die Stufen streng aufsteigend sind.

### Schritt 3: Bedienung
- Im Spiel-Setup die Stufe mit Bezeichnung und erwartetem Average anzeigen, z. B. „Stufe 3 – Kneipe (Ø ~26)“.
- **Option „Mitwachsend“** (Standard aus): Nach jedem gewonnenen Leg gegen die KI steigt die Stufe um 1, nach jedem verlorenen sinkt sie um 1 (Grenzen 1–10). Die aktuelle Stufe pro menschlichem Spieler speichern.
- Optional **„Wie ich“**: Wenn für den Spieler mindestens 10 X01-Legs gespeichert sind, wird die Stufe vorgeschlagen, deren Average knapp unter dem eigenen liegt.

### Migration
Bestehende Spieler-/Spieleinstellungen mit alter Stufe 1–5 (Ø 30/45/60/75/90) auf die neue Skala abbilden: 1→4, 2→6, 3→7, 4→8, 5→9.

### Akzeptanz
- `npm run ai:report` zeigt für jede Stufe Werte innerhalb ±10 % der Tabelle.
- Stufe 1 braucht im Mittel rund 100 Pfeile für ein 501-Leg mit Double-Out.

---

## 3. Neuer Spielmodus: Cricket

### Grundregeln (Standard)
- Felder: **15, 16, 17, 18, 19, 20 und Bull**.
- Jedes Feld muss mit **3 Marks** „geschlossen“ werden. Single = 1 Mark, Double = 2, Triple = 3. Single-Bull (25) = 1 Mark, Bull (50) = 2 Marks.
- Treffer auf andere Zahlen (1–14) zählen nicht.
- Marks über 3 hinaus auf einem **eigenen geschlossenen** Feld bringen **Punkte** (Feldwert × überzählige Marks, Bull = 25 pro Mark), aber nur, solange **mindestens ein Gegner** das Feld noch nicht geschlossen hat.
- Ein Feld, das **alle** Spieler geschlossen haben, ist „tot“ und wird ausgegraut. Weitere Treffer darauf zählen nichts.
- Pro Aufnahme 3 Pfeile, 1–4 Spieler, KI zuschaltbar.
- **Gewonnen** hat, wer als Erster **alle Felder geschlossen** hat **und** mindestens so viele Punkte hat wie jeder Gegner (bei Gleichstand gewinnt der, der zuerst schließt). Hat jemand alles geschlossen, aber weniger Punkte, wird weitergespielt, bis er punktemäßig vorne liegt oder ein Gegner ebenfalls gewinnt.
- Beispiel zur Punkteberechnung (als Test): Spieler A hat die 20 mit 2 Marks offen und wirft T20 → 1 Mark schließt, 2 Marks überzählig → +40 Punkte, sofern B die 20 noch nicht geschlossen hat.

### Varianten (im Setup wählbar)
- **Standard** (wie oben)
- **Cut-Throat:** Überzählige Punkte werden **allen Gegnern** angerechnet, die das Feld noch offen haben. Es gewinnt, wer alles geschlossen hat und die **wenigsten** Punkte hat.
- **Ohne Punkte:** Nur Schließen zählt, wer zuerst alles zu hat, gewinnt.
- Legs: „First to N“ wie bei X01, Anwurf wechselt.

### Eingabe
- Keypad reduziert auf **15–20, Bull, 25, Miss** plus Single/Double/Triple-Modifier. Andere Zahlen gibt es nicht als Taste, ein Fehlwurf ist „Miss“. Optional die Taste „Andere Zahl“, die wie Miss zählt, aber in der Statistik als Wurf vermerkt wird.
- Dartboard-Tap funktioniert auch, Treffer auf 1–14 zählen dann als 0.
- Haptik wie in Punkt 1, `strong`, wenn ein Feld geschlossen wird.

### Anzeige
- Klassische **Cricket-Tafel**: Felder in der Mitte (20 oben bis Bull unten), links und rechts die Spieler. Marks als Symbole: `/` = 1, `X` = 2, `Ⓧ` (Kreis mit X) = 3/geschlossen.
- Bei 3–4 Spielern: Spalten nebeneinander, aktiver Spieler hervorgehoben.
- Punktestand pro Spieler groß, tote Felder ausgegraut.
- Live: Marks pro Runde (MPR) des aktiven Spielers.

### KI im Cricket
- Gleiches Streuungsmodell und gleiche Stufen wie in Punkt 2.
- Strategie (einfach, aber plausibel):
  1. Liegt die KI punktemäßig hinten und hat ein Feld zu, das ein Gegner offen hat → dort Punkte holen.
  2. Sonst das **höchste noch offene** eigene Feld angreifen (Ziel Triple, bei Bull das Bull).
  3. Felder bevorzugen, die der Gegner schon geschlossen hat (Verteidigung), damit er dort nicht punkten kann.
- Schwache Stufen folgen der Strategie nicht immer (z. B. 30 % zufällige Feldwahl bei Stufe 1–3).
- Kalibrierungsziel im `ai:report` ergänzen: MPR je Stufe, grob von 0,4 (Stufe 1) bis 3,5 (Stufe 10).

### Statistik
- **MPR** (Marks pro Runde) gesamt und pro Spiel
- Siege/Niederlagen pro Variante
- Trefferquote pro Feld (15–20, Bull), Anteil Triples
- Höchste Runde (Marks), Anzahl 9-Mark-Runden („White Horse“ = 3 verschiedene Triples in einer Runde)

### Datenmodell
- `mode` um `'cricket'` erweitern, Einstellungen: `{ variant: 'standard' | 'cutthroat' | 'noscore', legs: number }`.
- Pfeilgenaue Speicherung wie bei den anderen Modi, Undo und „Spiel fortsetzen“ müssen funktionieren.
- Home-Screen: Cricket als vierter Spielmodus.

### Tests (Pflicht)
- Marks und Schließen inkl. Bull (25 = 1, 50 = 2)
- Punkte nur, solange ein Gegner offen hat
- Tote Felder zählen nichts
- Sieg mit Punktbedingung, Weiterspielen bei geschlossen, aber zurückliegend
- Cut-Throat: Punkte gehen an die Gegner, wenigste Punkte gewinnen
- Undo über Aufnahmegrenzen, auch wenn dadurch ein Feld wieder „lebendig“ wird

---

## Abschluss
- README und Versionsnummer aktualisieren (Minor-Version erhöhen).
- In der App unter Einstellungen → „Neuigkeiten“ kurz auflisten, was neu ist.
- Deploy über die bestehende GitHub Action, danach die URL nennen.
