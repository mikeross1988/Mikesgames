import test from 'node:test';
import projectsData from '../src/data/projects.json' with { type: 'json' };
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { setCrew } from './helpers.ts';
import jobs from '../src/data/jobs.json' with { type: 'json' };
import clients from '../src/data/clients.json' with { type: 'json' };
import balance from '../src/data/balance.json' with { type: 'json' };

const T0 = 1_700_000_000_000;
const fresh = () => { const s = G.newGame(T0, 11); s.cash = 0; return s; };

// ---------- 3. annual inspection job (S536) separate from verification (S537) ----------
test('data: Annual Fire Alarm Inspection (S536) is a job; S537 verification is a one-off GC project (v0.4)', () => {
  const annual = jobs.find((j: any) => j.id === 'annual');
  const alarm = jobs.find((j: any) => j.id === 'alarm');
  assert.ok(annual && alarm);
  assert.match(annual.name, /Annual Fire Alarm Inspection/);
  assert.match(annual.tag, /S536/);
  assert.doesNotMatch(JSON.stringify(jobs), /S537/, 'verification is not recurring work');
  assert.ok(projectsData.some((p: any) => /S537/.test(p.name)));
  assert.deepEqual(jobs.map((j: any) => j.id), ['extinguisher', 'emlight_m', 'alarm', 'repairs', 'annual', 'emlight_a', 'sprinkler', 'nfpa25q', 'nfpa25a', 'pump']);
});
test('data: job ladder is smooth (no cost wall): each step is bounded and increasing', () => {
  for (let i = 1; i < jobs.length; i++) {
    const a = jobs[i - 1], b = jobs[i];
    assert.ok(b.hireBase / a.hireBase <= 14 && b.hireBase > a.hireBase, `hire wall ${a.id}->${b.id}`);
    const ra = a.baseValue / a.baseSeconds, rb = b.baseValue / b.baseSeconds;
    assert.ok(rb > ra && rb / ra <= 8, `rate step ${a.id}->${b.id}: x${rb / ra}`);
  }
});
test('annual job can be unlocked, staffed and earns', () => {
  const s = fresh();
  G.addRep(s, G.clientRepNeeded('school')); assert.equal(s.jobs.annual.unlocked, true);
  s.cash = 1e6; assert.equal(G.hire(s, 'annual'), true);
  G.dispatch(s, 'annual');
  assert.ok(G.jobRate(s, 'annual') > 0);
});

// ---------- 1. dispatch board ----------
test('dispatch: only techs sent out earn; recall stops income; counts are bounded', () => {
  const s = fresh();
  s.cash = 1e5;
  G.hire(s, 'extinguisher'); G.hire(s, 'extinguisher'); G.hire(s, 'extinguisher');
  assert.equal(G.idleTechs(s, 'extinguisher'), 3);
  assert.equal(G.incomeRate(s), 0);
  assert.equal(G.dispatch(s, 'extinguisher', 2), 2);
  assert.equal(s.jobs.extinguisher.out, 2);
  assert.ok(Math.abs(G.books(s).gross - 2) < 1e-9); // v0.4: gross billing; the bank gets it less costs
  assert.ok(G.incomeRate(s) > 0 && G.incomeRate(s) < 2);
  assert.equal(G.dispatch(s, 'extinguisher', 5), 1, 'cannot send more than are waiting');
  assert.equal(G.dispatch(s, 'extinguisher'), 0);
  assert.equal(G.recall(s, 'extinguisher', 2), 2);
  assert.equal(s.jobs.extinguisher.out, 1);
  assert.equal(G.recall(s, 'extinguisher', 9), 1);
  assert.equal(G.recall(s, 'extinguisher'), 0);
  assert.equal(G.incomeRate(s), 0);
});
test('dispatch: locked jobs take no techs; sendAll sends everyone waiting', () => {
  const s = fresh();
  assert.equal(G.dispatch(s, 'alarm'), 0);
  s.cash = 1e6;
  G.hire(s, 'extinguisher'); G.hire(s, 'extinguisher');
  G.addRep(s, G.clientRepNeeded('plaza')); G.hire(s, 'alarm');
  assert.equal(G.sendAll(s), 3);
  assert.equal(G.idleTechs(s, 'alarm') + G.idleTechs(s, 'extinguisher'), 0);
  assert.equal(G.sendAll(s), 0);
});

// ---------- 4a. rush service calls ----------
test('rush: first call spawns after the delay, not before; one at a time', () => {
  const s = fresh();
  assert.equal(s.rush, null);
  G.tickRush(s, balance.rush.firstDelay - 1);
  assert.equal(s.rush, null);
  G.tickRush(s, 2);
  assert.ok(s.rush, 'rush call appeared');
  const first = s.rush!;
  assert.equal(first.need, balance.rush.taps);
  assert.ok(first.left > 0 && first.left <= balance.rush.timeLimit);
  assert.ok(s.jobs[first.job].unlocked);
  G.tickRush(s, 0.5);
  assert.equal(s.rush!.job, first.job, 'still the same single call');
});
test('rush: expires after the time limit with no bonus, next call comes after a gap', () => {
  const s = fresh();
  G.tickRush(s, balance.rush.firstDelay + 0.1);
  assert.ok(s.rush);
  const cash = s.cash;
  G.tickRush(s, balance.rush.timeLimit + 0.1);
  assert.equal(s.rush, null);
  assert.equal(s.cash, cash);
  G.tickRush(s, balance.rush.minGap - 1);
  assert.equal(s.rush, null);
  G.tickRush(s, balance.rush.maxGap);
  assert.ok(s.rush, 'next call spawned');
});
test('rush: needs N taps in time; bonus is paid exactly once and scales with income', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 20); // 20/s
  G.tickRush(s, balance.rush.firstDelay + 0.1);
  const rush = s.rush!;
  const before = s.cash;
  for (let i = 0; i < rush.need - 1; i++) { const r = G.rushRespond(s); assert.equal(r.done, false); }
  assert.equal(s.cash, before, 'no pay until the last tap');
  const done = G.rushRespond(s);
  assert.equal(done.done, true);
  const expected = Math.max(G.tapValue(s, rush.job) * balance.rush.bonusTaps, G.incomeRate(s) * balance.rush.bonusIncomeSeconds);
  assert.ok(done.bonus >= expected - 1e-6, `bonus ${done.bonus} vs ${expected}`);
  assert.ok(Math.abs(s.cash - before - done.bonus) < 1e-6);
  assert.equal(s.rush, null);
  assert.equal(G.rushRespond(s).done, false, 'extra tap with no call does nothing');
  assert.equal(s.cash - before, done.bonus);
});
test('rush: timing is deterministic with the same seed, and never spawns offline', () => {
  const a = G.newGame(T0, 5), b = G.newGame(T0, 5);
  for (const s of [a, b]) { G.tickRush(s, 100); }
  assert.deepEqual(a.rush, b.rush);
  const s = G.newGame(T0, 5);
  setCrew(s, 'extinguisher', 5);
  G.applyElapsed(s, T0 + 3 * 3600 * 1000);
  assert.equal(s.rush, null, 'offline time does not create a rush call');
});

// ---------- 4b. estimator auto-hire ----------
test('estimator: level 0 does nothing; level>0 hires+sends on its interval', () => {
  const s = fresh();
  s.cash = 1e4;
  G.simulate(s, 600);
  assert.equal(s.jobs.extinguisher.techs, 0);
  s.upgrades.manager = 1;
  const r = G.simulate(s, 600);
  assert.ok(s.jobs.extinguisher.techs > 0, 'hired something');
  assert.equal(s.jobs.extinguisher.out, s.jobs.extinguisher.techs, 'and sent them out');
  assert.ok(r.hires.extinguisher > 0);
});
test('estimator: keeps a cash reserve (spends at most half of cash on one hire)', () => {
  const s = fresh();
  s.upgrades.manager = 5;
  s.cash = G.hireCost(s, 'extinguisher') * 1.5;
  assert.equal(G.estimatorStep(s), null, 'cost is more than half of cash');
  s.cash = G.hireCost(s, 'extinguisher') * 2;
  assert.ok(G.estimatorStep(s));
});
test('estimator: auto-hires while away (offline), capped, and new hires earn only after you return', () => {
  const withE = fresh(), without = fresh();
  for (const s of [withE, without]) { s.cash = 5000; setCrew(s, 'extinguisher', 3); }
  withE.upgrades.manager = 3;
  const a = G.applyElapsed(withE, T0 + 2 * 3600 * 1000);
  const b = G.applyElapsed(without, T0 + 2 * 3600 * 1000);
  const n = Object.values(a.hires).reduce((x: number, y: any) => x + y, 0);
  const cap = 3 * balance.estimator.offlineHireCapPerLevel;
  assert.ok(withE.jobs.extinguisher.techs > 3, 'techs added offline');
  assert.ok(n > 0 && n <= cap, `hires ${n} vs cap ${cap}`);
  assert.ok(Math.abs(a.earned - b.earned) < 1e-6, 'offline hires must not compound income');
  assert.ok(a.spent > 0);
});
test('estimator: bounded by tech cap and offline cap', () => {
  const s = fresh();
  s.upgrades.manager = 5; s.cash = 1e17;
  const r = G.applyElapsed(s, T0 + 100 * 3600 * 1000);
  assert.equal(r.seconds, 8 * 3600);
  for (const j of Object.values(s.jobs)) assert.ok(j.techs <= balance.maxTechsPerJob && j.out <= j.techs);
  assert.ok(Number.isFinite(s.cash) && s.cash <= balance.maxCash);
});

// ---------- 4c. client buildings ----------
test('clients: data has a free starter plus bigger clients with small bonuses (v0.3: reputation thresholds)', () => {
  assert.equal(clients[0].id, 'corner');
  for (const id of ['plaza', 'school', 'factory', 'hospital']) assert.ok(clients.some((c: any) => c.id === id), id);
  assert.equal(clients[0].rep, 0);
  for (const c of clients.slice(1)) {
    assert.ok(c.rep > 0 && c.effect && c.effect.mult > 1 && c.effect.mult <= 2, c.id);
    assert.ok(['value', 'speed', 'rush'].includes(c.effect.kind));
  }
  for (let i = 2; i < clients.length; i++) assert.ok(clients[i].rep > clients[i - 1].rep);
});
test('clients: new game has only the starter; reputation unlocks; bonuses apply', () => {
  const s = fresh();
  assert.deepEqual(G.unlockedClients(s), ['corner']);
  setCrew(s, 'extinguisher', 10);
  const base = G.incomeRate(s);
  G.addRep(s, G.clientRepNeeded('plaza'));
  assert.equal(s.clients.plaza, true);
  assert.equal(s.cash, 0, 'no cash spent');
  const plaza = clients.find((c: any) => c.id === 'plaza')!;
  assert.equal(plaza.effect!.kind, 'value');
  const svc = 1 + G.BALANCE.clientServiceBonus; // plaza buys extinguisher work too (v0.4)
  assert.ok(Math.abs(G.incomeRate(s) - base * plaza.effect!.mult * svc) < 1e-9);
  G.addRep(s, G.clientRepNeeded('school'));
  const school = clients.find((c: any) => c.id === 'school')!;
  assert.equal(school.effect!.kind, 'speed');
  const svc2 = 1 + 2 * G.BALANCE.clientServiceBonus;
  assert.ok(Math.abs(G.incomeRate(s) - base * plaza.effect!.mult * school.effect!.mult * svc2) < 1e-9);
});
test('clients: hospital boosts rush bonus', () => {
  const s = fresh(); setCrew(s, 'extinguisher', 20);
  s.clients.hospital = true;
  const hosp = clients.find((c: any) => c.id === 'hospital')!;
  assert.equal(hosp.effect!.kind, 'rush');
  const R = G.BALANCE.rush;
  const plain = Math.max(G.tapValue(s, 'extinguisher') * R.bonusTaps, G.incomeRate(s) * R.bonusIncomeSeconds);
  assert.ok(Math.abs(G.rushBonus(s, 'extinguisher') - plain * hosp.effect!.mult) < 1e-6);
});

// ---------- 4d. while-you-were-away log ----------
test('away log: lines summarise time, earnings per job and estimator hires', () => {
  const s = fresh();
  s.cash = 3000; setCrew(s, 'extinguisher', 5);
  s.upgrades.manager = 2;
  const r = G.applyElapsed(s, T0 + 3600 * 1000);
  const lines = G.awayLines(r);
  assert.ok(lines.length >= 2 && lines.length <= 7, lines.join(' / '));
  assert.match(lines[0], /1h 0m/);
  assert.ok(lines.some((l) => /Inspect\/Swap Extinguisher/.test(l) && /\+\$/.test(l)));
  assert.ok(lines.some((l) => /hired/i.test(l)));
  assert.ok(lines.every((l) => l.length <= 46), 'short enough for a phone: ' + lines.join('|'));
  const perJob = Object.values(r.byJob).reduce((a: number, b: any) => a + b, 0);
  assert.ok(Math.abs(perJob - r.earned) < 1e-6 * Math.max(1, r.earned));
});
test('away log: capped trips are labelled; no income gives a one-line log', () => {
  const s = fresh(); setCrew(s, 'extinguisher', 1);
  assert.ok(G.awayLines(G.applyElapsed(s, T0 + 20 * 3600 * 1000)).some((l) => /8h|max/i.test(l)));
  const s2 = fresh();
  const l2 = G.awayLines(G.applyElapsed(s2, T0 + 3600 * 1000));
  assert.equal(l2.length, 1);
});
