// v0.4 batch 4: speed toggle, Coordinator auto-tap, manager scoring + saving up, business costs (no debt
// spiral), float merging, info cards, e-notation guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as FX from '../src/logic/fx.ts';
import { fmt } from '../src/logic/format.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import info from '../src/data/info.json' with { type: 'json' };
import { setCrew } from './helpers.ts';
const T0 = new Date(2026, 11, 7, 10).getTime();

test('speed toggle (v0.5, Mike asked): 1x/2x/5x/10x only, saved; an old 4x save comes back as 5x', () => {
  const s = G.newGame(T0, 1);
  assert.equal(s.speed, 1);
  for (const v of [2, 5, 10, 1]) { G.setSpeed(s, v); assert.equal(s.speed, v); }
  G.setSpeed(s, 4); assert.equal(s.speed, 1, 'bad value ignored');
  G.setSpeed(s, NaN as any); assert.equal(s.speed, 1);
  G.setSpeed(s, 10);
  assert.equal(deserialize(serialize(s), T0).state.speed, 10);
  assert.deepEqual(G.SPEEDS, [1, 2, 5, 10]);
  const old = JSON.parse(serialize(s)); old.v = 4; old.speed = 4; old.jobs = { extinguisher: { unlocked: true, techs: 1, out: 1 } };
  assert.equal(deserialize(JSON.stringify(old), T0).state.speed, 5);
});

test('Coordinator: an office hire that auto-taps the best job (income and reputation, offline too)', () => {
  const u = G.upgradeDef('coordinator')!;
  assert.ok(u && u.group === 'office' && u.kind === 'autotap');
  const s = G.newGame(T0, 2);
  assert.equal(G.coordinatorRate(s), 0);
  s.upgrades.coordinator = 2;
  const r = G.coordinatorRate(s);
  assert.ok(Math.abs(r - G.tapValue(s, G.bestTapJob(s)) * 2 * G.BALANCE.coordinator.tapsPerSecond) < 1e-9);
  const c0 = s.cash, rep0 = s.rep;
  G.simulate(s, 10);
  assert.ok(s.cash > c0 && s.rep > rep0);
});

test('manager scores shop AND office items (buys a Coordinator when it is the best value)', () => {
  const s = G.newGame(T0, 3);
  s.upgrades.manager = 1;
  s.cash = G.upgradeCost(s, 'coordinator') * 2.5;
  s.jobs.ext.techs = 40; s.jobs.fa.techs = 40; // big bench, nobody out: hires are dear, income 0
  s.jobs.elec.techs = 2; // Mike (Dec 9): the manager hires up to 2 electricians for GC projects before upgrades
  assert.ok(!G.managerOptions(G.BALANCE.maxCash, s).some((o) => o.id === 'hands'), 'no Coordinator yet: a Dispatcher adds nothing, so it is not a pick');
  const w = G.newGame(T0, 3); setCrew(w, 'ext', 5); w.upgrades.coordinator = 1;
  const opts = G.managerOptions(G.BALANCE.maxCash, w).map((o) => o.id);
  for (const id of ['coordinator', 'admin', 'truck', 'tools']) assert.ok(opts.includes(id), id + ' is considered');
  // v0.4 bot-player find: Coordinator x Dispatcher multiplied into a runaway. The Coordinator books at base tap
  // value now, so the Dispatcher (your taps only) is never a manager pick.
  assert.ok(!opts.includes('hands'), 'Dispatcher is for your own taps, not a manager pick');
  const before = G.coordinatorRate(w); w.upgrades.hands = 10;
  assert.equal(G.coordinatorRate(w), before, 'Dispatcher does not boost the Coordinator');
  const a = G.estimatorStep(s);
  assert.equal(a?.id, 'coordinator', 'no techs out: auto-tapping is the best return, got ' + a?.id);
});

test('manager saves up for a big shop item that is minutes away instead of frittering cash on weak hires', () => {
  const s = G.newGame(T0, 4);
  s.upgrades.manager = 5;
  setCrew(s, 'ext', 60); setCrew(s, 'fa', 60);
  const top = G.managerOptions(G.BALANCE.maxCash, s)[0];
  assert.equal(top.kind, 'upgrade');
  const name = G.upgradeDef(top.id)!.name;
  s.cash = top.cost * 0.7;
  const plan = G.managerPlan(s);
  assert.equal(plan.target?.id, top.id);
  assert.equal(plan.saving, true);
  const a = G.estimatorStep(s);
  assert.equal(a, null, 'keeps the cash');
  assert.ok(G.managerStatus(s).includes('Next: ' + name), G.managerStatus(s));
  assert.match(G.managerStatus(s), /saving/i);
  s.cash = top.cost * 1.05;
  const b = G.estimatorStep(s);
  assert.equal(b?.id, top.id);
  assert.ok(G.managerStatus(s).startsWith('Last: ' + name), G.managerStatus(s));
  // never saves forever: after saveUpSeconds it spends on the best thing it can pay for
  const t = G.newGame(T0, 4); t.upgrades.manager = 5; setCrew(t, 'ext', 60); setCrew(t, 'fa', 60);
  t.cash = G.managerOptions(G.BALANCE.maxCash, t)[0].cost * 0.7;
  G.simulate(t, G.BALANCE.estimator.saveUpSeconds + 120);
  assert.ok(t.buyLog.length > 0, 'bought something eventually');
});

test('manager status: last buy and next target; reserve is a sub-note; nothing left = says so', () => {
  const s = G.newGame(T0, 5);
  assert.equal(G.managerStatus(s), 'Not hired yet');
  s.upgrades.manager = 1; s.cash = 1000;
  assert.match(G.managerStatus(s), /^Last: nothing yet · Next: .+\(\$/);
  setCrew(s, 'ext', 20); s.upgrades.accountant = 1; s.cash = 1e6;
  assert.match(G.managerNote(s), /^Keeping \$.+ reserve \(Accountant\)$/);
  for (const j of G.JOBS) { s.jobs[j.id].techs = G.BALANCE.maxTechsPerJob; s.jobs[j.id].sen = G.BALANCE.maxTechsPerJob; s.jobs[j.id].cred = 0; } // v0.5: everyone senior = nothing to train
  for (const u of G.UPGRADES) s.upgrades[u.id] = u.maxLevel;
  assert.equal(G.managerStatus(s), 'Nothing left to buy');
});

test('business costs: payroll (idle techs too), wear, tax; net is below gross but never negative', () => {
  const s = G.newGame(T0, 6);
  setCrew(s, 'ext', 10);
  const b = G.books(s);
  assert.ok(b.gross > 0 && b.payroll > 0 && b.wear > 0 && b.tax > 0);
  assert.ok(Math.abs(b.net - (b.gross - b.payroll - b.wear - b.tax)) < 1e-9);
  assert.ok(Math.abs(G.incomeRate(s) - b.net) < 1e-9, 'income shown is what lands in the bank');
  s.jobs.ext.techs = 40; // 30 idle on the bench, still paid
  const b2 = G.books(s);
  assert.ok(b2.payroll > b.payroll);
  assert.ok(b2.net >= 0, 'costs are capped: no debt');
  s.jobs.ext.out = 0;
  const b3 = G.books(s);
  assert.equal(b3.net, 0); assert.equal(b3.payroll, 0, 'no work, no billable payroll drain (no debt spiral)');
});

test('no debt spiral: a week with a huge idle bench never goes negative or NaN', () => {
  const s = G.newGame(T0, 7);
  for (const j of G.JOBS) { s.jobs[j.id].unlocked = true; s.jobs[j.id].techs = 500; s.jobs[j.id].out = 1; }
  s.cash = 10;
  for (let h = 0; h < 24 * 7; h++) { G.simulate(s, 3600); assert.ok(Number.isFinite(s.cash) && s.cash >= 0); }
  const r = G.applyElapsed(s, T0 + 30 * 86400e3);
  assert.ok(r.costs && r.costs.payroll >= 0 && Number.isFinite(r.costs.tax));
  const lines = G.awayLines(r);
  assert.ok(lines.some((l) => /costs|payroll/i.test(l)), lines.join(' / '));
});

test('float merge: rapid taps on one button merge into one float; at most a few on screen', () => {
  let fl: FX.Float[] = [];
  for (let i = 0; i < 200; i++) fl = FX.addFloat(fl, { key: 'tap:extinguisher', amount: 3, prefix: '+$', x: 100, y: 200 }, 1000 + i * 20);
  assert.ok(fl.length <= FX.MAX_FLOATS, `${fl.length}`);
  const live = FX.liveFloats(fl, 1000 + 199 * 20);
  assert.ok(live.length >= 1 && live[live.length - 1].count > 1);
  assert.match(FX.floatText(live[live.length - 1]), /^\+\$\d.* ×\d+$/);
  assert.equal(FX.liveFloats(fl, 1e9).length, 0, 'they expire');
});

test('fmt never shows e-notation, NaN or Infinity, up to the cap and beyond', () => {
  for (let e = 0; e <= 308; e += 1) for (const m of [1, 3.3, 9.99]) {
    const t = fmt(m * 10 ** e);
    assert.doesNotMatch(t, /e[+-]?\d|NaN|Infinity/, `${m}e${e} -> ${t}`);
    assert.ok(t.length <= 9, t);
  }
});

test('info cards: every button and panel has an ⓘ entry', () => {
  const keys = Object.keys(info);
  for (const k of ['tap', 'hire', 'send', 'sendall', 'rush', 'mike', 'gc', 'kyle', 'manager', 'speed', 'menu', 'costs', 'calendar', 'clients', 'shop', 'buylog', 'inspector', 'trades', 'train']) assert.ok(keys.includes(k), k);
  for (const v of Object.values(info) as any[]) assert.ok(v.title && v.body && v.body.length <= 400, v.title);
});
