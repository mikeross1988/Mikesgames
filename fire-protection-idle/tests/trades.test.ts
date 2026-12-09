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

test('jobs: kept ids for old saves, new emergency-lighting and repair jobs, pixel-art icons (real gear)', () => {
  const ids = G.JOBS.map((j) => j.id);
  for (const id of ['extinguisher', 'alarm', 'annual', 'sprinkler', 'nfpa25q', 'nfpa25a', 'pump', 'emlight_m', 'emlight_a', 'repairs']) assert.ok(ids.includes(id), id);
  for (const j of G.JOBS) assert.ok(ICONS[j.icon], `${j.id} icon ${j.icon} is pixel art`);
  assert.equal(G.jobDef('sprinkler')!.icon, 'icon_sprinkler');
  assert.equal(G.jobDef('pump')!.icon, 'icon_pump');
  for (let i = 1; i < G.JOBS.length; i++) assert.ok(G.JOBS[i].rep > G.JOBS[i - 1].rep, 'reputation per job rises down the board');
});

test('clients: each lists the services it buys; every job is bought by someone; each client brings one new job, in order', () => {
  const seen = new Set<string>();
  for (const c of G.CLIENTS) {
    assert.ok(c.services.length >= 2, c.id + ' buys several services');
    for (const id of c.services) assert.ok(G.jobDef(id), `${c.id} service ${id} is a job`);
    const fresh = c.services.filter((id) => !seen.has(id));
    assert.ok(fresh.length >= 1, c.id + ' brings a new job type');
    for (const id of fresh) assert.equal(G.jobDef(id)!.client, c.id, `${id} home client is ${c.id}`);
    fresh.forEach((id) => seen.add(id));
  }
  assert.equal(seen.size, G.JOBS.length);
  assert.deepEqual(G.clientDef('corner')!.services.sort(), ['emlight_m', 'extinguisher']);
});

test('a job opens when any open client buys it; more clients buying it pay a bonus', () => {
  const s = G.newGame(T0, 3);
  assert.equal(s.jobs.extinguisher.unlocked, true);
  assert.equal(s.jobs.emlight_m.unlocked, true);
  assert.equal(s.jobs.alarm.unlocked, false);
  const r1 = G.jobRatePerTech(s, 'extinguisher');
  G.addRep(s, G.clientDef('plaza')!.rep);
  assert.equal(s.jobs.alarm.unlocked, true);
  assert.equal(s.jobs.repairs.unlocked, true);
  assert.equal(G.jobClients(s, 'extinguisher'), 2);
  const plazaMult = G.clientDef('plaza')!.effect!.mult;
  assert.ok(G.jobRatePerTech(s, 'extinguisher') / r1 > plazaMult * 1.05, 'a second client buying extinguisher work pays more');
});

test('old v3 save (7 jobs, no new ids) loads: new jobs open by the clients it already has', () => {
  const raw = { v: 3, cash: 5e9, rep: 2e8, totalEarned: 1e10, lastSeen: T0, rng: 9, upgrades: { manager: 2 },
    clients: { corner: true, plaza: true, school: true, office: true, factory: true, hospital: true },
    jobs: { extinguisher: { unlocked: true, techs: 400, out: 400 }, alarm: { unlocked: true, techs: 300, out: 290 } } };
  const { ok, state } = deserialize(JSON.stringify(raw), T0);
  assert.ok(ok);
  assert.equal(state.jobs.extinguisher.techs, 400);
  assert.equal(state.jobs.emlight_a.unlocked, true);
  assert.equal(state.jobs.repairs.techs, 0);
  assert.equal(state.jobs.pump.unlocked, false);
});

test('GC projects: data is real one-off work (S537 verification lives here now)', () => {
  assert.ok(projects.length >= 5);
  assert.ok(projects.some((p: any) => /S537/.test(p.name) && p.trade === 'fa'));
  for (const p of projects as any[]) {
    assert.ok(['ext', 'fa', 'spr', 'elec'].includes(p.trade), p.id);
    assert.ok(p.techs >= 1 && p.seconds > 0 && p.payIncomeSeconds > 0 && G.clientDef(p.client), p.id);
    assert.ok(p.gc && p.pitch, p.id + ' has a GC and a pitch line');
  }
});

test('GC projects: offer appears, accept ties up techs of that trade, pays a lump sum + rep when done, techs return', () => {
  const s = G.newGame(T0, 5);
  G.addRep(s, G.clientDef('school')!.rep);
  setCrew(s, 'alarm', 6); setCrew(s, 'annual', 2); setCrew(s, 'extinguisher', 3);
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
  assert.equal(s.jobs.alarm.techs + s.jobs.annual.techs, 8, 'nobody lost');
  void need;
});

test('GC projects: not enough techs of that trade = cannot accept, nothing changes; decline schedules the next', () => {
  const s = G.newGame(T0, 6);
  setCrew(s, 'extinguisher', 1);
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
  setCrew(s, 'alarm', 5);
  s.gcOffer = P.makeOffer(s, (projects as any[]).find((p) => p.trade === 'fa' && p.client === 'plaza').id);
  P.acceptProject(s);
  const l = deserialize(serialize(s), T0).state;
  assert.equal(l.jobs.alarm.techs, 5);
  assert.equal(l.gc, null);
  assert.ok(G.incomeRate(l) > 0);
});
