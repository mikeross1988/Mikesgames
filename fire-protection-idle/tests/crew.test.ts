// v0.6.0 final batch (Mike): ladder trades are a small crew of real people you train up, not 500 fitters.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as S from '../src/logic/save.ts';
import balance from '../src/data/balance.json' with { type: 'json' };
import crew from '../src/data/crew.json' with { type: 'json' };

const MON = new Date(2026, 11, 7, 9).getTime();
const VANS = ['pickup', 'cargo', 'sprinter', 'fleet'];
const rich = (seed = 1) => { const s = G.newGame(MON, seed); s.cash = 1e15; s.tutorial = -1; return s; };

test('crew cap: ladder trades start at 4 and grow to 12 with the van tiers; extinguisher 25 -> 45', () => {
  const s = rich();
  assert.equal(balance.crew.ladder.base, 4); assert.equal(balance.crew.ext.base, 25);
  for (const id of ['fa', 'spr', 'elec']) assert.equal(G.crewCap(s, id), 4, id);
  assert.equal(G.crewCap(s, 'ext'), 25);
  for (const v of VANS) s.upgrades[v] = 1;
  for (const id of ['fa', 'spr', 'elec']) assert.equal(G.crewCap(s, id), 12, id);
  assert.equal(G.crewCap(s, 'ext'), 45);
});
test('hiring stops at the cap (no price, no NaN) and always brings in an apprentice', () => {
  const s = rich();
  for (let i = 0; i < 4; i++) { const before = G.rankCounts(s, 'spr')[0]; assert.ok(G.hire(s, 'spr')); assert.equal(G.rankCounts(s, 'spr')[0], before + 1, 'new hire is an apprentice'); G.train(s, 'spr', 1); }
  assert.equal(s.jobs.spr.techs, 4);
  assert.equal(G.hireCost(s, 'spr'), Infinity);
  assert.equal(G.hire(s, 'spr'), false);
  assert.equal(s.jobs.spr.techs, 4);
  s.upgrades.pickup = 1;
  assert.ok(Number.isFinite(G.hireCost(s, 'spr')));
});
test('each ladder tech is a named person with a rank; names are unique in a trade and stable', () => {
  const s = rich();
  for (let i = 0; i < 4; i++) G.hire(s, 'spr');
  const p = G.people(s, 'spr');
  assert.equal(p.length, 4);
  assert.equal(new Set(p.map((x) => x.name)).size, 4);
  assert.ok(p.every((x) => crew.names.includes(x.name)));
  assert.equal(p[0].label, `${p[0].name} · Apprentice`);
  assert.deepEqual(G.people(s, 'spr').map((x) => x.name), p.map((x) => x.name), 'stable');
  assert.notDeepEqual(G.people(s, 'fa').map((x) => x.name), p.map((x) => x.name).slice(0, 0).concat(['x']), 'smoke');
  assert.deepEqual(G.people(s, 'ext'), [], 'extinguisher techs are a plain count');
});
test('Train upgrades a specific person; the next in line (longest-serving) by default', () => {
  const s = rich();
  for (let i = 0; i < 4; i++) G.hire(s, 'spr');
  assert.ok(G.train(s, 'spr', 1));
  assert.deepEqual(G.people(s, 'spr').map((x) => x.rank), [1, 0, 0, 0], 'first hire goes first');
  assert.ok(G.train(s, 'spr', 1, 3));
  assert.deepEqual(G.people(s, 'spr').map((x) => x.rank), [1, 0, 0, 1], 'picked person');
  assert.ok(G.train(s, 'spr', 2, 3));
  assert.deepEqual(G.people(s, 'spr').map((x) => x.rank), [1, 0, 0, 2]);
  assert.equal(G.train(s, 'spr', 2, 1), true, 'an apprentice cannot skip to senior: falls back to the next licensed in line');
  assert.deepEqual(G.people(s, 'spr').map((x) => x.rank), [2, 0, 0, 2]);
  assert.deepEqual(G.rankCounts(s, 'spr'), [2, 0, 2]);
  assert.equal(G.people(s, 'spr')[3].label, `${G.people(s, 'spr')[3].name} · ${G.rankName('spr', 2)}`);
});
test('a promotion gets a short line naming the person, from JSON, trade-filtered', () => {
  const s = rich();
  G.hire(s, 'fa'); G.hire(s, 'fa');
  const who = G.people(s, 'fa')[0];
  G.train(s, 'fa', 1);
  const line = G.promoLine(s, 'fa', 0);
  assert.ok(line.includes(who.name) && line.includes('CFAA Tech'), line);
  assert.ok(crew.promo[1].length >= 3 && crew.promo[2].length >= 3);
  for (let i = 0; i < 40; i++) assert.ok(G.lineOk(s, G.promoLine(s, 'fa', 0).replace(/CFAA Tech|Senior CFAA Tech/g, '')), 'template passes the trade filter');
});
test('ranks drive income: a senior bills 4-6x an apprentice; training price is set by rank, not by headcount', () => {
  const M = balance.ranks.mult;
  assert.ok(M[2] / M[0] >= 4 && M[2] / M[0] <= 6, 'senior x' + M[2]);
  const s = rich();
  G.hire(s, 'fa');
  const c1 = G.trainCost(s, 'fa', 1);
  G.hire(s, 'fa'); G.hire(s, 'fa');
  assert.equal(G.trainCost(s, 'fa', 1), c1, 'hiring more apprentices does not raise the course price');
  G.train(s, 'fa', 1);
  assert.ok(G.trainCost(s, 'fa', 2) > c1, 'the senior course costs more than the licence');
});

function bigSave(withVans: boolean) {
  const s = G.newGame(MON, 3); s.tutorial = -1;
  for (const c of G.CLIENTS) s.clients[c.id] = true;
  if (withVans) for (const v of VANS) s.upgrades[v] = 1;
  s.upgrades.tools = 18; s.upgrades.truck = 20;
  s.jobs.ext.techs = 55; s.jobs.ext.out = 55;
  s.jobs.fa.techs = 310; s.jobs.fa.out = 300; s.jobs.fa.cred = 120; s.jobs.fa.sen = 40;
  s.jobs.spr.techs = 160; s.jobs.spr.out = 155; s.jobs.spr.cred = 60; s.jobs.spr.sen = 5;
  s.jobs.elec.techs = 3; s.jobs.elec.out = 0;
  return s;
}
test('migration: crews over the cap become ranks or a crew bonus; nobody loses income; no NaN or unpayable price', () => {
  for (const vans of [true, false]) {
    const old = bigSave(vans);
    const want = G.incomeRate(old), wantRep = G.repRate(old);
    const raw = JSON.parse(S.serialize(old)); delete raw.jobs.fa.rk; delete raw.jobs.spr.rk;
    const s = S.deserialize(JSON.stringify(raw), MON).state;
    for (const j of G.JOBS) {
      const st = s.jobs[j.id];
      assert.ok(st.techs <= G.crewCap(s, j.id), `${j.id} ${st.techs} <= cap ${G.crewCap(s, j.id)}`);
      assert.ok(st.out <= st.techs && st.out >= 0);
      const hc = G.hireCost(s, j.id); assert.ok(hc === Infinity || (Number.isFinite(hc) && hc > 0), j.id + ' hire ' + hc);
      for (const r of [1, 2]) { const tc = G.trainCost(s, j.id, r); assert.ok(tc === Infinity || Number.isFinite(tc), `${j.id} train ${tc}`); }
      if (G.hasLadder(j.id)) assert.equal(G.people(s, j.id).length, st.techs);
    }
    const got = G.incomeRate(s);
    assert.ok(Number.isFinite(got) && got >= want * 0.999, `vans ${vans}: income ${got} vs ${want}`);
    assert.ok(G.repRate(s) >= wantRep * 0.999, 'reputation kept');
    assert.ok(G.rankCounts(s, 'fa')[2] > 0, 'excess became seniors');
    const again = S.deserialize(S.serialize(s), MON).state;
    assert.ok(Math.abs(G.incomeRate(again) - got) <= got * 1e-9, 'stable on re-save');
  }
});
test('manager hires up to the cap, then trains, then moves on to upgrades (never stalls at the cap)', () => {
  const s = G.newGame(MON, 4); s.tutorial = -1; s.upgrades.manager = 5;
  s.clients.plaza = true; s.clients.school = true; s.clients.office = true;
  s.cash = 5e5;
  const kinds = new Set<string>();
  for (let i = 0; i < 4000; i++) {
    s.cash += 2e3 + i * i * 20; s.managerWait = 999;
    const b = G.estimatorStep(s);
    if (b) kinds.add(b.kind);
    for (const j of G.JOBS) assert.ok(s.jobs[j.id].techs <= G.crewCap(s, j.id), 'never past the cap');
  }
  assert.ok(kinds.has('hire') && kinds.has('train') && kinds.has('upgrade'), [...kinds].join());
  assert.equal(s.jobs.fa.techs, G.crewCap(s, 'fa'), 'fire alarm crew filled to the cap');
  assert.ok(G.rankCounts(s, 'fa')[2] > 0, 'and trained seniors');
  // at the cap with everyone senior: the next buy is an upgrade, not nothing
  const t = G.newGame(MON, 5); t.upgrades.manager = 5; t.clients.plaza = true; t.cash = 1e9; t.managerWait = 999;
  for (const j of G.JOBS) { const st = t.jobs[j.id]; st.techs = st.out = G.crewCap(t, j.id); if (G.hasLadder(j.id)) { st.sen = st.techs; st.cred = 0; } }
  const b = G.estimatorStep(t);
  assert.ok(b && b.kind === 'upgrade', 'moves on to upgrades: ' + JSON.stringify(b));
});
