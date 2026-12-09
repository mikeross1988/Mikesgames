// v0.4 batch 2: the 4 trades, client-based jobs (clients list the services they buy), GC projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as P from '../src/logic/projects.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import { ICONS } from '../src/render/isoart.ts';
import trades from '../src/data/trades.json' with { type: 'json' };
import projects from '../src/data/projects.json' with { type: 'json' };
import { setCrew } from './helpers.ts';
const T0 = Date.UTC(2026, 11, 7, 15);

test('trades: the 4 real trades with honest credentials (no invented licence)', () => {
  const by = Object.fromEntries(trades.map((t: any) => [t.id, t]));
  assert.equal(by.ext.cred, 'NFPA 10 trained tech, ULC-listed service agency');
  assert.match(by.fa.cred, /CFAA/);
  assert.match(by.spr.cred, /427A/);
  assert.match(by.elec.cred, /309A/);
  assert.doesNotMatch(by.ext.cred, /licen[cs]e/i);
  for (const j of G.JOBS) assert.ok(by[j.trade], j.id + ' has a known trade');
  for (const id of ['ext', 'fa', 'spr', 'elec']) assert.ok(G.JOBS.some((j) => j.trade === id), id + ' has jobs');
});

// ---- v0.5 (Mike, Dec 9): the main screen is the four TRADES; hire by trade; ranks; clients feed work to the trade ----
test('v0.5: the board is the 4 trade crews (not a list of jobs), each with pixel-art icons and 3 ranks', () => {
  assert.deepEqual(G.JOBS.map((j) => j.id), ['ext', 'fa', 'spr', 'elec']);
  for (const j of G.JOBS) assert.ok(ICONS[j.icon], `${j.id} icon ${j.icon} is pixel art`);
  const by = Object.fromEntries(trades.map((t: any) => [t.id, t]));
  assert.match(by.fa.ranks[1], /CFAA/); assert.match(by.spr.ranks[1], /427A/); assert.match(by.elec.ranks[1], /309A/); assert.equal(by.ext.ranks, undefined, 'v0.6: extinguisher techs have no ranks');
  for (const t of (trades as any[]).filter((x) => x.id !== 'ext')) { assert.equal(t.ranks.length, 3); assert.match(t.ranks[0], /Apprentice/); assert.match(t.ranks[2], /Senior/); }
});

test('v0.5: work types sit in the right trade (Mike\'s Dec 5 lists); emergency lighting INSPECTIONS are fire alarm work', () => {
  const crewOf = (id: string) => G.workDef(id)!.crew;
  for (const id of ['fa_emlight', 'fa_emlight_a', 'fa_annual', 'fa_quarterly', 'fa_trouble', 'fa_repairs']) assert.equal(crewOf(id), 'fa', id);
  for (const id of ['spr_insp', 'spr_q', 'spr_a', 'spr_flow', 'spr_pump']) assert.equal(crewOf(id), 'spr', id);
  for (const id of ['ext_monthly', 'ext_annual', 'ext_recharge']) assert.equal(crewOf(id), 'ext', id);
  assert.equal(G.crewWork('elec').length, 0, 'electricians only do installs on GC projects');
  assert.ok(G.WORK.every((w) => w.minRank >= 0 && w.minRank <= 2 && w.value > 0 && w.seconds > 0));
  assert.equal(G.workDef('fa_annual')!.minRank, 1, 'S536 annual needs a CFAA tech');
  assert.equal(G.workDef('spr_pump')!.minRank, 2, 'fire pumps need a senior');
  for (const w of G.WORK) assert.ok(G.CLIENTS.some((c) => c.services.includes(w.id)), w.id + ' is bought by a client');
});

test('v0.5: clients feed work to the matching trade; more clients buying the same work pay a bonus', () => {
  const s = G.newGame(T0, 3);
  for (const c of G.CLIENTS) for (const id of c.services) assert.ok(G.workDef(id), `${c.id} service ${id} is a work type`);
  setCrew(s, 'ext', 1);
  const r1 = G.jobRatePerTech(s, 'ext');
  G.addRep(s, G.clientDef('plaza')!.rep);
  assert.equal(G.jobClients(s, 'ext_monthly'), 2);
  assert.ok(G.jobRatePerTech(s, 'ext') > r1 * 1.05 * 1.1, 'a second client buying monthlies pays more');
  assert.equal(G.fedWork(s, 'spr').length, 0);
  G.addRep(s, G.clientDef('office')!.rep);
  assert.ok(G.fedWork(s, 'spr').length > 0, 'Office Tower brings the sprinkler trade its first work');
});

test('v0.5: hire by trade (apprentice), train to credentialed then senior; ranks bill more and unlock bigger work', () => {
  const s = G.newGame(T0, 4);
  G.addRep(s, G.clientDef('school')!.rep); // brings fa_annual (needs a CFAA tech)
  s.cash = 1e9;
  assert.equal(G.trainCost(s, 'fa', 1), Infinity, 'nobody to train yet');
  assert.ok(G.hire(s, 'fa')); G.dispatch(s, 'fa');
  assert.deepEqual(G.rankCounts(s, 'fa'), [1, 0, 0]);
  const app = G.jobRate(s, 'fa');
  assert.equal(G.trainCost(s, 'fa', 2), Infinity, 'senior needs a credentialed tech first');
  assert.ok(G.train(s, 'fa', 1));
  assert.deepEqual(G.rankCounts(s, 'fa'), [0, 1, 0]);
  const cred = G.jobRate(s, 'fa');
  assert.ok(cred > app * 2, 'CFAA tech: 2x rate AND the S536 annuals');
  assert.ok(G.workRate(s, 'fa', 1) > G.workRate(s, 'fa', 0));
  assert.ok(G.train(s, 'fa', 2));
  assert.deepEqual(G.rankCounts(s, 'fa'), [0, 0, 1]);
  assert.ok(G.jobRate(s, 'fa') > cred);
  G.hire(s, 'fa'); G.hire(s, 'fa'); const c1 = G.trainCost(s, 'fa', 1); G.train(s, 'fa', 1); assert.ok(G.trainCost(s, 'fa', 1) > c1, 'each course costs more');
  s.cash = 0; assert.equal(G.train(s, 'fa', 1), false, 'no cash, no course');
});

test('v0.5: the best techs go out first; a tech pulled to Mike\'s call comes off the apprentices', () => {
  const s = G.newGame(T0, 5);
  s.jobs.fa.techs = 5; s.jobs.fa.cred = 2; s.jobs.fa.sen = 1; s.jobs.fa.out = 3;
  assert.deepEqual(G.workingByRank(s, 'fa'), [0, 2, 1]);
  s.jobs.fa.out = 5;
  s.mike = { pulledJob: 'fa' } as any;
  assert.deepEqual(G.workingByRank(s, 'fa'), [1, 2, 1]);
});

test('v0.5: old saves migrate into trades (techs summed, credential-work techs come over credentialed)', () => {
  const raw = { v: 3, cash: 5e9, rep: 2e8, totalEarned: 1e10, lastSeen: T0, rng: 9, upgrades: { manager: 2 },
    clients: { corner: true, plaza: true, school: true, office: true, factory: true, hospital: true },
    jobs: { extinguisher: { unlocked: true, techs: 400, out: 400 }, alarm: { unlocked: true, techs: 300, out: 290 }, annual: { unlocked: true, techs: 20, out: 20 }, pump: { unlocked: true, techs: 3, out: 3 }, sprinkler: { unlocked: true, techs: 10, out: 5 } } };
  const { ok, state } = deserialize(JSON.stringify(raw), T0);
  assert.ok(ok);
  // v0.6.0 final: fitted to the crew cap; the old senior pump techs stay senior
  for (const id of ['ext', 'fa', 'spr']) assert.equal(state.jobs[id].techs, G.crewCap(state, id), id);
  assert.ok(state.jobs.spr.sen >= 3, 'pump techs stay senior');
  assert.ok(state.jobs.fa.cred + state.jobs.fa.sen > 0);
  assert.equal(state.jobs.elec.techs, 0);
  const again = deserialize(serialize(state), T0).state;
  assert.deepEqual(again.jobs, state.jobs, 'v5 round-trips');
});

test('GC projects: data is real one-off work (S537 verification lives here now)', () => {
  assert.ok(projects.length >= 5);
  assert.ok(projects.some((p: any) => /S537/.test(p.name) && p.trade === 'fa'));
  // Ontario (Mike confirmed): the electrician installs or relocates the panel with the GC; a CFAA FA tech verifies it (S537)
  const panel = (projects as any[]).filter((p) => /panel/i.test(p.name));
  assert.ok(panel.length >= 2);
  for (const p of panel) { assert.ok(p.crew.elec >= 1 && p.crew.fa >= 1, p.id + ' needs electricians AND a fire alarm tech'); assert.match(p.pitch, /electrician/i); assert.match(p.pitch, /S537/); }
  for (const p of projects as any[]) {
    assert.ok(['ext', 'fa', 'spr', 'elec'].includes(p.trade), p.id);
    assert.ok(p.techs >= 1 && p.seconds > 0 && p.payIncomeSeconds > 0 && G.clientDef(p.client), p.id);
    assert.ok(p.gc && p.pitch, p.id + ' has a GC and a pitch line');
  }
});

test('GC projects: offer appears, accept ties up techs of that trade, pays a lump sum + rep when done, techs return', () => {
  const s = G.newGame(T0, 5);
  G.addRep(s, G.clientDef('school')!.rep);
  setCrew(s, 'fa', 8); setCrew(s, 'ext', 3);
  s.gcIn = 0.5;
  P.tickProjects(s, 1);
  assert.ok(s.gcOffer, 'an offer arrived');
  // force a fire-alarm project for a known check
  s.gcOffer = P.makeOffer(s, (projects as any[]).find((p) => p.trade === 'fa' && p.client === 'plaza').id);
  const need = s.gcOffer!.techs;
  const before = G.incomeRate(s);
  assert.equal(P.acceptProject(s), true);
  assert.equal(s.gcOffer, null);
  assert.ok(s.gc);
  assert.ok(G.incomeRate(s) < before, 'pulled techs stop earning on their jobs');
  assert.equal(P.acceptProject(s), false, 'no double accept');
  const cash0 = s.cash, rep0 = s.rep;
  const r = P.tickProjects(s, s.gc!.left + 0.1);
  assert.ok(r.done && r.done.pay > 0);
  assert.equal(s.gc, null);
  assert.ok(s.cash > cash0 && s.rep > rep0);
  assert.ok(Math.abs(G.incomeRate(s) - before) / before < 1e-9, 'techs back on their jobs');
  assert.equal(s.jobs.fa.techs, 8, 'nobody lost');
  void need;
});

test('GC projects: not enough techs of that trade = cannot accept, nothing changes; decline schedules the next', () => {
  const s = G.newGame(T0, 6);
  setCrew(s, 'ext', 1);
  s.gcOffer = P.makeOffer(s, (projects as any[]).find((p) => p.trade === 'ext').id);
  s.gcOffer!.techs = 3;
  const snap = JSON.stringify(s.jobs);
  assert.equal(P.canAccept(s), false);
  assert.equal(P.acceptProject(s), false);
  assert.equal(JSON.stringify(s.jobs), snap);
  P.declineProject(s);
  assert.equal(s.gcOffer, null);
  assert.ok(s.gcIn > 0);
  // offers expire on their own
  s.gcOffer = P.makeOffer(s, (projects as any[])[0].id);
  P.tickProjects(s, 1000);
  assert.equal(s.gcOffer, null);
});

test('GC project in progress survives a save: techs come back as idle, no money lost', () => {
  const s = G.newGame(T0, 7);
  G.addRep(s, G.clientDef('plaza')!.rep);
  setCrew(s, 'fa', 4); // the starting crew cap
  s.gcOffer = P.makeOffer(s, (projects as any[]).find((p) => p.trade === 'fa' && p.client === 'plaza').id);
  P.acceptProject(s);
  const l = deserialize(serialize(s), T0).state;
  assert.equal(l.jobs.fa.techs, 4);
  assert.equal(l.gc, null);
  assert.ok(G.incomeRate(l) > 0);
});
