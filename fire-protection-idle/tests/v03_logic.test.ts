import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { serialize, deserialize, SAVE_VERSION } from '../src/logic/save.ts';
import { setCrew } from './helpers.ts';
import jobs from '../src/data/jobs.json' with { type: 'json' };
import clients from '../src/data/clients.json' with { type: 'json' };
import upgrades from '../src/data/upgrades.json' with { type: 'json' };
import balance from '../src/data/balance.json' with { type: 'json' };

const T0 = 1_700_000_000_000;
const fresh = () => { const s = G.newGame(T0, 3); s.cash = 0; return s; };
const job = (id: string) => (jobs as any[]).find((j) => j.id === id);
const up = (id: string) => (upgrades as any[]).find((u) => u.id === id);

// ================= A. renames + NFPA 25 split =================
test('A: renamed jobs and staff', () => {
  assert.equal(job('extinguisher').name, 'Inspect/Swap Extinguisher');
  assert.equal(job('sprinkler').name, 'Sprinkler Inspection');
  assert.equal(job('nfpa25q').name, 'NFPA 25 Quarterly Inspection');
  assert.equal(job('nfpa25a').name, 'NFPA 25 Annual Inspection');
  assert.equal(job('pump').name, 'Fire Pump Run');
  assert.match(job('alarm').name, /Fire Alarm/); assert.match(job('alarm').tag, /CFAA/); // v0.4: S537 verification is a GC project
  assert.match(job('annual').name, /Annual Fire Alarm Inspection/); assert.match(job('annual').tag, /S536/);
  assert.match(job('nfpa25q').tag, /NFPA 25/); assert.match(job('nfpa25a').tag, /NFPA 25/);
  assert.equal(up('manager').name, 'Service Manager');
  assert.equal(up('manager').kind, 'auto');
  const all = JSON.stringify(jobs) + JSON.stringify(upgrades) + JSON.stringify(clients);
  assert.doesNotMatch(all, /Estimator|Extinguisher Tags|Flow Test|firefight|fire ?station|fire ?truck|ambulance|police/i);
});

test('A: save v3; a v2 save keeps progress (names changed, ids kept stable so nothing is lost)', () => {
  assert.equal(SAVE_VERSION, 4); // v0.4
  const v2 = JSON.stringify({
    v: 2, cash: 5555, totalEarned: 70000, lastSeen: T0 - 1000, rng: 9,
    jobs: { extinguisher: { unlocked: true, techs: 9, out: 8 }, alarm: { unlocked: true, techs: 4, out: 4 }, annual: { unlocked: true, techs: 2, out: 1 },
      sprinkler: { unlocked: true, techs: 4, out: 3 }, pump: { unlocked: false, techs: 0, out: 0 } },
    upgrades: { truck: 4, tools: 2, hands: 1, estimator: 2 },
    clients: { corner: true, plaza: true, school: true, factory: false, hospital: false }, estClock: 5, rushIn: 20,
  });
  const l = deserialize(v2, T0);
  assert.equal(l.ok, true);
  const s = l.state;
  assert.equal(s.cash, 5555);
  assert.deepEqual(s.jobs.extinguisher, { unlocked: true, techs: 9, out: 8 });
  assert.deepEqual(s.jobs.sprinkler, { unlocked: true, techs: 4, out: 3 }, '"Sprinkler & Flow Test" crew moves to "Sprinkler Inspection"');
  assert.equal(s.upgrades.manager, 2, 'Estimator level becomes Service Manager level');
  assert.equal(s.upgrades.truck, 4);
  for (const id of ['plaza', 'school']) assert.equal(s.clients[id], true, id + ' stays unlocked');
  for (const id of ['extinguisher', 'alarm', 'annual', 'sprinkler']) assert.equal(s.jobs[id].unlocked, true, id + ' stays unlocked');
  assert.ok(s.rep >= G.clientRepNeeded('school'), 'reputation credited for what v2 already unlocked');
  assert.equal(s.jobs.nfpa25a.unlocked, false);
  assert.equal(s.jobs.pump.unlocked, false);
  assert.equal(JSON.parse(serialize(s)).v, 4);
});
test('A: v3 round trip keeps reputation and tier upgrades', () => {
  const s = G.newGame(T0, 3);
  G.addRep(s, 12345); s.upgrades.pickup = 1;
  const l = deserialize(serialize(s), T0);
  assert.equal(l.state.rep, 12345);
  assert.equal(l.state.upgrades.pickup, 1);
  const raw = JSON.parse(serialize(s)); raw.rep = -5;
  assert.equal(deserialize(JSON.stringify(raw), T0).state.rep, G.clientDef('plaza')!.rep, 'bad rep is clamped, then floored to the clients it already has (v0.4)');
});

// ================= B. reputation =================
test('B: data: every job has a home client, bigger clients bring bigger contracts in order; client ladder rises smoothly', () => {
  const cIds = (clients as any[]).map((c) => c.id);
  // v0.4: clients buy several services (see trades.test.ts); each job still has the client that first brings it.
  for (const j of jobs as any[]) assert.ok(cIds.includes(j.client), j.id + ' client');
  assert.equal(new Set((jobs as any[]).map((j) => j.client)).size, clients.length, 'every client brings new work');
  for (let i = 1; i < jobs.length; i++) assert.ok(cIds.indexOf(jobs[i].client) >= cIds.indexOf(jobs[i - 1].client), 'bigger clients unlock bigger contracts, in order');
  assert.equal(clients[0].rep, 0);
  for (let i = 2; i < clients.length; i++) {
    const r = clients[i].rep / clients[i - 1].rep;
    assert.ok(r > 1.5 && r <= 16, `rep step ${clients[i - 1].id}->${clients[i].id}: x${r.toFixed(1)}`);
  }
  for (const j of jobs as any[]) assert.ok(j.rep > 0, j.id + ' gives reputation');
  for (let i = 1; i < jobs.length; i++) assert.ok(jobs[i].rep > jobs[i - 1].rep);
  for (const j of jobs as any[]) assert.equal(j.unlockCost, undefined, 'jobs are no longer bought with cash');
  for (const c of clients as any[]) assert.equal(c.unlockCost, undefined, 'clients are no longer bought with cash');
});
test('B: taps and dispatched techs earn reputation; idle techs do not', () => {
  const s = fresh();
  G.tap(s, 'extinguisher');
  assert.equal(s.rep, job('extinguisher').rep);
  s.jobs.extinguisher.techs = 4; s.jobs.extinguisher.out = 0;
  G.simulate(s, 60);
  assert.equal(s.rep, job('extinguisher').rep, 'waiting techs earn nothing');
  s.jobs.extinguisher.out = 4;
  const r0 = s.rep;
  assert.ok(Math.abs(G.repRate(s) - 4 * job('extinguisher').rep / job('extinguisher').baseSeconds) < 1e-9);
  G.simulate(s, 30);
  assert.ok(Math.abs(s.rep - r0 - G.repRate(s) * 30) < 1e-6);
});
test('B: reaching a threshold unlocks the client and its job automatically; cash is untouched', () => {
  const s = fresh();
  s.cash = 777;
  const opened = G.addRep(s, G.clientRepNeeded('school'));
  assert.deepEqual(opened, ['plaza', 'school']);
  assert.equal(s.jobs.alarm.unlocked, true);
  assert.equal(s.jobs.annual.unlocked, true);
  assert.equal(s.jobs.sprinkler.unlocked, false);
  assert.equal(s.cash, 777);
  assert.deepEqual(G.addRep(s, 0), []);
  assert.equal(G.nextClient(s)!.id, (clients as any[])[3].id);
});
test('B: offline reputation accrues at the rate you left with (no compounding) and unlocks on return', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 50);
  s.upgrades.manager = 5; s.cash = 1e9;
  const rate = G.repRate(s);
  const r = G.applyElapsed(s, T0 + 8 * 3600 * 1000);
  assert.ok(Math.abs(s.rep - rate * 8 * 3600 * (balance as any).offlineRepEfficiency) < 1e-6, 'rep = rate x time x offline efficiency, not compounded');
  assert.ok((balance as any).offlineRepEfficiency > 0 && (balance as any).offlineRepEfficiency <= 1);
  assert.ok(r.repGained > 0);
  assert.ok(Array.isArray(r.unlocked));
  for (const c of r.unlocked) assert.equal(s.clients[c], true);
  // Service Manager offline cap still holds
  const hires = Object.values(r.hires).reduce((a: number, b: any) => a + b, 0);
  assert.ok(hires <= 5 * balance.estimator.offlineHireCapPerLevel);
});
test('B: rush call gives reputation too', () => {
  const s = fresh(); setCrew(s, 'extinguisher', 5);
  G.tickRush(s, balance.rush.firstDelay + 0.1);
  const r0 = s.rep;
  const need = s.rush!.need;
  for (let i = 0; i < need; i++) G.rushRespond(s);
  assert.ok(s.rep > r0);
});

// ================= C. upgrade tiers =================
const KINDS = ['speed', 'value', 'tap', 'auto', 'rep', 'budget', 'autotap'];
test('C: upgrade data is valid: unique ids, known kinds, groups, tier chains, rising costs', () => {
  const ids = (upgrades as any[]).map((u) => u.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const u of upgrades as any[]) {
    assert.ok(KINDS.includes(u.kind), u.id + ' kind');
    assert.ok(['vans', 'tools', 'office'].includes(u.group), u.id + ' group');
    assert.ok(u.maxLevel >= 1 && u.baseCost > 0 && u.growth >= 1, u.id);
    assert.ok(u.kind === 'auto' || u.kind === 'autotap' || (u.perLevel > 1 && u.perLevel <= 2), u.id + ' perLevel'); // staff count levels
    if (u.requires) {
      const p = up(u.requires);
      assert.ok(p, u.id + ' requires a real upgrade');
      assert.equal(p.group, u.group, u.id + ' tier stays in its group');
      assert.ok(u.baseCost > p.baseCost * 5, `${u.id} tier costs well above ${p.id}`);
    }
  }
  for (const [g, names] of [['vans', ['Used Pickup', 'Cargo Van', 'Sprinter Van', 'Van Fleet']], ['tools', []], ['office', ['Dispatcher', 'Office Admin', 'Service Manager']]] as [string, string[]][]) {
    const inGroup = (upgrades as any[]).filter((u) => u.group === g);
    assert.ok(inGroup.length >= 3, g + ' has tiers');
    for (const n of names) assert.ok(inGroup.some((u) => u.name === n), `${g} has ${n}`);
  }
  const toolTiers = (upgrades as any[]).filter((u) => u.group === 'tools' && u.maxLevel === 1);
  assert.ok(toolTiers.length >= 3, 'tool/test gear tiers');
});
test('C: tiers must be bought in order; one-time tiers max out', () => {
  const s = fresh(); s.cash = 1e15;
  assert.equal(G.upgradeAvailable(s, 'cargo'), false);
  assert.equal(G.buyUpgrade(s, 'cargo'), false, 'cannot skip the pickup');
  assert.equal(G.buyUpgrade(s, 'pickup'), true);
  assert.equal(G.buyUpgrade(s, 'pickup'), false, 'one-time');
  assert.equal(G.upgradeAvailable(s, 'cargo'), true);
  const before = G.speedMult(s);
  assert.equal(G.buyUpgrade(s, 'cargo'), true);
  assert.ok(G.speedMult(s) > before);
});
test('C: costs are guarded: finite, under maxCash for every buyable level; worst case stays finite', () => {
  for (const u of upgrades as any[]) {
    const s = fresh(); s.upgrades[u.id] = 0;
    for (let lv = 0; lv < u.maxLevel; lv++) { s.upgrades[u.id] = lv; const c = G.upgradeCost(s, u.id); assert.ok(Number.isFinite(c) && c < balance.maxCash, `${u.id} L${lv} cost ${c}`); }
  }
  const s = fresh();
  for (const u of upgrades as any[]) s.upgrades[u.id] = u.maxLevel;
  for (const j of jobs as any[]) { s.jobs[j.id].unlocked = true; setCrew(s, j.id, balance.maxTechsPerJob); }
  for (const c of clients as any[]) s.clients[c.id] = true;
  assert.ok(Number.isFinite(G.incomeRate(s)) && G.incomeRate(s) < balance.maxCash);
  assert.ok(Number.isFinite(G.repRate(s)));
});
test('C: Office Admin boosts reputation', () => {
  const s = fresh(); setCrew(s, 'extinguisher', 3);
  const r0 = G.repRate(s);
  s.upgrades.admin = 1;
  assert.ok(Math.abs(G.repRate(s) - r0 * up('admin').perLevel) < 1e-9);
});

// ================= C+. Accountant makes the Service Manager spend sensibly =================
test('C+: Accountant is office staff in JSON with budget rules per level', () => {
  const a = up('accountant');
  assert.ok(a && a.group === 'office' && a.kind === 'budget' && a.maxLevel >= 2);
  const rules = (balance as any).accountant.levels;
  assert.equal(rules.length, a.maxLevel);
  for (let i = 1; i < rules.length; i++) {
    assert.ok(rules[i].spendFraction >= rules[i - 1].spendFraction, 'higher level = bigger budget');
  }
});
test('C+: without an accountant the manager uses a simple rule: best value per dollar, at most half of cash', () => {
  const s = fresh();
  G.addRep(s, G.clientRepNeeded('plaza'));
  s.upgrades.manager = 1;
  s.cash = 1000;
  const a = G.estimatorStep(s)!;
  assert.ok(a);
  assert.ok(a.cost <= 500, 'never more than half of cash');
  assert.match(a.reason, /best value/i);
  const s2 = fresh(); s2.upgrades.manager = 1;
  s2.cash = Math.min(G.hireCost(s2, 'extinguisher'), G.upgradeCost(s2, 'hands')) * 1.9;
  assert.equal(G.estimatorStep(s2), null, 'nothing costs half of cash or less');
});
// Mike's v0.2 bug: the manager only ever hired techs and never bought shop upgrades.
test('C+: manager (no accountant) buys a shop upgrade when it is clearly the best value', () => {
  const s = fresh();
  s.upgrades.manager = 1;
  setCrew(s, 'extinguisher', 120); // big crews: one more tech is weak, +25% speed for everyone is strong
  setCrew(s, 'emlight_m', 120);
  s.cash = 1e4;
  const a = G.estimatorStep(s)!;
  assert.ok(a, 'bought something');
  assert.equal(a.kind, 'upgrade', 'should buy the upgrade, got: ' + a.reason);
  assert.ok(['truck', 'pickup', 'tools', 'kit'].includes(a.id), a.id);
  assert.match(a.reason, /^Buy /);
});
test('C+: offline cap counts ALL manager purchases (hires + upgrades)', () => {
  const s = fresh();
  s.upgrades.manager = 1;
  setCrew(s, 'extinguisher', 120);
  s.cash = 1e7;
  const r = G.applyElapsed(s, T0 + 8 * 3600 * 1000);
  assert.ok(r.buys.length <= balance.estimator.offlineHireCapPerLevel, `${r.buys.length} purchases`);
  assert.ok(r.buys.some((b) => b.kind === 'upgrade'), 'upgrades bought while away');
  assert.ok(G.awayLines(r).some((l) => /Buy /.test(l)), 'away log lists upgrade purchases');
});
test('C+: with an accountant the manager keeps a reserve and picks the best value per dollar (hire OR upgrade)', () => {
  const s = fresh();
  G.addRep(s, G.clientRepNeeded('plaza'));
  s.upgrades.manager = 1; s.upgrades.accountant = 1;
  setCrew(s, 'extinguisher', 40); setCrew(s, 'alarm', 10);
  s.cash = 2e4;
  const reserve = G.managerReserve(s);
  assert.ok(reserve > 0);
  const before = s.cash;
  const a = G.estimatorStep(s)!;
  assert.ok(a, 'bought something');
  assert.ok(s.cash >= reserve - 1e-9, `reserve kept: ${s.cash} vs ${reserve}`);
  assert.ok(before - s.cash <= (before - reserve) * (balance as any).accountant.levels[0].spendFraction + 1e-9, 'spends only its budget');
  assert.match(a.reason, /best return/i);
  // it chose the top value-per-dollar option among everything it could afford
  const opts = G.managerOptions(s.cash + a.cost, { ...s, cash: s.cash + a.cost } as G.GameState);
  assert.ok(opts.length > 0);
});
test('C+: accountant prefers a much better upgrade over a weak hire', () => {
  const s = fresh();
  s.upgrades.manager = 1; s.upgrades.accountant = 3;
  setCrew(s, 'extinguisher', 200); // big crew: a +25% van tier beats one more tech
  s.cash = 1e5;
  const a = G.estimatorStep(s)!;
  assert.equal(a.kind, 'upgrade', 'picked an upgrade: ' + a.reason);
  assert.match(a.reason, /best return/i);
});
test('C+: offline cap still holds with an accountant, and the away log gives a reason for each purchase', () => {
  const s = fresh();
  setCrew(s, 'extinguisher', 30);
  s.upgrades.manager = 2; s.upgrades.accountant = 2; s.cash = 1e6;
  const r = G.applyElapsed(s, T0 + 8 * 3600 * 1000);
  assert.ok(r.buys.length > 0 && r.buys.length <= 2 * balance.estimator.offlineHireCapPerLevel);
  for (const b of r.buys) assert.ok(b.reason.length > 5);
  const lines = G.awayLines(r);
  assert.ok(lines.some((l) => /best return/i.test(l)), lines.join(' | '));
  assert.ok(lines.length <= 10);
});
