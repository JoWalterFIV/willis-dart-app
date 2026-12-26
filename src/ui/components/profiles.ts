// Auswahl und Anlage von Ergebnis-Profilen
import { h, promptDialog, toast } from '../dom';
import { t } from '../../i18n';
import { createProfile, type ResultProfile } from '../../storage/profiles';

export function profileOptions(profiles: ResultProfile[], current: string) {
  return profiles.map((p) => h('option', { value: p.id, selected: p.id === current }, p.name));
}

/** Dialog: neues Profil anlegen. */
export async function newProfileDialog(): Promise<ResultProfile | null> {
  const name = await promptDialog(t('profile.new'));
  if (!name) return null;
  const p = await createProfile(name);
  if (!p) toast(t('profile.nameTaken'));
  return p;
}
