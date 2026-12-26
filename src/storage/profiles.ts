// Ergebnis-Profile: In welchen Topf zählt ein Spiel („Just for fun“, „Training“, „Kneipe“ …)?
import type { GameRecord } from '../core/dart';
import { getKV, setKV, uid } from './db';

export interface ResultProfile {
  id: string;
  name: string;
}

/** Immer vorhanden, nicht löschbar. Hierher gehören auch alle Spiele ohne (oder mit gelöschtem) Profil. */
export const FUN_PROFILE: ResultProfile = { id: 'fun', name: 'Just for fun' };
const KEY = 'profiles';

/** Alle Profile, „Just for fun“ zuerst. */
export async function listProfiles(): Promise<ResultProfile[]> {
  return [FUN_PROFILE, ...((await getKV<ResultProfile[]>(KEY)) ?? [])];
}

const save = (all: ResultProfile[]) => setKV(KEY, all.filter((p) => p.id !== FUN_PROFILE.id));

const taken = (all: ResultProfile[], name: string, exceptId?: string) =>
  all.some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase());

/** Legt ein Profil an; null, wenn der Name leer oder schon vergeben ist. */
export async function createProfile(name: string): Promise<ResultProfile | null> {
  const n = name.trim();
  const all = await listProfiles();
  if (!n || taken(all, n)) return null;
  const p = { id: uid(), name: n };
  await save([...all, p]);
  return p;
}

/** Benennt um; false, wenn der Name leer oder schon vergeben ist. */
export async function renameProfile(id: string, name: string): Promise<boolean> {
  const n = name.trim();
  const all = await listProfiles();
  if (!n || taken(all, n, id)) return false;
  await save(all.map((p) => (p.id === id ? { ...p, name: n } : p)));
  return true;
}

/** Löscht ein Profil. Seine Spiele bleiben und zählen ab dann zu „Just for fun“ (siehe profileIdOf). */
export async function deleteProfile(id: string): Promise<void> {
  await save((await listProfiles()).filter((p) => p.id !== id));
}

/** Profil eines Spiels; ohne oder mit gelöschtem Profil „Just for fun“. */
export function profileIdOf(g: Pick<GameRecord, 'profileId'>, profiles: ResultProfile[]): string {
  return profiles.some((p) => p.id === g.profileId) ? g.profileId! : FUN_PROFILE.id;
}
