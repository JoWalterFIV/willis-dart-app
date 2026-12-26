import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearAll } from '../src/storage/db';
import { exportBackup, importBackup } from '../src/storage/backup';
import { createProfile, deleteProfile, FUN_PROFILE, listProfiles, profileIdOf, renameProfile } from '../src/storage/profiles';

describe('Ergebnis-Profile', () => {
  beforeEach(clearAll);

  it('„Just for fun" gibt es immer; Spiele ohne Profil gehören dorthin', async () => {
    const all = await listProfiles();
    expect(all).toEqual([FUN_PROFILE]);
    expect(profileIdOf({}, all)).toBe(FUN_PROFILE.id);
  });

  it('anlegen, umbenennen, löschen – Spiele fallen auf „Just for fun" zurück', async () => {
    const p = (await createProfile(' Training '))!;
    expect(p.name).toBe('Training');
    expect(profileIdOf({ profileId: p.id }, await listProfiles())).toBe(p.id);
    expect(await renameProfile(p.id, 'Ernst')).toBe(true);
    expect((await listProfiles()).map((q) => q.name)).toEqual(['Just for fun', 'Ernst']);
    await deleteProfile(p.id);
    expect(profileIdOf({ profileId: p.id }, await listProfiles())).toBe(FUN_PROFILE.id);
  });

  it('keine doppelten oder leeren Namen', async () => {
    const p = (await createProfile('Kneipe'))!;
    expect(await createProfile('kneipe')).toBeNull();
    expect(await createProfile('just for FUN')).toBeNull();
    expect(await createProfile('  ')).toBeNull();
    expect(await renameProfile(p.id, 'Just for fun')).toBe(false);
    expect(await renameProfile(p.id, 'KNEIPE')).toBe(true);
  });

  it('sind im Backup enthalten', async () => {
    await createProfile('Kneipe');
    const json = JSON.stringify(await exportBackup());
    await clearAll();
    await importBackup(json);
    expect((await listProfiles()).map((q) => q.name)).toEqual(['Just for fun', 'Kneipe']);
  });
});
