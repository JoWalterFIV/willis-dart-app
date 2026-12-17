# Willi's Dart-App

Dart-Scoring als installierbare Progressive Web App – läuft komplett offline, ohne Backend, alle Daten lokal auf dem Gerät.

**Spielmodi:** X01 (301/501/701/901/frei, Double-In, Single/Double/Master-Out, Legs/Sets, 1–4 Spieler), Double-Round (Halbierungs-Doppel-Training), Bob's 27. In allen Modi optional ein KI-Gegner (Stärke 1–5).

## Installation auf dem Handy

- **iPhone:** URL in Safari öffnen → Teilen → „Zum Home-Bildschirm"
- **Android:** URL in Chrome öffnen → Menü → „App installieren"

Nach dem ersten Öffnen ist die App vollständig offline nutzbar (Einstellungen zeigt „Offline bereit ✓").

> Safari kann Daten nicht installierter Web-Apps nach längerer Nichtnutzung löschen. Deshalb: App installieren und regelmäßig unter *Einstellungen → Backup* exportieren.

## Updates

Jeder Push auf `main` baut, testet und veröffentlicht die App über GitHub Pages. Die installierte App zeigt dann „Neue Version verfügbar – aktualisieren?" (nie automatisch mitten im Spiel).

## Entwicklung

```bash
npm install
npm run dev       # Entwicklungsserver
npm test          # Vitest (gesamte Spiellogik, Storage, KI-Kalibrierung)
npm run build     # Icons erzeugen, Typecheck, Produktions-Build nach dist/
npm run preview   # Build lokal ansehen (inkl. Service Worker)
```

### Struktur

```
src/core/      reine Spiellogik (kein DOM): board, dart, x01, checkout, doubleRound, bobs27, ai, stats, engine
src/storage/   IndexedDB-Wrapper (idb) und JSON-Backup
src/ui/        Screens, Komponenten (Keypad, Dartscheibe, Diagramme), Router, Styles
src/i18n/      alle Texte zentral (de.ts)
scripts/       Icon-Generierung aus public/willis-dart-icon.svg
tests/         Vitest
```

Spiele werden ereignisbasiert (pfeilgenau) gespeichert; der Spielstand wird jeweils aus den Ereignissen neu berechnet. Dadurch ist Undo beliebig tief und über Aufnahme-/Leg-/Rundengrenzen hinweg möglich, und ein laufendes Spiel übersteht jeden Neustart.

### KI-Kalibrierung

Die KI zielt auf echte Board-Koordinaten (mm) und streut normalverteilt. σ je Stufe (siehe `src/core/ai.ts`) ist per Simulation (501 Double-Out) auf 3-Dart-Averages von ca. 30/45/60/75/90 eingestellt; `tests/ai.test.ts` prüft das.
