// Statistik aus gespeicherten Spielen (pfeilgenau)
import { BULL_TARGET, type DoubleTarget, type GameRecord } from './dart';
import { countedDarts, type X01TurnMeta } from './x01';
import type { CricketTurnMeta } from './cricket';

export interface X01Stats {
  games: number;
  wins: number;
  legsWon: number;
  /** Gespielte Legs (mit mindestens einer Aufnahme). */
  legsPlayed: number;
  average: number;
  first9: number;
  checkoutHits: number;
  checkoutAttempts: number;
  checkoutQuote: number; // 0–1
  highestCheckout: number;
  count100: number; // 100–139
  count140: number; // 140–179
  count180: number;
  bestLeg: number | null; // Pfeile
  series: { t: number; avg: number }[];
}

function x01Meta(m: unknown): X01TurnMeta {
  return m as X01TurnMeta;
}

export function x01Stats(games: GameRecord[], playerId: string): X01Stats {
  const st: X01Stats = {
    games: 0, wins: 0, legsWon: 0, legsPlayed: 0, average: 0, first9: 0, checkoutHits: 0, checkoutAttempts: 0, checkoutQuote: 0,
    highestCheckout: 0, count100: 0, count140: 0, count180: 0, bestLeg: null, series: [],
  };
  let pts = 0, darts = 0, f9pts = 0, f9darts = 0;
  for (const g of games) {
    if (g.mode !== 'x01' || !g.finishedAt || !g.playerIds.includes(playerId)) continue;
    st.games++;
    if (g.winnerId === playerId) st.wins++;
    let gp = 0, gd = 0;
    const outMode = (g.settings as { outMode?: string }).outMode;
    const legVisits = new Map<number, number>();
    const legDarts = new Map<number, number>();
    for (const t of g.turns) {
      if (t.playerId !== playerId) continue;
      const m = x01Meta(t.meta);
      const thrown = countedDarts(m);
      gp += m.scored;
      gd += thrown;
      const v = legVisits.get(m.leg) ?? 0;
      if (v < 3) {
        f9pts += m.scored;
        f9darts += thrown;
      }
      legVisits.set(m.leg, v + 1);
      legDarts.set(m.leg, (legDarts.get(m.leg) ?? 0) + thrown);
      st.checkoutAttempts += m.doubleAttempts ?? 0;
      if (!m.bust) {
        if (m.scored === 180) st.count180++;
        else if (m.scored >= 140) st.count140++;
        else if (m.scored >= 100) st.count100++;
      }
      if (m.checkout) {
        if (outMode !== 'single') st.checkoutHits++;
        st.legsWon++;
        st.highestCheckout = Math.max(st.highestCheckout, m.scored);
        const ld = legDarts.get(m.leg)!;
        if (st.bestLeg === null || ld < st.bestLeg) st.bestLeg = ld;
      }
    }
    st.legsPlayed += legVisits.size;
    pts += gp;
    darts += gd;
    if (gd) st.series.push({ t: g.finishedAt, avg: (gp / gd) * 3 });
  }
  st.average = darts ? (pts / darts) * 3 : 0;
  st.first9 = f9darts ? (f9pts / f9darts) * 3 : 0;
  st.checkoutQuote = st.checkoutAttempts ? st.checkoutHits / st.checkoutAttempts : 0;
  return st;
}

export interface DoubleCell { attempts: number; hits: number; }
export type DoubleMatrix = Map<DoubleTarget, DoubleCell>;

export const MATRIX_TARGETS: DoubleTarget[] = [...Array.from({ length: 20 }, (_, i) => i + 1), BULL_TARGET];

/** Gemeinsame Doppel-Matrix aus Double-Round und Bob's 27. */
export function doubleMatrix(games: GameRecord[], playerId: string): DoubleMatrix {
  const m: DoubleMatrix = new Map(MATRIX_TARGETS.map((t) => [t, { attempts: 0, hits: 0 }]));
  for (const g of games) {
    if (!g.playerIds.includes(playerId)) continue;
    for (const t of g.turns) {
      if (t.playerId !== playerId || !t.meta) continue;
      const meta = t.meta as Record<string, unknown>;
      if (g.mode === 'doubleRound') {
        const targets = meta.targets as number[];
        const hits = meta.hits as boolean[];
        hits.forEach((h, i) => {
          const c = m.get(targets[i])!;
          c.attempts++;
          if (h) c.hits++;
        });
      } else if (g.mode === 'bobs27') {
        const target = meta.target as number;
        const c = m.get(target)!;
        if (meta.partial) {
          const list = meta.hitsList as boolean[];
          c.attempts += list.length;
          c.hits += list.filter(Boolean).length;
        } else {
          c.attempts += 3;
          c.hits += meta.hits as number;
        }
      }
    }
  }
  return m;
}

export interface DoubleRoundStats {
  games: number;
  best: number;
  avgScore: number;
  hitRate: number;
  series: { t: number; score: number }[];
}

export function doubleRoundStats(games: GameRecord[], playerId: string): DoubleRoundStats {
  const st: DoubleRoundStats = { games: 0, best: 0, avgScore: 0, hitRate: 0, series: [] };
  let total = 0, darts = 0;
  for (const g of games) {
    if (g.mode !== 'doubleRound' || !g.finishedAt || !g.playerIds.includes(playerId)) continue;
    let score = 0;
    for (const t of g.turns) {
      if (t.playerId !== playerId) continue;
      const hits = (t.meta as { hits: boolean[] }).hits;
      score += hits.filter(Boolean).length;
      darts += hits.length;
    }
    st.games++;
    total += score;
    st.best = Math.max(st.best, score);
    st.series.push({ t: g.finishedAt, score });
  }
  st.avgScore = st.games ? total / st.games : 0;
  st.hitRate = darts ? total / darts : 0;
  return st;
}

export interface BobsStats {
  games: number;
  best: number | null;
  avgScore: number;
  bestReached: number; // Anzahl erreichter Ziele (max)
  hits: number;
  darts: number;
  hitRate: number; // 0–1
  series: { t: number; score: number; reached: number }[];
  lastHistory: number[];
}

export function bobsStats(games: GameRecord[], playerId: string): BobsStats {
  const st: BobsStats = { games: 0, best: null, avgScore: 0, bestReached: 0, hits: 0, darts: 0, hitRate: 0, series: [], lastHistory: [] };
  let total = 0;
  for (const g of games) {
    if (g.mode !== 'bobs27' || !g.finishedAt || !g.playerIds.includes(playerId)) continue;
    const history: number[] = [];
    let score = 27;
    let reached = 0;
    for (const t of g.turns) {
      if (t.playerId !== playerId) continue;
      const m = t.meta as { score: number; hits: number };
      score = m.score;
      st.hits += m.hits;
      st.darts += 3;
      history.push(score);
      reached++;
    }
    st.games++;
    total += score;
    st.best = st.best === null ? score : Math.max(st.best, score);
    st.bestReached = Math.max(st.bestReached, reached);
    st.series.push({ t: g.finishedAt, score, reached });
    st.lastHistory = history;
  }
  st.hitRate = st.darts ? st.hits / st.darts : 0;
  st.avgScore = st.games ? total / st.games : 0;
  return st;
}

// ---------- Cricket ----------
export interface CricketStats {
  games: number;
  /** Marks pro Runde gesamt. */
  mpr: number;
  /** Siege/Niederlagen je Variante. */
  byVariant: Record<'standard' | 'cutthroat' | 'noscore', { wins: number; losses: number }>;
  /** Treffer je Feld (15–20, 25) und Anteil an allen Pfeilen. */
  fieldHits: { field: number; hits: number; rate: number }[];
  darts: number;
  tripleRate: number;
  highestRound: number;
  nineMarks: number;
  whiteHorses: number;
  series: { t: number; mpr: number }[];
}

export function cricketStats(games: GameRecord[], playerId: string): CricketStats {
  const st: CricketStats = {
    games: 0, mpr: 0,
    byVariant: { standard: { wins: 0, losses: 0 }, cutthroat: { wins: 0, losses: 0 }, noscore: { wins: 0, losses: 0 } },
    fieldHits: [], darts: 0, tripleRate: 0, highestRound: 0, nineMarks: 0, whiteHorses: 0, series: [],
  };
  const hits = new Map<number, number>([20, 19, 18, 17, 16, 15, 25].map((f) => [f, 0]));
  let marks = 0, triples = 0;
  for (const g of games) {
    if (g.mode !== 'cricket' || !g.finishedAt || !g.playerIds.includes(playerId)) continue;
    st.games++;
    const variant = ((g.settings as { variant?: keyof CricketStats['byVariant'] }).variant ?? 'standard');
    if (g.winnerId === playerId) st.byVariant[variant].wins++;
    else st.byVariant[variant].losses++;
    let gm = 0, gd = 0;
    for (const t of g.turns) {
      if (t.playerId !== playerId) continue;
      const m = t.meta as unknown as CricketTurnMeta;
      gm += m.marks;
      gd += m.dartsThrown;
      triples += m.triples;
      for (const [f, n] of Object.entries(m.fieldHits)) hits.set(Number(f), (hits.get(Number(f)) ?? 0) + n);
      st.highestRound = Math.max(st.highestRound, m.marks);
      if (m.marks >= 9) st.nineMarks++;
      if (m.tripleFields.filter((f) => f !== 25).length >= 3) st.whiteHorses++;
    }
    marks += gm;
    st.darts += gd;
    if (gd) st.series.push({ t: g.finishedAt, mpr: (gm / gd) * 3 });
  }
  st.mpr = st.darts ? (marks / st.darts) * 3 : 0;
  st.tripleRate = st.darts ? triples / st.darts : 0;
  st.fieldHits = [...hits].map(([field, n]) => ({ field, hits: n, rate: st.darts ? n / st.darts : 0 }));
  return st;
}
