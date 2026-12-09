import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { setCrew } from './helpers.ts';
import balance from '../src/data/balance.json' with { type: 'json' };

const T0 = 1_700_000_000_000;

/** Kelly's early save: a 2-tech crew just starting out, estimator at L1. */
function kellyEarly() {
  const s = G.newGame(T0, 26);
  setCrew(s, 'extinguisher', 2);
  s.upgrades.manager = 1;
  s.cash = 2000;
  return s;
}

const hired = (r: G.ElapsedResult) => Object.values(r.hires).reduce((a, b) => a + b, 0);
const capAt = (level: number) => level * (balance.estimator as { offlineHireCapPerLevel?: number }).offlineHireCapPerLevel!;

test('data: offline hire cap is in JSON and scales with level (L1=3, L5=15)', () => {
  assert.equal((balance.estimator as { offlineHireCapPerLevel?: number }).offlineHireCapPerLevel, 3);
  assert.equal(capAt(1), 3);
  assert.equal(capAt(5), 15);
});

// Reproduces Kelly's v0.2 flag: L1 estimator, 2h away, crew 2 → 120+ compounding hires and millions.
test("Kelly's case: 2h offline at estimator L1 with an early 2-tech crew stays within bounds", () => {
  const s = kellyEarly();
  const rate = G.incomeRate(s);
  assert.ok(rate > 0);
  const allTechs = () => G.JOBS.reduce((n, j) => n + s.jobs[j.id].techs, 0); // v0.4: hires can go to Em. Lights too
  const techsBefore = allTechs();
  const r = G.applyElapsed(s, T0 + 2 * 3600 * 1000);
  const n = hired(r);
  assert.equal(r.seconds, 2 * 3600);
  assert.ok(n <= capAt(1), `hires ${n} over the L1 cap of ${capAt(1)} (Kelly saw 120)`);
  assert.equal(allTechs(), techsBefore + n);
  // Count-from-return: no compounding. Earnings are just the rate you left with, for the time you were gone.
  const expected = rate * r.seconds;
  assert.ok(Math.abs(r.earned - expected) < 1e-6, `compounded: earned $${r.earned} vs $${expected} (2h of current income)`);
  // A 2h nap is about 1–2 hours of current income, plus a few hires waiting when you get back — not a skipped tier.
  assert.ok(r.earned <= rate * 2 * 3600 + 1);
  assert.ok(s.cash < 95_000, `2h payday $${s.cash} jumped past the sprinkler unlock`);
});

test("Kelly's case: 8h cap (20h away) at L1 is a nice payday, not a skipped ladder", () => {
  const s = kellyEarly();
  const rate = G.incomeRate(s);
  const r = G.applyElapsed(s, T0 + 20 * 3600 * 1000);
  const n = hired(r);
  assert.equal(r.seconds, 8 * 3600);
  assert.equal(r.capped, true);
  assert.ok(n <= capAt(1), `hires ${n} over the L1 cap of ${capAt(1)}`);
  const expected = rate * r.seconds;
  assert.ok(Math.abs(r.earned - expected) < 1e-6, `compounded: earned $${r.earned} vs $${expected} (8h of current income)`);
  // One unlock tier from this early save is the $95K sprinkler job; an 8h shift must not skip past it.
  assert.ok(s.cash < 95_000, `8h payday $${s.cash} skipped more than one unlock tier (Kelly saw $200.5M)`);
  assert.ok(r.earned > rate * 3600, 'should still feel like a real payday');
});

test('offline hire cap scales: L5 can hire more than L1, but at most 15, and still does not compound', () => {
  const s = kellyEarly();
  s.upgrades.manager = 5;
  s.cash = 1e6;
  const rate = G.incomeRate(s);
  const r = G.applyElapsed(s, T0 + 20 * 3600 * 1000);
  const n = hired(r);
  assert.ok(n > capAt(1), 'L5 should be allowed more hires than L1');
  assert.ok(n <= capAt(5), `L5 hires ${n} over cap ${capAt(5)}`);
  assert.ok(Math.abs(r.earned - rate * r.seconds) < 1e-6, 'L5 must not compound either');
});

// A just-loaded save or a live 100ms tick must not dump the offline hire burst
// (manager L2 × cap 3 = up to 6 instant purchases, which was wiping v0.2-save cash).
test('short elapsed (live tick / just-loaded save) does not fire the offline hire burst', () => {
  const s = G.newGame(T0, 9);
  setCrew(s, 'extinguisher', 9);
  s.jobs.extinguisher.out = 8;
  s.jobs.alarm.unlocked = true; s.jobs.alarm.techs = 4; s.jobs.alarm.out = 4;
  s.upgrades.manager = 2;
  s.upgrades.truck = 4; s.upgrades.tools = 2;
  s.cash = 5555;
  s.estClock = 5;
  const cash = s.cash;
  const techs = { ext: s.jobs.extinguisher.techs, alarm: s.jobs.alarm.techs };
  const r = G.applyElapsed(s, T0 + 120); // 120 ms, like the first tick after a load
  assert.equal(r.seconds, 0.12);
  assert.equal(r.buys.length, 0, `live tick spent ${r.buys.length} purchases: ${JSON.stringify(r.buys)}`);
  assert.equal(s.jobs.extinguisher.techs, techs.ext);
  assert.equal(s.jobs.alarm.techs, techs.alarm);
  assert.ok(s.cash >= cash, `cash dropped on a 120ms tick: ${cash} -> ${s.cash}`);
});
