// KI im Cricket: gleiches Streuungsmodell und gleiche Stufen wie im X01, einfache plausible Strategie
import { type AILevel, type Dart, T, DB } from './dart';
import { AI_PROFILES, cricketSigma, drawForm, throwShot, type Rng, type Shot } from './ai';
import { resolveThrow, type DartPose } from './dartPhysics';
import { applyCricket, BULL_FIELD, CRICKET_FIELDS, initCricket, isDead, type CricketState, type CricketSettings } from './cricket';

function targetDart(field: number): Dart {
  return field === BULL_FIELD ? DB : T(field);
}

/** Wahl des Zielfelds (ohne Zufall): Punkte holen wenn hinten, sonst verteidigen bzw. höchstes offenes Feld. */
export function chooseCricketField(s: CricketState): number {
  const me = s.players[s.current];
  const opps = s.players.filter((_, i) => i !== s.current);
  const variant = s.settings.variant;
  const live = CRICKET_FIELDS.filter((f) => !isDead(s, f));
  const myOpen = live.filter((f) => me.marks[f] < 3);
  // Felder, die ich zu habe und mindestens ein Gegner offen
  const scoring = live.filter((f) => me.marks[f] >= 3 && opps.some((q) => q.marks[f] < 3));

  if (variant !== 'noscore' && opps.length > 0) {
    const behind = variant === 'cutthroat'
      ? opps.some((q) => me.points > q.points) // Cut-Throat: viele Punkte = schlecht
      : opps.some((q) => q.points > me.points);
    // 1. Hinten und ein Feld zu, das ein Gegner offen hat → dort punkten
    if ((behind || myOpen.length === 0) && scoring.length > 0) return scoring[0];
    // 3. Verteidigung: Felder bevorzugen, die ein Gegner schon geschlossen hat
    const defend = myOpen.filter((f) => opps.some((q) => q.marks[f] >= 3));
    if (defend.length > 0) return defend[0];
  }
  // 2. Höchstes offenes eigenes Feld (CRICKET_FIELDS ist absteigend sortiert, Bull zuletzt)
  if (myOpen.length > 0) return myOpen[0];
  return scoring[0] ?? 20;
}

/** Zielwahl je Stufe: schwache Stufen folgen der Strategie nicht immer. */
export function chooseCricketTarget(s: CricketState, level: AILevel, rng: Rng): Dart {
  const prof = AI_PROFILES[level];
  if (prof.randomField > 0 && rng() < prof.randomField) {
    const f = CRICKET_FIELDS[Math.floor(rng() * CRICKET_FIELDS.length)];
    return targetDart(f);
  }
  return targetDart(chooseCricketField(s));
}

export function aiCricketShot(s: CricketState, level: AILevel, rng: Rng = Math.random, form = 1, sigmaOverride?: number): Shot {
  return throwShot(chooseCricketTarget(s, level, rng), (sigmaOverride ?? cricketSigma(level)) * form, rng);
}

export function aiCricketDart(s: CricketState, level: AILevel, rng: Rng = Math.random, form = 1, sigmaOverride?: number): Dart {
  return aiCricketShot(s, level, rng, form, sigmaOverride).dart;
}

/** Simuliert Cricket-Legs (Standard, KI gegen KI gleicher Stufe) und liefert die MPR. */
export function simulateCricketMPR(level: AILevel, legs: number, rng: Rng, sigmaOverride?: number, settings: Partial<CricketSettings> = {}): number {
  let marks = 0, darts = 0;
  for (let l = 0; l < legs; l++) {
    const s = initCricket({ variant: 'standard', legs: 1, startingPlayer: l % 2, ...settings }, ['a', 'b']);
    let guard = 0;
    let visits = -1;
    let form = 1;
    let stuck: DartPose[] = [];
    while (!s.finished && guard++ < 3000) {
      if (s.turns.length !== visits) {
        visits = s.turns.length;
        form = drawForm(rng);
        stuck = [];
      }
      const r = resolveThrow(aiCricketShot(s, level, rng, form, sigmaOverride), AI_PROFILES[level].tilt, stuck, rng);
      if (r.pose) stuck.push(r.pose);
      applyCricket(s, { type: 'dart', dart: r.dart });
    }
    for (const t of s.turns) {
      marks += t.meta.marks;
      darts += t.meta.dartsThrown;
    }
  }
  return darts ? (marks / darts) * 3 : 0;
}
