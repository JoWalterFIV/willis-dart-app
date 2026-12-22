// Daten-Migrationen (rein, ohne IndexedDB – auch für den Import alter Backups)
import type { Player } from '../core/dart';
import { LEGACY_LEVEL_MAP } from '../core/ai';

/** Schema 1 → 2: KI-Stufen 1–5 (alte Skala) auf die neue 10er-Skala abbilden. */
export function migratePlayerV1(p: Player): Player {
  if (!p.isAI || p.aiLevel === undefined) return p;
  const lvl = LEGACY_LEVEL_MAP[p.aiLevel];
  if (!lvl) return p;
  return { ...p, aiLevel: lvl, name: `KI Stufe ${lvl}` };
}

/** Schema 1 → 2 für kv-Einträge: gespeicherte Setup-Auswahl (setup:<mode>.aiLevel). */
export function migrateKVV1(key: string, value: unknown): unknown {
  if (!key.startsWith('setup:') || !value || typeof value !== 'object') return value;
  const v = value as { aiLevel?: number };
  if (typeof v.aiLevel !== 'number') return value;
  return { ...v, aiLevel: LEGACY_LEVEL_MAP[v.aiLevel] ?? v.aiLevel };
}
