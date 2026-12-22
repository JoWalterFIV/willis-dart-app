import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { openDB } from 'idb';
import { DB_NAME, getAIPlayer, getGame, getKV, listPlayers, _resetConnection, clearAll } from '../src/storage/db';
import { importBackup } from '../src/storage/backup';
import type { GameRecord, Player } from '../src/core/dart';

const human: Player = { id: 'p1', name: 'Willi', color: '#f00', isAI: false, createdAt: 1 };
const oldAI = (lvl: number): Player => ({ id: `ai-${lvl}`, name: `KI Stufe ${lvl}`, color: '#a371f7', isAI: true, aiLevel: lvl as Player['aiLevel'], createdAt: 10 + lvl });
const oldGame: GameRecord = {
  id: 'g1', mode: 'x01', settings: { startScore: 501 }, playerIds: ['p1', 'ai-1'],
  events: [{ type: 'dart', dart: { ring: 'T', number: 20 } }], turns: [], startedAt: 5, finishedAt: 6, winnerId: 'p1', result: {},
};

describe('DB-Migration Schema 1 → 2 (KI-Stufen)', () => {
  it('bildet alte KI-Stufen ab und erhält Spieler, Spiele und Einstellungen', async () => {
    // Datenbank im alten Schema (Version 1) anlegen, wie sie die App 0.1.0 erzeugt hat
    const v1 = await openDB(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('players', { keyPath: 'id' });
        const g = d.createObjectStore('games', { keyPath: 'id' });
        g.createIndex('startedAt', 'startedAt');
        d.createObjectStore('kv');
      },
    });
    await v1.put('players', human);
    for (const l of [1, 2, 3, 4, 5]) await v1.put('players', oldAI(l));
    await v1.put('games', oldGame);
    await v1.put('kv', { settings: {}, selected: ['p1'], aiOn: true, aiLevel: 2 }, 'setup:x01');
    await v1.put('kv', { inputMode: 'board', sound: false, vibration: true }, 'settings');
    v1.close();

    // App öffnet die DB in Version 2 → Migration läuft
    await _resetConnection();
    const all = await listPlayers(true);
    const level = (id: string) => all.find((p) => p.id === id)!.aiLevel;
    expect([1, 2, 3, 4, 5].map((l) => level(`ai-${l}`))).toEqual([4, 6, 7, 8, 9]);
    expect(all.find((p) => p.id === 'ai-1')!.name).toBe('KI Stufe 4');
    expect(all.find((p) => p.id === 'p1')).toEqual(human);
    expect(await getGame('g1')).toEqual(oldGame);
    expect((await getKV<{ aiLevel: number }>('setup:x01'))!.aiLevel).toBe(6);
    expect((await getKV<{ inputMode: string }>('settings'))!.inputMode).toBe('board');

    // Migrierte KI-Spieler werden für ihre neue Stufe wiederverwendet, neue Stufen bekommen neue IDs
    expect((await getAIPlayer(4)).id).toBe('ai-1');
    expect((await getAIPlayer(9)).id).toBe('ai-5');
    expect((await getAIPlayer(1)).id).toBe('ai-L1');
  });

  it('Import eines alten Backups (Version 1) wird ebenfalls migriert', async () => {
    await clearAll();
    const backup = {
      format: 'willis-dart-app-backup', version: 1, exportedAt: 0, appVersion: '0.1.0',
      players: [human, oldAI(3)], games: [oldGame], kv: [['setup:bobs27', { aiOn: true, aiLevel: 5 }]],
    };
    await importBackup(JSON.stringify(backup));
    const ai = (await listPlayers(true)).find((p) => p.id === 'ai-3')!;
    expect(ai.aiLevel).toBe(7);
    expect((await getKV<{ aiLevel: number }>('setup:bobs27'))!.aiLevel).toBe(9);
  });
});
