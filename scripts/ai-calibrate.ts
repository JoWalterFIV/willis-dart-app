// Kalibriert σ je KI-Stufe per Bisektion auf den Ziel-Average (501 Double-Out).
// Aufruf: npm run ai:calibrate  → gibt die σ-Werte für AI_PROFILES in src/core/ai.ts aus.
import { AI_PROFILES, simulateLevel, seededRng } from '../src/core/ai';
import { simulateCricketMPR } from '../src/core/cricketAI';
import { AI_LEVELS } from '../src/core/dart';

const LEGS = Number(process.argv[2] ?? 3000);

for (const level of AI_LEVELS) {
  const target = AI_PROFILES[level].targetAverage;
  let lo = 2, hi = 90;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const avg = simulateLevel(level, LEGS, seededRng(4242 + level), mid).average;
    if (avg > target) lo = mid; // zu stark → mehr Streuung
    else hi = mid;
  }
  const sigma = Math.round(((lo + hi) / 2) * 10) / 10;
  const r = simulateLevel(level, LEGS, seededRng(77 + level), sigma);
  // Cricket: σ auf die Ziel-MPR
  const mprTarget = AI_PROFILES[level].targetMPR;
  let clo = 2, chi = 150;
  const cLegs = Math.max(60, Math.round(LEGS / 10));
  for (let i = 0; i < 16; i++) {
    const mid = (clo + chi) / 2;
    const mpr = simulateCricketMPR(level, cLegs, seededRng(3131 + level), mid);
    if (mpr > mprTarget) clo = mid;
    else chi = mid;
  }
  const cs = Math.round(((clo + chi) / 2) * 10) / 10;
  const mpr = simulateCricketMPR(level, cLegs, seededRng(99 + level), cs);
  console.log(`Stufe ${String(level).padStart(2)}: sigma ${sigma.toFixed(1).padStart(5)}  → Ø ${r.average.toFixed(1)} (Ziel ${target})   cricketSigma ${cs.toFixed(1).padStart(5)} → MPR ${mpr.toFixed(2)} (Ziel ${mprTarget})`);
}
