// „Neuigkeiten" in den Einstellungen (neueste zuerst)
export interface NewsEntry {
  version: string;
  date: string;
  items: string[];
}

export const NEWS: NewsEntry[] = [
  {
    version: '1.2.0',
    date: '26.12.2026',
    items: [
      'Ergebnis-Profile: Beim Spielstart wählen, wohin das Ergebnis zählt („Just for fun" oder eigene wie „Training" und „Kneipe"). Die Statistik lässt sich danach filtern. Bisherige Spiele zählen zu „Just for fun".',
      'Siegerehrung: Checkout-Quote bei X01, Trefferquote jetzt auch bei Bob\'s 27.',
      'Kein Klicken und Brummen mehr beim Scrollen: Normale Knöpfe reagieren erst beim echten Antippen. Die Wurftasten zählen weiterhin sofort beim Berühren.',
      'KI: trifft beim Scoring besser und aufs Doppel schlechter, wie echte Spieler. Die Averages der Stufen bleiben gleich.',
      'Average: Überwerfen zählt jetzt immer als volle Aufnahme (3 Pfeile), auch rückwirkend. Averages können dadurch etwas sinken.',
    ],
  },
  {
    version: '1.1.4',
    date: '23.12.2026',
    items: [
      'X01: Die KI-Stufen 4 bis 6 scoren über 100 Rest einfach weiter auf die Triple-20, statt sich wie Profis früh etwas zu stellen. Stärken neu kalibriert, die Averages bleiben gleich.',
    ],
  },
  {
    version: '1.1.3',
    date: '23.12.2026',
    items: [
      'Kein verschluckter Tipp mehr, wenn der Finger etwas rutscht: X01-, Cricket- und Aufnahme-Tasten zählen schon beim Aufsetzen, alle anderen Knöpfe verzeihen leichtes Ziehen.',
      'Cricket: Die KI zielt auf keiner Stufe mehr auf Felder, die ihr nichts bringen. Manchmal wählt sie ein ungünstigeres, aber immer sinnvolles Feld – von Stufe zu Stufe seltener.',
      'X01: Ab Stufe 4 verrechnet sich die KI im Finish gelegentlich, Profis nur ganz selten. Stärken neu kalibriert.',
      'X01: Stufe 3 zielt bei kleinem Rest (unter 80, bei Single-Out unter 60) auf die dicke 20 statt auf die Triple-20.',
    ],
  },
  {
    version: '1.1.2',
    date: '23.12.2026',
    items: [
      'Während die KI wirft, steht oben jetzt auch der eigene Stand.',
      'Double-Round und Bob\'s 27: Würfe zählen schon beim Aufsetzen des Fingers. Bisher ging ein Tipp trotz Klick und Vibration verloren, wenn der Finger dabei etwas rutschte.',
      'X01: Nach der Eingabe per „Aufnahme" ist wieder jeder KI-Pfeil zu sehen (der erste fehlte).',
    ],
  },
  {
    version: '1.1.1',
    date: '22.12.2026',
    items: ['Natürlichere Beleuchtung: Lichtfleck oben links, Abdunklung nach unten rechts, LED-Ring ungleichmäßig hell.'],
  },
  {
    version: '1.1.0',
    date: '22.12.2026',
    items: ['Start-Animation: T20, T20 – und ein Bouncer 😅. Antippen überspringt sie, abschaltbar in den Einstellungen.'],
  },
  {
    version: '1.0.0',
    date: '22.12.2026',
    items: [
      'Version 1.0 🎯',
      'Neue Hilfe (❓ auf dem Startbildschirm und in den Einstellungen): Eingabe, alle Spielmodi, KI und Statistik-Begriffe kurz erklärt.',
    ],
  },
  {
    version: '0.10.2',
    date: '22.12.2026',
    items: ['Scheibe mit „WILLIMAU"-Schriftzug, Hinweis „Antippen zum Vorspulen" entfernt (Vorspulen per Tipp geht weiterhin).'],
  },
  {
    version: '0.10.1',
    date: '22.12.2026',
    items: [
      'Deutlich weniger Draht-Abpraller im Spielfeld: Die Spitze rutscht fast immer ins Feld.',
      'Trifft die Spitze eine Ziffer, prallt der Pfeil ab – wie in echt.',
      'Surround so groß wie ein echter (ca. 68 cm): weit danebengegangene Pfeile stecken im Schaumstoff. Am harten Rand prallt nur noch etwa jeder zweite ab.',
      'Pfeil-an-Pfeil-Bouncer halb so häufig. KI-Stärken neu kalibriert.',
    ],
  },
  {
    version: '0.10.0',
    date: '22.12.2026',
    items: [
      'Jede Zone klingt anders: Sisal „Plopp", Schaumstoff-Surround „Pff", harter Board-Rand „Brrck".',
      'Draht, Ziffern und Wand: lautes „Tock", der Pfeil prallt ab und fällt zu Boden (0 Punkte). Am Draht rutscht die Spitze meist ins Feld, Abpraller sind selten.',
      'KI-Stärken mit allen Abprallern neu kalibriert.',
    ],
  },
  {
    version: '0.9.4',
    date: '22.12.2026',
    items: ['Während die KI wirft, liegt die Scheibe maximal groß über dem Spiel (mit Name, Rest/Punkten und Pfeilen der Aufnahme) – auch bei Cricket und kleinen Displays immer komplett im Bild.'],
  },
  {
    version: '0.9.3',
    date: '22.12.2026',
    items: ['Letzte Aufnahme größer und mit „/" zwischen den Pfeilen (z. B. T20 / 19 / D16 = 117).'],
  },
  {
    version: '0.9.2',
    date: '22.12.2026',
    items: ['X01: Die letzte Aufnahme des Spielers, der gerade geworfen hat, wird fett angezeigt.'],
  },
  {
    version: '0.9.1',
    date: '22.12.2026',
    items: ['Menschlicherer Rhythmus: Ziel- und Wurfzeitpunkte der KI streuen, gelegentlich zögert sie kurz, aufs Doppel zielt sie länger.'],
  },
  {
    version: '0.9.0',
    date: '22.12.2026',
    items: [
      '„Schnell" zeigt jetzt auch die animierte Scheibe – mit kurzen Pausen (ca. 3 s pro Aufnahme).',
      'Neue Einstellung „Flugtempo": Zeitlupe (0,4 s) oder Echt (0,15 s, wie ein echter Pfeil).',
    ],
  },
  {
    version: '0.8.3',
    date: '22.12.2026',
    items: [
      'Es gibt nur noch ein offenes Spiel: Beim Start eines neuen Spiels wird gefragt, ob das offene verworfen oder fortgesetzt werden soll.',
      'Liegengebliebene ältere offene Spiele werden beim Start der App aufgeräumt.',
    ],
  },
  {
    version: '0.8.2',
    date: '22.12.2026',
    items: ['Schrappen kürzer und knackiger („tschck" statt „tsch").'],
  },
  {
    version: '0.8.1',
    date: '22.12.2026',
    items: [
      'Schrappen: Landen KI-Pfeile eng nebeneinander, streifen sich die Flights hörbar (bei guten Spielern häufig).',
      'Ablenker an den Flights klingen nach Kunststoff, Treffer auf Metall rauer und kratziger.',
    ],
  },
  {
    version: '0.8.0',
    date: '22.12.2026',
    items: [
      'Bouncer: Trifft ein KI-Pfeil einen steckenden Pfeil, kann er mit „Klack" abprallen, sich überschlagen und auf den Boden fallen (mit Aufprallgeräusch). Zählt 0 Punkte.',
      'Ablenker: Häufiger wird der Pfeil nur abgelenkt und steckt daneben, eventuell im Nachbarfeld.',
      'Ganz selten: Robin Hood (Pfeil im Schaft des anderen, 0 Punkte).',
      'Gilt in allen Animationsstufen; die KI-Stärken sind mit Kollisionen neu kalibriert.',
    ],
  },
  {
    version: '0.7.2',
    date: '22.12.2026',
    items: [
      'Nach der KI-Aufnahme bleibt das Bild ca. 2 Sekunden länger stehen, bevor die Pfeile gezogen werden.',
      'Dumpferes „Plopp".',
    ],
  },
  {
    version: '0.7.1',
    date: '22.12.2026',
    items: [
      'Schlankere Stahlspitzen (laufen spitz zu).',
      'Kein „Abknicken" mehr beim Einschlag: Die Lage des Pfeils läuft sanft in die Einschlagsrichtung aus.',
    ],
  },
  {
    version: '0.7.0',
    date: '22.12.2026',
    items: [
      'KI-Pfeile in echtem 3D: Spitze, Barrel, Schaft und vier Flights als Körper im Raum, perspektivisch aus Sicht des Werfers.',
      'Flug als Bogen im Raum mit Gieren, Nicken und Drall (die Flights drehen sich sichtbar). Die Lage im Board ergibt sich aus Flugbahn und Schwingung beim Einschlag.',
      'Schatten des Pfeils auf der Scheibe, Flights mit Licht und Schatten.',
    ],
  },
  {
    version: '0.6.4',
    date: '22.12.2026',
    items: ['Flug etwas länger (0,42 s) und dadurch flüssiger.'],
  },
  {
    version: '0.6.3',
    date: '22.12.2026',
    items: ['Kein Ruck mehr beim Einschlag: Der Pfeil eiert nach dem Abwurf und ist beim Auftreffen weitgehend beruhigt.'],
  },
  {
    version: '0.6.2',
    date: '22.12.2026',
    items: [
      'Realistische Fluglage: Der Wurf gibt dem Pfeil einen Drehimpuls, die Flights bremsen ihn, er schwingt über. Die Neigung im Board ergibt sich daraus und ist bei jedem Pfeil anders.',
      'Unsaubere Werfer (schwache Stufen) eiern stärker, Profis fliegen ruhiger.',
      'Perspektive: Pfeile stehen je nach Landepunkt unterschiedlich. Pfeile am oberen Rand überdecken keine Knöpfe mehr.',
    ],
  },
  {
    version: '0.6.1',
    date: '22.12.2026',
    items: [
      'KI-Pfeile fliegen schneller und in flacherem Bogen, die Neigung baut sich schon im Flug auf (kein „Absacken" mehr).',
      'Steckende Pfeile heben sich ab: kräftigeres Orange, dunkle Kontur und leichtes Leuchten.',
    ],
  },
  {
    version: '0.6.0',
    date: '22.12.2026',
    items: [
      'Neue Dartscheibe in Sisal-Optik mit Drahtspinne, Zahlenring, „MINERS DARTS"-Schriftzug und Surround mit LED-Ring.',
      'Größere Pfeile mit sichtbarer Stahlspitze, Barrel, Schaft und orangen Flights.',
      'KI-Pfeile fliegen im Bogen ins Ziel (mit kurz sichtbarer Flugspur) statt nur zu wachsen.',
    ],
  },
  {
    version: '0.5.0',
    date: '22.12.2026',
    items: [
      'Steckende Pfeile realistischer: schräg von oben gesehen, mit Schatten.',
      'Wurfbild je nach Spielstärke: Profis stecken gerade und eng, Anfänger kreuz und quer.',
      'Schwache KI (Stufe 1–3) spielt wie in der Kneipe: auf die 20, ab ca. 60 Rest einfache Singles auf einen geraden Rest, kein Bull-Finish. Keine zufälligen Ziele mehr.',
    ],
  },
  {
    version: '0.4.0',
    date: '22.12.2026',
    items: [
      'Haptik deutlich kräftiger. Jeder Wurf fühlt sich gleich an, Bedienknöpfe etwas leichter, Bust kräftiger, Sieg mit eigenem Muster.',
      'KI wirft sichtbar auf eine animierte Scheibe: zielen, Flug, Einschlag am echten Landepunkt, ca. 3 s pro Pfeil. Antippen spult vor.',
      '„Plopp"-Geräusch bei jedem KI-Pfeil (abschaltbar).',
      'Einstellung „KI-Würfe": Sofort / Schnell / Realistisch.',
      'Die Eingabeart „Scheibe" wurde entfernt, die Eingabe läuft über das Keypad.',
    ],
  },
  {
    version: '0.3.0',
    date: '22.12.2026',
    items: [
      'Neuer Spielmodus Cricket (15–20 + Bull) mit den Varianten Standard, Cut-Throat und Ohne Punkte, 1–4 Spieler, Legs „First to N".',
      'Klassische Cricket-Tafel mit / X Ⓧ, toten Feldern und Live-MPR. Eingabe per reduziertem Keypad oder Dartscheibe.',
      'KI spielt auch Cricket (gleiche 10 Stufen, eigene Strategie).',
      'Cricket-Statistik: MPR, Siege je Variante, Treffer pro Feld, Triple-Anteil, höchste Runde, 9-Mark-Runden, White Horse.',
    ],
  },
  {
    version: '0.2.0',
    date: '22.12.2026',
    items: [
      'Haptik: Jeder Knopf gibt beim Antippen sofort spürbares Feedback, Bust, Checkout und Sieg fühlen sich deutlich anders an.',
      'iPhone (ab iOS 18): Haptik-Tick über den System-Schalter.',
      'Neue Einstellungen: Vibrationsstärke (schwach/normal/stark), Klick-Ton, Haptik-Test.',
      'Tasten leuchten beim Antippen kurz auf, neue Pfeile erscheinen mit Animation.',
      'KI-Gegner: 10 Stufen von „Anfänger" (Ø ~15) bis „Profi" (Ø ~100), mit Formschwankung pro Aufnahme.',
      'KI „Mitwachsend": Stufe passt sich nach jedem Leg an. „Wie ich" schlägt eine passende Stufe vor.',
      'Bestehende KI-Gegner wurden auf die neue Skala übertragen (alte Stufe 1 = neue Stufe 4).',
    ],
  },
];
