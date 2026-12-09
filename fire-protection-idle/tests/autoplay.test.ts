import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { mulberry } from './helpers.ts';

const T0 = 1_700_000_000_000;

import { play, second, bestBuy } from './pacing.ts';

test('first purchase happens within 30 seconds of a new game with tapping', () => {
  const rnd = mulberry(9);
  const s = G.newGame(T0, 9);
  let bought = -1;
  for (let t = 1; t <= 30 && bought < 0; t++) {
    for (let k = 0; k < 3; k++) if (rnd() < 0.8) G.tap(s, 'ext');
    G.advance(s, 1);
    if (G.hire(s, 'ext')) { bought = t; G.sendAll(s); }
  }
  assert.ok(bought > 0, 'could not afford first tech in 30s');
});


// v0.3 pacing (documented in DESIGN.md): a perfect bot unlocks the LAST client between 3h and 5h of
// active play, with no gap over 5 min between meaningful actions (a purchase or an unlock) in the first hour.
// v0.6.0 final (small crews, Mike): past the first hour the crews are full and the bot saves up for senior courses
// and big upgrades, so later gaps may reach 15 min (no 500-tech hiring to fill them any more).
const LAST_MIN_H = 3, LAST_MAX_H = 5, MAX_GAP_S = 300, LATE_GAP_S = 900;
for (const seed of [1, 2]) {
  test(`pacing (seed ${seed}): perfect bot unlocks everything in ${LAST_MIN_H}-${LAST_MAX_H}h active, no gap > ${MAX_GAP_S}s`, () => {
    const r = play(seed, true, LAST_MAX_H * 3600);
    assert.ok(r.reachedAt > 0, `not all clients by ${LAST_MAX_H}h; have ${G.unlockedClients(r.s).length}/${G.CLIENTS.length}`);
    assert.ok(r.reachedAt >= LAST_MIN_H * 3600, `too fast: everything by ${(r.reachedAt / 3600).toFixed(2)}h`);
    assert.ok(r.firstHourGap <= MAX_GAP_S, `stall in the first hour: ${r.firstHourGap}s without a purchase or unlock`);
    assert.ok(r.longestGap <= LATE_GAP_S, `stall: ${r.longestGap}s without a purchase or unlock`);
    // money milestones close to v0.6.0 (14.5 min to $1M, 28 min to $1B): $1M in 12-18 min, $1B in 28-54 min
    assert.ok(r.m1 >= 12 * 60 && r.m1 <= 18 * 60, `$1M at ${(r.m1 / 60).toFixed(1)} min`);
    assert.ok(r.b1 >= 28 * 60 && r.b1 <= 54 * 60, `$1B at ${(r.b1 / 60).toFixed(1)} min`);
    for (const id of ['fa', 'spr']) assert.ok(r.s.jobs[id].techs <= G.crewCap(r.s, id) && r.s.jobs[id].techs <= 12, id + ' stays a small crew');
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
