import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { mulberry } from './helpers.ts';
const T0 = 1_700_000_000_000;
// v0.3: clients and job types unlock from REPUTATION, not cash. Cash buys hires and upgrades.
// Greedy "perfect" player: buys the best affordable payback item each second; optionally taps.
export function bestBuy(s: G.GameState): (() => void) | null {
  const rate = G.incomeRate(s);
  type Opt = { score: number; go: () => void };
  const opts: Opt[] = [];
  for (const j of G.JOBS) {
    if (!s.jobs[j.id].unlocked) continue;
    const c = G.hireCost(s, j.id);
    if (c <= s.cash && G.jobRatePerTech(s, j.id) > 0) opts.push({ score: G.jobRatePerTech(s, j.id) / c, go: () => G.hire(s, j.id) });
    // v0.5: a perfect player also trains techs up the ranks when that pays back better
    for (const r of [1, 2]) {
      const tc = G.trainCost(s, j.id, r), tg = G.rankRate(s, j.id, r) - G.rankRate(s, j.id, r - 1);
      if (tc <= s.cash && tg > 0) opts.push({ score: tg / tc, go: () => G.train(s, j.id, r) });
    }
  }
  for (const u of G.UPGRADES) {
    if (u.kind === 'tap') continue;
    const c = G.upgradeCost(s, u.id);
    if (!(c <= s.cash) || !G.upgradeAvailable(s, u.id) || rate <= 0) continue;
    const gain = u.kind === 'auto' ? 0.05 : u.perLevel - 1;
    opts.push({ score: (rate * gain) / c, go: () => G.buyUpgrade(s, u.id) });
  }
  if (!opts.length) return null;
  opts.sort((a, b) => b.score - a.score);
  return opts[0].go;
}

/** One live second for the bot: tap (70%), earn, buy up to 5 things, send everyone out. */
export function second(s: G.GameState, rnd: () => number, taps: boolean): number {
  if (taps && rnd() < 0.7) G.tap(s, G.bestTapJob(s));
  const before = G.unlockedClients(s).length;
  G.simulate(s, 1);
  let actions = G.unlockedClients(s).length - before;
  for (let k = 0; k < 5; k++) {
    const buy = bestBuy(s);
    if (!buy) break;
    buy(); actions++;
  }
  G.sendAll(s);
  return actions;
}

export function play(seed: number, taps: boolean, maxSeconds: number, stopAtClients = G.CLIENTS.length) {
  const rnd = mulberry(seed);
  const s = G.newGame(T0, seed);
  let last = 0, longestGap = 0, firstHourGap = 0, t = 0, reachedAt = -1, m1 = -1, b1 = -1;
  const unlockTimes: number[] = [];
  while (t < maxSeconds) {
    const n0 = G.unlockedClients(s).length;
    const acts = second(s, rnd, taps);
    t += 1;
    if (G.unlockedClients(s).length > n0) unlockTimes.push(t);
    if (acts > 0) { longestGap = Math.max(longestGap, t - last); if (t <= 3600) firstHourGap = Math.max(firstHourGap, t - last); last = t; }
    if (m1 < 0 && s.totalEarned >= 1e6) m1 = t;
    if (b1 < 0 && s.totalEarned >= 1e9) b1 = t;
    assert.ok(Number.isFinite(s.cash) && s.cash >= 0 && Number.isFinite(s.rep), 'numbers finite');
    if (G.unlockedClients(s).length >= stopAtClients) { reachedAt = t; break; }
  }
  return { s, t, reachedAt, longestGap, firstHourGap, unlockTimes, m1, b1 };
}

