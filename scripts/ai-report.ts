// KI-Report: simuliert je Stufe 2.000 Legs 501 Double-Out und vergleicht mit den Zielwerten.
// Aufruf: npm run ai:report [legs]
import { AI_PROFILES, simulateLevel, seededRng } from '../src/core/ai';
import { simulateCricketMPR } from '../src/core/cricketAI';
import { AI_LEVELS } from '../src/core/dart';

const LEGS = Number(process.argv[2] ?? 2000);
const dev = (v: number, t: number) => {
  const d = ((v - t) / t) * 100;
  const s = `${d >= 0 ? '+' : ''}${d.toFixed(0)} %`;
  return Math.abs(d) <= 10 ? s : `${s} !`;
};

console.log(`KI-Report: ${LEGS} Legs 501 Double-Out je Stufe (Average maßgeblich, ±10 %)\n`);
console.log('Stufe  Bezeichnung       σ mm |  Ø 3 Darts (Ziel)       | Doppelquote (Ziel)    | Pfeile/Leg (Ziel)   | Cricket-MPR (Ziel)');
let ok = true;
for (const level of AI_LEVELS) {
  const p = AI_PROFILES[level];
  const r = simulateLevel(level, LEGS, seededRng(9000 + level));
  const mpr = simulateCricketMPR(level, Math.max(100, Math.round(LEGS / 5)), seededRng(5000 + level));
  if (Math.abs(r.average - p.targetAverage) / p.targetAverage > 0.1) ok = false;
  console.log(
    `${String(level).padStart(5)}  ${p.name.padEnd(16)} ${p.sigma.toFixed(1).padStart(5)} | ` +
    `${r.average.toFixed(1).padStart(6)} (${String(p.targetAverage).padStart(3)}) ${dev(r.average, p.targetAverage).padEnd(8)} | ` +
    `${(r.doubleRate * 100).toFixed(1).padStart(5)} % (${(p.targetDoubleRate * 100).toFixed(0).padStart(2)} %) ${dev(r.doubleRate, p.targetDoubleRate).padEnd(6)} | ` +
    `${r.dartsPerLeg.toFixed(0).padStart(5)} (${String(p.targetDartsPerLeg).padStart(3)}) ${dev(r.dartsPerLeg, p.targetDartsPerLeg).padEnd(7)} | ` +
    `${mpr.toFixed(2).padStart(5)} (${p.targetMPR.toFixed(1)}) ${dev(mpr, p.targetMPR)}`,
  );
}
console.log(ok ? '\nAlle Averages im Toleranzband (±10 %).' : '\nACHTUNG: Mindestens ein Average außerhalb ±10 %.');
process.exitCode = ok ? 0 : 1;
