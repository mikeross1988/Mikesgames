// Pacing report: perfect bot (taps), seeds 1-2. Prints first client, $1M and $1B earned, last client, crew sizes.
import * as G from '../src/logic/game.ts';
import { second } from '../tests/pacing.ts';
import { mulberry } from '../tests/helpers.ts';
for (const seed of [1, 2]) {
  const rnd = mulberry(seed); const s = G.newGame(1_700_000_000_000, seed);
  let t = 0, c1 = -1, m = -1, b = -1, last = -1, sen1 = -1, gap = 0, gap1 = 0, lastAct = 0;
  while (t < 6 * 3600) {
    const a = second(s, rnd, true); t++;
    if (a > 0) { gap = Math.max(gap, t - lastAct); if (t <= 3600) gap1 = Math.max(gap1, t - lastAct); lastAct = t; }
    if (sen1 < 0 && G.JOBS.some((j) => (s.jobs[j.id].sen || 0) > 0)) sen1 = t;
    if (c1 < 0 && G.unlockedClients(s).length > 1) c1 = t;
    if (m < 0 && s.totalEarned >= 1e6) m = t;
    if (b < 0 && s.totalEarned >= 1e9) b = t;
    if (G.unlockedClients(s).length >= G.CLIENTS.length) { last = t; break; }
  }
  const crews = G.JOBS.map((j) => `${j.id}:${s.jobs[j.id].techs}(${s.jobs[j.id].cred || 0}/${s.jobs[j.id].sen || 0})`).join(' ');
  console.log(`seed ${seed}: client2 ${(c1 / 60).toFixed(1)}m · $1M ${(m / 60).toFixed(1)}m · $1B ${(b / 60).toFixed(1)}m · all ${(last / 3600).toFixed(2)}h · 1st senior ${(sen1 / 60).toFixed(1)}m · gap 1st h ${gap1}s, max ${gap}s · ${crews}`);
}
