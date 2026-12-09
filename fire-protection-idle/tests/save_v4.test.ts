// v0.4 save: version 4. Old saves (v1/v2/v3) migrate; a save like Mike's (v0.2-era, hundreds of techs, $B) is safe.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { serialize, deserialize, SAVE_VERSION } from '../src/logic/save.ts';
const T0 = new Date(2026, 11, 8, 20).getTime();

const mikeV2 = () => JSON.stringify({ v: 2, cash: 3.2e9, totalEarned: 9e10, lastSeen: T0 - 3 * 86400e3, rng: 77,
  jobs: { extinguisher: { unlocked: true, techs: 480, out: 470 }, alarm: { unlocked: true, techs: 310, out: 300 }, annual: { unlocked: true, techs: 220, out: 220 }, sprinkler: { unlocked: true, techs: 95, out: 90 }, nfpa25q: { unlocked: false, techs: 0, out: 0 } },
  upgrades: { estimator: 5, truck: 20, tools: 18, hands: 12, pickup: 1, cargo: 1, kit: 1, gauges: 1, admin: 4 },
  clients: { corner: true, plaza: true, school: true, office: true }, estClock: 12, rushIn: 30 });

test('save version is 5 (v0.5 trades)', () => assert.equal(SAVE_VERSION, 5));

test("Mike-like v0.2 save: techs, cash, upgrades kept; new systems start sane; tutorial skipped; owned items don't pop bubbles", () => {
  const { ok, state: s } = deserialize(mikeV2(), T0);
  assert.ok(ok);
  assert.equal(s.cash, 3.2e9);
  // v0.5: old job techs are summed into their trade; S536 annual techs come over as CFAA techs
  // v0.6.0 final: crews are fitted to the cap (the rest becomes ranks, then a crew bonus: crew.test.ts checks income)
  for (const id of ['ext', 'fa', 'spr']) { assert.equal(s.jobs[id].techs, G.crewCap(s, id), id); assert.equal(s.jobs[id].out, s.jobs[id].techs); assert.ok((s.jobs[id].mult || 1) >= 1); }
  assert.equal(s.jobs.fa.sen + s.jobs.fa.cred, s.jobs.fa.techs, 'the 220 CFAA techs fill the crew with licensed/seniors');
  assert.equal(s.upgrades.manager, 5, 'estimator -> manager');
  assert.equal(s.upgrades.coordinator, 0);
  assert.ok(s.rep >= G.clientDef('office')!.rep, 'rep at least what its clients need (v0.4 ladder)');
  assert.ok(G.fedWork(s, 'fa').some((w) => w.id === 'fa_emlight_a'), 'school/office feed emergency lighting inspections to Fire Alarm');
  assert.equal(s.tutorial, -1, 'returning players skip the tutorial');
  for (const id of ['truck', 'tools', 'hands', 'pickup', 'manager', 'hire:ext', 'hire:spr']) assert.ok(s.seen.includes(id), id + ' already seen');
  assert.ok(!s.seen.includes('coordinator'));
  assert.equal(s.speed, 1);
  assert.deepEqual(s.ach, []);
  const r = G.applyElapsed(s, T0 + 1000);
  assert.ok(Number.isFinite(s.cash) && s.cash >= 0 && G.incomeRate(s) > 0);
  void r;
});

test('v3 save from v0.3.5 (old rep ladder) keeps its clients and gets rep up to the new thresholds', () => {
  const raw = { v: 3, cash: 1e6, rep: 50000, totalEarned: 1e7, lastSeen: T0, rng: 3, jobs: { extinguisher: { unlocked: true, techs: 20, out: 20 } }, upgrades: {}, clients: { corner: true, plaza: true, school: true } };
  const { state: s } = deserialize(JSON.stringify(raw), T0);
  assert.equal(s.clients.school, true);
  assert.ok(s.rep >= G.clientDef('school')!.rep);
  assert.equal(s.tutorial, -1);
});

test('new game: tutorial starts at step 0; v4 round trip keeps everything new', () => {
  const s = G.newGame(T0, 9);
  assert.equal(s.tutorial, 0);
  assert.deepEqual(s.seen, []);
  s.tutorial = 3; s.seen = ['truck', 'hire:extinguisher']; s.speed = 2; s.stars = { corner: 4.5 }; s.ach = ['coffee']; s.stats.taps = 12; s.gameClock = 999; s.kyleFireAttempts = 2;
  const l = deserialize(serialize(s), T0).state;
  assert.equal(l.tutorial, 3); assert.deepEqual(l.seen, ['truck', 'hire:extinguisher']); assert.equal(l.speed, 2);
  assert.equal(l.stars.corner, 4.5); assert.deepEqual(l.ach, ['coffee']); assert.equal(l.stats.taps, 12); assert.equal(l.gameClock, 999); assert.equal(l.kyleFireAttempts, 2);
});

test('hostile save fields never produce NaN, negatives or crashes', () => {
  const bad = JSON.parse(serialize(G.newGame(T0, 1)));
  Object.assign(bad, { cash: 'lots', rep: -1, speed: 99, tutorial: 'x', seen: [1, null, 'truck', { a: 1 }], stars: { corner: 'NaN', plaza: 99 }, stats: { taps: -5, rushDone: 1e999 }, ach: 'all', gameClock: -9, gcPulled: { extinguisher: 1e9 } });
  const { ok, state: s } = deserialize(JSON.stringify(bad), T0);
  assert.ok(ok);
  assert.equal(s.cash, 0); assert.equal(s.rep, 0); assert.equal(s.speed, 1); assert.ok(s.tutorial >= -1);
  assert.deepEqual(s.seen, ['truck']); assert.equal(s.stats.taps, 0); assert.deepEqual(s.ach, []); assert.equal(s.gameClock, 0);
  assert.ok(Object.values(s.stars).every((v) => v >= 1 && v <= 5));
  for (const v of ['{', '[]', 'null', '{"v":99}', '{"v":4}']) assert.equal(deserialize(v, T0).ok, false);
});
