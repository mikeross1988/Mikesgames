import test from 'node:test';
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
    if (c <= s.cash) opts.push({ score: G.jobRatePerTech(s, j.id) / c, go: () => G.hire(s, j.id) });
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
function second(s: G.GameState, rnd: () => number, taps: boolean): number {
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
  let last = 0, longestGap = 0, t = 0, reachedAt = -1;
  const unlockTimes: number[] = [];
  while (t < maxSeconds) {
    const n0 = G.unlockedClients(s).length;
    const acts = second(s, rnd, taps);
    t += 1;
    if (G.unlockedClients(s).length > n0) unlockTimes.push(t);
    if (acts > 0) { longestGap = Math.max(longestGap, t - last); last = t; }
    assert.ok(Number.isFinite(s.cash) && s.cash >= 0 && Number.isFinite(s.rep), 'numbers finite');
    if (G.unlockedClients(s).length >= stopAtClients) { reachedAt = t; break; }
  }
  return { s, t, reachedAt, longestGap, unlockTimes };
}

test('first purchase happens within 30 seconds of a new game with tapping', () => {
  const rnd = mulberry(9);
  const s = G.newGame(T0, 9);
  let bought = -1;
  for (let t = 1; t <= 30 && bought < 0; t++) {
    for (let k = 0; k < 3; k++) if (rnd() < 0.8) G.tap(s, 'extinguisher');
    G.advance(s, 1);
    if (G.hire(s, 'extinguisher')) { bought = t; G.sendAll(s); }
  }
  assert.ok(bought > 0, 'could not afford first tech in 30s');
});

// v0.3 pacing (documented in DESIGN.md): a perfect bot unlocks the LAST client between 3h and 5h of
// active play, with no gap over 5 min between meaningful actions (a purchase or an unlock).
const LAST_MIN_H = 3, LAST_MAX_H = 5, MAX_GAP_S = 300;
for (const seed of [1, 2]) {
  test(`pacing (seed ${seed}): perfect bot unlocks everything in ${LAST_MIN_H}-${LAST_MAX_H}h active, no gap > ${MAX_GAP_S}s`, () => {
    const r = play(seed, true, LAST_MAX_H * 3600);
    assert.ok(r.reachedAt > 0, `not all clients by ${LAST_MAX_H}h; have ${G.unlockedClients(r.s).length}/${G.CLIENTS.length}`);
    assert.ok(r.reachedAt >= LAST_MIN_H * 3600, `too fast: everything by ${(r.reachedAt / 3600).toFixed(2)}h`);
    assert.ok(r.longestGap <= MAX_GAP_S, `stall: ${r.longestGap}s without a purchase or unlock`);
    // the ladder is spread out, not bunched at the end
    assert.equal(r.unlockTimes.length, G.CLIENTS.length - 1);
    assert.ok(r.unlockTimes[2] < r.reachedAt * 0.5, 'the 4th client should come well before the halfway mark');
  });
}
test('pacing: pure idle (no taps) still reaches the 3rd client within 2 hours', () => {
  const r = play(6, false, 2 * 3600, 3);
  assert.ok(r.reachedAt > 0, `have ${G.unlockedClients(r.s).length}`);
});
test('pacing: a casual player (15 min check-ins, 8h away between them) needs several check-ins over 1+ days', () => {
  const rnd = mulberry(7);
  const s = G.newGame(T0, 7);
  let now = T0, sessions = 0;
  while (G.unlockedClients(s).length < G.CLIENTS.length && sessions < 60) {
    for (let i = 0; i < 15 * 60; i++) { second(s, rnd, true); now += 1000; }
    s.lastSeen = now;
    now += 8 * 3600 * 1000;
    G.applyElapsed(s, now);
    G.sendAll(s);
    sessions++;
  }
  const days = sessions / 3;
  assert.ok(G.unlockedClients(s).length === G.CLIENTS.length, `still locked after ${sessions} sessions`);
  // A perfect bot needs ~1.3 days of 15-min check-ins; a real casual player buys less well and takes longer.
  assert.ok(days >= 1 && days <= 10, `casual run took ${days.toFixed(1)} days (want 1-10 for a perfect bot)`);
  assert.ok(sessions >= 4, `only ${sessions} check-ins needed: too short`);
});
