# Willi's Dart-App

Dart-Scoring als installierbare Progressive Web App – läuft komplett offline, ohne Backend, alle Daten lokal auf dem Gerät.

**Spielmodi:** X01 (301/501/701/901/frei, Double-In, Single/Double/Master-Out, Legs/Sets, 1–4 Spieler), Cricket (Standard, Cut-Throat, Ohne Punkte; Legs, 1–4 Spieler), Double-Round (Halbierungs-Doppel-Training), Bob's 27. In allen Modi optional ein KI-Gegner (10 Stufen von „Anfänger“ Ø ~15 bis „Profi“ Ø ~100, optional „Mitwachsend“).

**Ergebnis-Profile:** Jedes Spiel zählt zu einem Profil („Just for fun“ oder eigene, z. B. „Training“); die Statistik ist danach filterbar (`src/storage/profiles.ts`).

**Feedback:** Wurftasten geben sofort beim Berühren Haptik, alle anderen Knöpfe beim Antippen (nicht beim Scrollen) (Android: Vibration, iPhone ab iOS 18: System-Tick). Jeder Wurf fühlt sich einheitlich an, Bedienknöpfe etwas leichter, Bust kräftiger, Sieg mit eigenem Muster. Stärke, Klick-Ton und Signaltöne sind in den Einstellungen wählbar.

**KI-Würfe:** Die KI wirft sichtbar auf eine animierte Scheibe (ca. 3 s pro Pfeil, Landepunkt aus dem Streuungsmodell, „Plopp“ per Web Audio). Die Pfeile sind echte 3D-Körper (`src/core/dartPhysics.ts`): Flugbogen im Raum, gedämpfte Gier-/Nickschwingung mit Überschwingen, Drall, perspektivische Projektion aus Werfersicht. KI-Pfeile können steckende Pfeile treffen (`collide`/`resolveThrow`): meist Ablenker, selten Bouncer (0 Punkte, mit Klack und Aufprall am Boden), ganz selten Robin Hood – in jedem Animationsmodus und in der Kalibrierung berücksichtigt. Einstellbar: Sofort / Schnell / Realistisch; Antippen spult vor.

## Installation auf dem Handy

- **iPhone:** URL in Safari öffnen → Teilen → „Zum Home-Bildschirm"
- **Android:** URL in Chrome öffnen → Menü → „App installieren"

Eine Hilfe mit allen Modi, Eingaben und Statistik-Begriffen gibt es in der App (❓). Nach dem ersten Öffnen ist die App vollständig offline nutzbar (Einstellungen zeigt „Offline bereit ✓").

> Safari kann Daten nicht installierter Web-Apps nach längerer Nichtnutzung löschen. Deshalb: App installieren und regelmäßig unter *Einstellungen → Backup* exportieren.

## Updates

Jeder Push auf `main` baut, testet und veröffentlicht die App über GitHub Pages. Die installierte App zeigt dann „Neue Version verfügbar – aktualisieren?" (nie automatisch mitten im Spiel).

## Entwicklung

```bash
npm install
npm run dev       # Entwicklungsserver
npm test          # Vitest (gesamte Spiellogik, Storage, Migration, KI-Kalibrierung)
npm run ai:report # KI-Report: 2.000 simulierte Legs je Stufe (Average, Doppelquote, Pfeile/Leg)
npm run ai:calibrate # σ je Stufe neu kalibrieren (Ausgabe für AI_PROFILES)
npm run build     # Icons erzeugen, Typecheck, Produktions-Build nach dist/
npm run preview   # Build lokal ansehen (inkl. Service Worker)
```

### Struktur

```
src/core/      reine Spiellogik (kein DOM): board, dart, x01, cricket, checkout, doubleRound, bobs27, ai, cricketAI, adaptive, stats, engine
src/storage/   IndexedDB-Wrapper (idb) und JSON-Backup
src/ui/        Screens, Komponenten (Keypad, animierte KI-Scheibe, Diagramme), Router, Styles, haptics.ts (zentrale Haptik + Töne)
src/i18n/      alle Texte zentral (de.ts)
scripts/       Icon-Generierung, KI-Report/-Kalibrierung (laufen direkt mit Node via ts-hooks.mjs)
tests/         Vitest
```

Spiele werden ereignisbasiert (pfeilgenau) gespeichert; der Spielstand wird jeweils aus den Ereignissen neu berechnet. Dadurch ist Undo beliebig tief und über Aufnahme-/Leg-/Rundengrenzen hinweg möglich, und ein laufendes Spiel übersteht jeden Neustart.

### KI-Kalibrierung

Die KI zielt auf echte Board-Koordinaten (mm) und streut normalverteilt, vertikal 20 % stärker als horizontal; aufs Doppel ist σ um 25 % größer (`DOUBLE_SPREAD`, nicht im Cricket); pro Aufnahme schwankt die Form leicht (σ × e^N(0; 0,12)). Stufe 1–3 spielen mit Kneipen-Logik (auf die 20, ab ca. 60 Rest einfache Singles auf einen geraden Rest, kein Bull-Finish), ab Stufe 4 mit Profi-Checkout-Wegen und Stellwürfen; Stufe 4–6 scoren dabei über 100 Rest immer auf die T20 (`scoreAbove`). Im Cricket nutzt die KI dasselbe Modell mit eigenem, auf die Ziel-MPR (0,4 bis 3,5) kalibriertem σ (`cricketSigma`). σ je Stufe steht in `AI_PROFILES` (`src/core/ai.ts`) und ist per Simulation (501 Double-Out) auf die Ziel-Averages kalibriert; `tests/ai.test.ts` prüft jede Stufe (±10 %, fester Seed) und die strenge Reihenfolge.

### Datenbank-Schema

IndexedDB-Version 2 (seit App 0.2.0): Die KI-Stufen der alten Skala 1–5 werden beim ersten Start auf die neue Skala abgebildet (1→4, 2→6, 3→7, 4→8, 5→9). Dasselbe passiert beim Import alter Backups. Test: `tests/migration.test.ts`.
