import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  createPlayer, listPlayers, saveGame, getOpenGame, deletePlayer, getGame, clearAll, getAIPlayer, listGames,
  saveSettings, getSettings, DEFAULT_SETTINGS,
} from '../src/storage/db';
import { exportBackup, importBackup } from '../src/storage/backup';
import type { GameRecord } from '../src/core/dart';

function game(id: string, playerIds: string[], finished = false): GameRecord {
  return {
    id, mode: 'x01', settings: { startScore: 501 }, playerIds,
    events: [{ type: 'dart', dart: { ring: 'T', number: 20 } }],
    turns: [{ playerId: playerIds[0], darts: [{ ring: 'T', number: 20 }] }],
    startedAt: Date.now() + Number(id.replace(/\D/g, '') || 0), finishedAt: finished ? Date.now() : undefined, result: {},
  };
}

describe('Storage', () => {
  beforeEach(async () => {
    await clearAll();
  });

  it('Spieler-CRUD; KI-Spieler getrennt', async () => {
    const a = await createPlayer('Willi', '#f00');
    await createPlayer('Anna', '#0f0');
    await getAIPlayer(3);
    expect((await listPlayers()).map((p) => p.name)).toEqual(['Willi', 'Anna']);
    expect((await listPlayers(true)).length).toBe(3);
    await deletePlayer(a.id);
    expect((await listPlayers()).length).toBe(1);
  });

  it('Spiele bleiben nach Löschen des Spielers erhalten', async () => {
    const a = await createPlayer('Willi', '#f00');
    await saveGame(game('g1', [a.id], true));
    await deletePlayer(a.id);
    expect(await getGame('g1')).toBeDefined();
  });

  it('Offenes Spiel finden (Fortsetzen)', async () => {
    await saveGame(game('g1', ['x'], true));
    await saveGame(game('g2', ['x'], false));
    expect((await getOpenGame())!.id).toBe('g2');
  });

  it('Backup Export/Import stellt alles identisch wieder her', async () => {
    const a = await createPlayer('Willi', '#f00');
    await getAIPlayer(5);
    await saveGame(game('g1', [a.id], true));
    await saveGame(game('g2', [a.id, 'ai-5'], false));
    await saveSettings({ ...DEFAULT_SETTINGS, aiAnim: 'fast', theme: 'light' });
    const before = await exportBackup('test');
    const json = JSON.stringify(before);

    await clearAll();
    expect((await listGames()).length).toBe(0);

    const res = await importBackup(json);
    expect(res).toEqual({ players: 2, games: 2 });
    const after = await exportBackup('test');
    const norm = (b: typeof before) => ({
      players: [...b.players].sort((x, y) => x.id.localeCompare(y.id)),
      games: [...b.games].sort((x, y) => x.id.localeCompare(y.id)),
      kv: [...b.kv].sort((x, y) => x[0].localeCompare(y[0])),
    });
    expect(norm(after)).toEqual(norm(before));
    expect((await getSettings()).aiAnim).toBe('fast');
  });

  it('lehnt fremde Dateien ab', async () => {
    await expect(importBackup('{"foo":1}')).rejects.toThrow();
    await expect(importBackup('kein json')).rejects.toThrow();
  });
});

describe('Einstellungen aus älteren Versionen', () => {
  it('KI-Animation an/aus → Sofort/Realistisch; Scheiben-Eingabe und Lupe entfallen', async () => {
    const { normalizeSettings } = await import('../src/storage/db');
    const old = normalizeSettings({ inputMode: 'board', magnifier: true, aiAnimation: false, vibration: true } as never);
    expect(old.aiAnim).toBe('off');
    expect('inputMode' in old).toBe(false);
    expect('magnifier' in old).toBe(false);
    expect(normalizeSettings({ aiAnimation: true } as never).aiAnim).toBe('realistic');
    expect(normalizeSettings(undefined).plopSound).toBe(true);
  });
});

describe('Offene Spiele', () => {
  it('es bleibt höchstens ein offenes Spiel (das neueste bzw. das gewünschte), beendete bleiben erhalten', async () => {
    const { pruneOpenGames, listGames, getOpenGame, saveGame: save, clearAll: clear } = await import('../src/storage/db');
    await clear();
    const mk = (id: string, startedAt: number, finished = false) => ({
      id, mode: 'x01' as const, settings: {}, playerIds: ['p'], events: [], turns: [], startedAt, result: {},
      ...(finished ? { finishedAt: startedAt + 1 } : {}),
    });
    await save(mk('alt1', 1));
    await save(mk('alt2', 2));
    await save(mk('fertig', 3, true));
    await save(mk('neu', 4));
    expect(await pruneOpenGames()).toBe(2);
    expect((await listGames()).map((g) => g.id).sort()).toEqual(['fertig', 'neu']);
    expect((await getOpenGame())!.id).toBe('neu');
    await save(mk('noch1', 5));
    expect(await pruneOpenGames('neu')).toBe(1);
    expect((await getOpenGame())!.id).toBe('neu');
  });
});
