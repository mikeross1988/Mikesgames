// Mike (Dec 9, 2:18 PM): the auto-manager hires up to 2 electricians once it can afford them, and uses them for GC projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as P from '../src/logic/projects.ts';
import * as L from '../src/logic/loop.ts';

const MON = new Date(2026, 11, 7, 9).getTime();
function shop(cash: number) {
  const s = G.newGame(MON, 4); s.tutorial = -1; s.upgrades.manager = 1;
  s.clients.plaza = true; s.clients.school = true; s.clients.office = true;
  s.cash = cash;
  return s;
}

test('manager hires an electrician when it can afford one and there are none', () => {
  const s = shop(1e6);
  assert.equal(s.jobs.elec.techs, 0);
  let hired = false;
  for (let i = 0; i < 20 && !hired; i++) { s.managerWait = 999; const b = G.estimatorStep(s); if (b && b.kind === 'hire' && b.id === 'elec') hired = true; }
  assert.ok(hired, 'the manager hired an electrician');
  assert.ok(s.jobs.elec.techs >= 1);
});

test('manager stops at 2 electricians', () => {
  const s = shop(1e6);
  for (let i = 0; i < 300; i++) { s.cash = Math.max(s.cash, 1e12); s.managerWait = 999; G.estimatorStep(s); }
  assert.equal(s.jobs.elec.techs, 2);
});

test('manager does not hire an electrician it cannot afford (its usual per-purchase budget)', () => {
  const c = G.hireCost(shop(0), 'elec');
  const s = shop(c * 2 - 2); // half of cash (the budget) is just under the electrician price
  for (let i = 0; i < 5; i++) { G.estimatorStep(s); }
  assert.equal(s.jobs.elec.techs, 0);
  // same shop, but the other trades are full and trained: with the budget just covering the electrician, he is hired
  const t = shop(c * 2 + 2);
  for (const j of G.JOBS) if (j.id !== 'elec') { const st = t.jobs[j.id]; st.techs = st.out = G.crewCap(t, j.id); if (G.hasLadder(j.id)) { st.sen = st.techs; st.cred = 0; } }
  const b = G.estimatorStep(t);
  assert.ok(b && b.kind === 'hire' && b.id === 'elec', 'affordable within the budget: hired ' + JSON.stringify(b));
});

test('electrician hires do not block the other trades: other hires still come first', () => {
  const s = shop(1e6);
  s.managerWait = 999;
  const b = G.estimatorStep(s)!;
  assert.ok(b && b.kind === 'hire' && b.id !== 'elec', 'first buy is another trade: ' + JSON.stringify(b));
});

test('GC projects that need electricians get staffed and progress with manager-hired electricians', () => {
  const s = shop(1e6);
  for (let i = 0; i < 60 && s.jobs.elec.techs < 2; i++) { s.cash = Math.max(s.cash, 1e6); s.managerWait = 999; G.estimatorStep(s); }
  assert.equal(s.jobs.elec.techs, 2, 'manager hired 2 electricians');
  s.gcOffer = P.makeOffer(s, 'emlight_retrofit'); // needs 2 electricians
  assert.equal(P.canAccept(s), true);
  let t = s.lastSeen;
  t += 1000; L.frame(s, t);
  assert.ok(s.gc, 'the manager took the electrician project');
  const left0 = s.gc!.left;
  for (let i = 0; i < 5; i++) { t += 1000; L.frame(s, t); }
  assert.ok(s.gc && s.gc.left < left0, 'the project is progressing');
  const cash0 = s.cash;
  for (let i = 0; i < 200 && s.gc; i++) { t += 1000; L.frame(s, t); }
  assert.equal(s.gc, null, 'project finished');
  assert.ok(s.stats.gcDone >= 1 && s.cash > cash0);
});

test('without a manager, GC offers are still the player\'s call', () => {
  const s = shop(1e6); s.upgrades.manager = 0; s.jobs.elec.techs = 2;
  s.gcOffer = P.makeOffer(s, 'emlight_retrofit');
  let t = s.lastSeen; t += 1000; L.frame(s, t);
  assert.equal(s.gc, null);
  assert.ok(s.gcOffer);
});
