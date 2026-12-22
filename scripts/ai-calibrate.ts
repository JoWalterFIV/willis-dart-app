// Kalibriert σ je KI-Stufe per Bisektion auf den Ziel-Average (501 Double-Out).
// Aufruf: npm run ai:calibrate  → gibt die σ-Werte für AI_PROFILES in src/core/ai.ts aus.
import { AI_PROFILES, simulateLevel, seededRng } from '../src/core/ai';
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
  console.log(`Stufe ${String(level).padStart(2)}: sigma ${sigma.toFixed(1).padStart(5)}  → Ø ${r.average.toFixed(1)} (Ziel ${target})`);
}
