// JSON-Export/-Import aller Daten
import { dumpAll, restoreAll, type DumpData } from './db';
import { migrateKVV1, migratePlayerV1 } from './migrate';

export const BACKUP_FORMAT = 'willis-dart-app-backup';
/** 1 = Erstversion (KI-Stufen 1–5), 2 = KI-Stufen 1–10. */
export const BACKUP_VERSION = 2;

export interface BackupFile extends DumpData {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: number;
  appVersion?: string;
}

export async function exportBackup(appVersion?: string): Promise<BackupFile> {
  const data = await dumpAll();
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: Date.now(), appVersion, ...data };
}

export function parseBackup(json: string): BackupFile {
  let obj: unknown;
  try {
    obj = JSON.parse(json);
  } catch {
    throw new Error('Datei ist kein gültiges JSON.');
  }
  const b = obj as Partial<BackupFile>;
  if (!b || b.format !== BACKUP_FORMAT) throw new Error('Keine Backup-Datei dieser App.');
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) throw new Error('Backup-Version wird nicht unterstützt.');
  if (!Array.isArray(b.players) || !Array.isArray(b.games) || !Array.isArray(b.kv)) throw new Error('Backup ist unvollständig.');
  return b as BackupFile;
}

/** Ersetzt alle lokalen Daten durch das Backup. */
export async function importBackup(json: string): Promise<{ players: number; games: number }> {
  const b = parseBackup(json);
  if (b.version < 2) {
    b.players = b.players.map(migratePlayerV1);
    b.kv = b.kv.map(([k, v]) => [k, migrateKVV1(k, v)]);
  }
  await restoreAll({ players: b.players, games: b.games, kv: b.kv });
  return { players: b.players.length, games: b.games.length };
}
