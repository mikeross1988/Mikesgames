import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { setCrew } from './helpers.ts';
import balance from '../src/data/balance.json' with { type: 'json' };

const T0 = 1_700_000_000_000;
// math tests start from $0 so numbers are exact; the deadlock guard has its own test below
const fresh = () => { const s = G.newGame(T0, 1); s.cash = 0; return s; };

test('new game: only first job unlocked, no cash, no income', () => {
  const s = fresh();
  assert.equal(s.cash, 0);
  assert.equal(s.jobs.extinguisher.unlocked, true);
  assert.equal(s.jobs.alarm.unlocked, false);
  assert.equal(G.incomeRate(s), 0);
});

test('tap pays the job value and counts', () => {
  const s = fresh();
  const r = G.tap(s, 'extinguisher');
  assert.ok(r.earned >= 3);
  assert.equal(s.cash, r.earned);
  assert.equal(G.tap(s, 'alarm').earned, 0, 'locked job pays nothing');
});

test('hire needs cash, cost grows, income appears', () => {
  const s = fresh();
  assert.equal(G.hire(s, 'extinguisher'), false);
  s.cash = 1000;
  const c1 = G.hireCost(s, 'extinguisher');
  assert.equal(G.hire(s, 'extinguisher'), true);
  assert.equal(s.cash, 1000 - c1);
  assert.ok(G.hireCost(s, 'extinguisher') > c1);
  assert.equal(G.incomeRate(s), 0, 'v0.2: a tech waiting in the shop earns nothing until dispatched');
  G.dispatch(s, 'extinguisher');
  assert.ok(G.incomeRate(s) > 0);
});

// v0.4: real business costs. A working tech bills value/seconds (gross); the bank gets it minus payroll, wear, tax.
const C = balance.costs;
const NET = (1 - C.payrollShare - C.wearShare) * (1 - C.taxRate);
test('income math: 1 tech on extinguisher = value/seconds per second (gross), less costs in the bank', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 1);
  assert.ok(Math.abs(G.books(s).gross - 1) < 1e-9);
  assert.ok(Math.abs(G.incomeRate(s) - NET) < 1e-9);
  G.advance(s, 10);
  assert.ok(Math.abs(s.cash - 10 * NET) < 1e-6);
});

test('upgrades multiply speed/value, cost grows, respect maxLevel', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 1);
  s.cash = 1e6;
  const base = G.incomeRate(s);
  assert.equal(G.buyUpgrade(s, 'truck'), true);
  assert.ok(Math.abs(G.incomeRate(s) - base * 1.25) < 1e-9);
  assert.equal(G.buyUpgrade(s, 'tools'), true);
  assert.ok(Math.abs(G.incomeRate(s) - base * 1.25 * 1.3) < 1e-9);
  const c = G.upgradeCost(s, 'truck');
  assert.ok(c > 200);
  s.upgrades.truck = 30;
  s.cash = 1e17;
  assert.equal(G.buyUpgrade(s, 'truck'), false);
  assert.equal(G.upgradeCost(s, 'truck'), Infinity);
});

test('v0.3: job types unlock from reputation (no cash spent)', () => {
  const s = fresh();
  s.cash = 1e9;
  assert.equal(s.jobs.alarm.unlocked, false, 'cash alone does not unlock jobs');
  G.addRep(s, G.clientRepNeeded('plaza') - 1);
  assert.equal(s.jobs.alarm.unlocked, false);
  G.addRep(s, 1);
  assert.equal(s.jobs.alarm.unlocked, true);
  assert.equal(s.cash, 1e9, 'unlocking costs no cash');
});

// ---- offline earnings ----
test('offline: earns rate*seconds', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 10); // 10/s gross
  const r = G.applyElapsed(s, T0 + 3600 * 1000);
  assert.equal(r.seconds, 3600);
  assert.ok(Math.abs(r.earned - 36000 * NET) < 1e-3);
  assert.ok(Math.abs(s.cash - 36000 * NET) < 1e-3);
  assert.equal(r.capped, false);
  assert.equal(s.lastSeen, T0 + 3600 * 1000);
});
test('offline: capped at 8 hours', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 10);
  const r = G.applyElapsed(s, T0 + 30 * 3600 * 1000);
  assert.equal(balance.offlineCapHours, 8);
  assert.equal(r.seconds, 8 * 3600);
  assert.equal(r.capped, true);
  assert.ok(Math.abs(s.cash - 10 * 8 * 3600 * NET) < 1e-3);
});
test('offline: clock going backwards or NaN earns nothing and does not break', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 10);
  assert.equal(G.applyElapsed(s, T0 - 99999).earned, 0);
  assert.equal(s.cash, 0);
  assert.ok(Number.isFinite(s.lastSeen));
  assert.equal(G.applyElapsed(s, NaN as number).earned, 0);
  assert.ok(Number.isFinite(s.lastSeen));
});
test('offline: no income, no earnings', () => {
  const s = fresh();
  assert.equal(G.applyElapsed(s, T0 + 7200_000).earned, 0);
});

// ---- no runaway numbers ----
test('cash is clamped to maxCash and always finite', () => {
  const s = fresh();
  s.jobs.pump.unlocked = true;
  setCrew(s, 'pump', 500);
  s.upgrades.truck = 30; s.upgrades.tools = 30;
  s.cash = balance.maxCash - 1;
  G.advance(s, 1e9);
  assert.equal(s.cash, balance.maxCash);
  G.applyElapsed(s, T0 + 1e13);
  assert.ok(Number.isFinite(s.cash) && s.cash <= balance.maxCash);
  assert.ok(Number.isFinite(s.totalEarned) && s.totalEarned <= balance.maxCash * 1000 + 1);
});
test('techs are capped per job; hire fails at cap', () => {
  const s = fresh();
  s.cash = 1e17;
  setCrew(s, 'extinguisher', balance.maxTechsPerJob);
  assert.equal(G.hire(s, 'extinguisher'), false);
  assert.equal(G.hireCost(s, 'extinguisher'), Infinity);
});
test('worst-case income rate is finite and below maxCash per second', () => {
  const s = fresh();
  for (const j of Object.values(s.jobs)) { j.unlocked = true; j.techs = balance.maxTechsPerJob; j.out = balance.maxTechsPerJob; }
  s.upgrades.truck = 30; s.upgrades.tools = 30; s.upgrades.hands = 30;
  const r = G.incomeRate(s);
  assert.ok(Number.isFinite(r) && r < balance.maxCash, `rate ${r}`);
});
test('seeded emergencies are deterministic', () => {
  const a = fresh(), b = fresh();
  const ra = Array.from({ length: 200 }, () => G.tap(a, 'extinguisher').earned);
  const rb = Array.from({ length: 200 }, () => G.tap(b, 'extinguisher').earned);
  assert.deepEqual(ra, rb);
  assert.ok(ra.some((x) => x > 3 * 4), 'at least one emergency in 200 taps');
});

test('guard: a brand-new game can never deadlock (start cash covers the first tech)', () => {
  const s = G.newGame(T0, 1);
  assert.ok(s.cash >= G.hireCost(s, 'extinguisher'));
  assert.equal(G.hire(s, 'extinguisher'), true);
  G.sendAll(s);
  assert.ok(G.incomeRate(s) > 0);
});
