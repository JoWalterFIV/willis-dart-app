// „Neuigkeiten" in den Einstellungen (neueste zuerst)
export interface NewsEntry {
  version: string;
  date: string;
  items: string[];
}

export const NEWS: NewsEntry[] = [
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
