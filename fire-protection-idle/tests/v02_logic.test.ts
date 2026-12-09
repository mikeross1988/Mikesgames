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
test('data: Annual Fire Alarm Inspection (S536) is fire alarm work for a CFAA tech; S537 verification is a one-off GC project', () => {
  const annual = G.workDef('fa_annual')!;
  assert.equal(annual.crew, 'fa');
  assert.match(annual.name, /Annual/); assert.match(annual.name + annual.short, /S536/);
  assert.equal(annual.minRank, 1);
  assert.doesNotMatch(JSON.stringify(G.WORK) + JSON.stringify(jobs), /S537/, 'verification is not recurring work');
  assert.ok(projectsData.some((p: any) => /S537/.test(p.name)));
  assert.deepEqual(jobs.map((j: any) => j.id), ['ext', 'fa', 'spr', 'elec']);
});
test('data: work ladder is smooth (no wall): each client\'s best new work pays more, by at most 10x', () => {
  const seen = new Set<string>(); let prev = 0;
  for (const c of clients as any[]) {
    const fresh = c.services.filter((id: string) => !seen.has(id)); fresh.forEach((id: string) => seen.add(id));
    const best = Math.max(...fresh.map((id: string) => { const w = G.workDef(id)!; return w.value / w.seconds; }));
    if (prev) assert.ok(best > prev && best / prev <= 10, `${c.id}: x${best / prev}`);
    prev = best;
  }
});
test('annual work: winning the school feeds it; a CFAA tech earns from it', () => {
  const s = fresh();
  G.addRep(s, G.clientRepNeeded('school'));
  assert.ok(G.fedWork(s, 'fa').some((w) => w.id === 'fa_annual'));
  s.cash = 1e6; assert.equal(G.hire(s, 'fa'), true);
  G.dispatch(s, 'fa');
  const app = G.jobRate(s, 'fa');
  assert.ok(app > 0);
  G.train(s, 'fa', 1);
  assert.ok(G.workRate(s, 'fa', 1) > G.workRate(s, 'fa', 0), 'credentialed rate includes the annuals');
});

// ---------- 1. dispatch board ----------
test('dispatch: only techs sent out earn; recall stops income; counts are bounded', () => {
  const s = fresh();
  s.cash = 1e5;
  G.hire(s, 'ext'); G.hire(s, 'ext'); G.hire(s, 'ext');
  assert.equal(G.idleTechs(s, 'ext'), 3);
  assert.equal(G.incomeRate(s), 0);
  assert.equal(G.dispatch(s, 'ext', 2), 2);
  assert.equal(s.jobs.ext.out, 2);
  assert.ok(Math.abs(G.books(s).gross - 2) < 1e-9); // v0.4: gross billing; the bank gets it less costs
  assert.ok(G.incomeRate(s) > 0 && G.incomeRate(s) < 2);
  assert.equal(G.dispatch(s, 'ext', 5), 1, 'cannot send more than are waiting');
  assert.equal(G.dispatch(s, 'ext'), 0);
  assert.equal(G.recall(s, 'ext', 2), 2);
  assert.equal(s.jobs.ext.out, 1);
  assert.equal(G.recall(s, 'ext', 9), 1);
  assert.equal(G.recall(s, 'ext'), 0);
  assert.equal(G.incomeRate(s), 0);
});
test('dispatch: locked jobs take no techs; sendAll sends everyone waiting', () => {
  const s = fresh();
  assert.equal(G.dispatch(s, 'fa'), 0);
  s.cash = 1e6;
  G.hire(s, 'ext'); G.hire(s, 'ext');
  G.addRep(s, G.clientRepNeeded('plaza')); G.hire(s, 'fa');
  assert.equal(G.sendAll(s), 3);
  assert.equal(G.idleTechs(s, 'fa') + G.idleTechs(s, 'ext'), 0);
  assert.equal(G.sendAll(s), 0);
});

// ---------- 4a. rush service calls ----------
test('rush: first call spawns after the delay, not before; one at a time', () => {
  const s = fresh(); s.jobs.ext.techs = 1; // v0.6: emergencies need a staffed trade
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
  const s = fresh(); s.jobs.ext.techs = 1;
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
  setCrew(s, 'ext', 20); // 20/s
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
  setCrew(s, 'ext', 5);
  G.applyElapsed(s, T0 + 3 * 3600 * 1000);
  assert.equal(s.rush, null, 'offline time does not create a rush call');
});

// ---------- 4b. estimator auto-hire ----------
test('estimator: level 0 does nothing; level>0 hires+sends on its interval', () => {
  const s = fresh();
  s.cash = 1e4;
  G.simulate(s, 600);
  assert.equal(s.jobs.ext.techs, 0);
  s.upgrades.manager = 1;
  const r = G.simulate(s, 600);
  assert.ok(s.jobs.ext.techs > 0, 'hired something');
  assert.equal(s.jobs.ext.out, s.jobs.ext.techs, 'and sent them out');
  assert.ok(r.hires.ext > 0);
});
test('estimator: keeps a cash reserve (spends at most half of cash on one hire)', () => {
  const s = fresh();
  s.upgrades.manager = 5;
  s.cash = G.hireCost(s, 'ext') * 1.5;
  assert.equal(G.estimatorStep(s), null, 'cost is more than half of cash');
  s.cash = G.hireCost(s, 'ext') * 2;
  assert.ok(G.estimatorStep(s));
});
test('estimator: auto-hires while away (offline), capped, and new hires earn only after you return', () => {
  const withE = fresh(), without = fresh();
  for (const s of [withE, without]) { s.cash = 5000; setCrew(s, 'ext', 3); }
  withE.upgrades.manager = 3;
  const a = G.applyElapsed(withE, T0 + 2 * 3600 * 1000);
  const b = G.applyElapsed(without, T0 + 2 * 3600 * 1000);
  const n = Object.values(a.hires).reduce((x: number, y: any) => x + y, 0);
  const cap = 3 * balance.estimator.offlineHireCapPerLevel;
  assert.ok(withE.jobs.ext.techs > 3, 'techs added offline');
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
  setCrew(s, 'ext', 10);
  const base = G.incomeRate(s);
  G.addRep(s, G.clientRepNeeded('plaza'));
  assert.equal(s.clients.plaza, true);
  assert.equal(s.cash, 0, 'no cash spent');
  const plaza = clients.find((c: any) => c.id === 'plaza')!;
  assert.equal(plaza.effect!.kind, 'value');
  const svc = 1 + G.BALANCE.clientServiceBonus; // plaza buys extinguisher work too (v0.4)
  assert.ok(G.incomeRate(s) >= base * plaza.effect!.mult * svc - 1e-9, 'v0.6: plaza also sends extinguisher annuals, which any ext tech can do, so income is at least the value bonus');
  G.addRep(s, G.clientRepNeeded('school'));
  const school = clients.find((c: any) => c.id === 'school')!;
  assert.equal(school.effect!.kind, 'speed');
  const svc2 = 1 + 2 * G.BALANCE.clientServiceBonus;
  assert.ok(G.incomeRate(s) >= base * plaza.effect!.mult * school.effect!.mult * svc2 - 1e-9, 'bonuses stack (school also adds work, so at least)');
});
test('clients: hospital boosts rush bonus', () => {
  const s = fresh(); setCrew(s, 'ext', 20);
  s.clients.hospital = true;
  const hosp = clients.find((c: any) => c.id === 'hospital')!;
  assert.equal(hosp.effect!.kind, 'rush');
  const R = G.BALANCE.rush;
  const plain = Math.max(G.tapValue(s, 'ext') * R.bonusTaps, G.incomeRate(s) * R.bonusIncomeSeconds);
  assert.ok(Math.abs(G.rushBonus(s, 'ext') - plain * hosp.effect!.mult) < 1e-6);
});

// ---------- 4d. while-you-were-away log ----------
test('away log: lines summarise time, earnings per job and estimator hires', () => {
  const s = fresh();
  s.cash = 3000; setCrew(s, 'ext', 5);
  s.upgrades.manager = 2;
  const r = G.applyElapsed(s, T0 + 3600 * 1000);
  const lines = G.awayLines(r);
  assert.ok(lines.length >= 2 && lines.length <= 7, lines.join(' / '));
  assert.match(lines[0], /1h 0m/);
  assert.ok(lines.some((l) => /Extinguisher/.test(l) && /\+\$/.test(l)));
  assert.ok(lines.some((l) => /hired/i.test(l)));
  assert.ok(lines.every((l) => l.length <= 46), 'short enough for a phone: ' + lines.join('|'));
  const perJob = Object.values(r.byJob).reduce((a: number, b: any) => a + b, 0);
  assert.ok(Math.abs(perJob - r.earned) < 1e-6 * Math.max(1, r.earned));
});
test('away log: capped trips are labelled; no income gives a one-line log', () => {
  const s = fresh(); setCrew(s, 'ext', 1);
  assert.ok(G.awayLines(G.applyElapsed(s, T0 + 20 * 3600 * 1000)).some((l) => /8h|max/i.test(l)));
  const s2 = fresh();
  const l2 = G.awayLines(G.applyElapsed(s2, T0 + 3600 * 1000));
  assert.equal(l2.length, 1);
});
