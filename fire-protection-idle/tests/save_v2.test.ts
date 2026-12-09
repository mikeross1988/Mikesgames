import test from 'node:test';
import assert from 'node:assert/strict';
import { deserialize, serialize, SAVE_VERSION } from '../src/logic/save.ts';
import * as G from '../src/logic/game.ts';

const T0 = 1_700_000_000_000;
// A real v0.1 save payload (version 1: no `out`, no clients, no estimator, 4 jobs).
const V1 = JSON.stringify({
  v: 1, cash: 4321, totalEarned: 99999, lastSeen: T0 - 5000, rng: 77,
  jobs: { extinguisher: { unlocked: true, techs: 7 }, alarm: { unlocked: true, techs: 2 }, sprinkler: { unlocked: false, techs: 0 }, pump: { unlocked: false, techs: 0 } },
  upgrades: { truck: 3, tools: 1, hands: 2 },
});

test('save version is at least 2 (v0.3 bumps to 3)', () => {
  assert.ok(SAVE_VERSION >= 2);
  assert.equal(JSON.parse(serialize(G.newGame(T0, 1))).v, SAVE_VERSION);
});
test('v0.1 (version 1) save migrates: progress kept, all techs out, new content locked', () => {
  const l = deserialize(V1, T0);
  assert.equal(l.ok, true);
  const s = l.state;
  assert.equal(s.cash, 4321);
  assert.equal(s.totalEarned, 99999);
  assert.equal(s.jobs.extinguisher.techs, 7);
  assert.equal(s.jobs.extinguisher.out, 7, 'old techs keep earning');
  assert.equal(s.jobs.alarm.out, 2);
  assert.equal(s.jobs.annual.unlocked, false);
  assert.equal(s.jobs.annual.techs, 0);
  assert.equal(s.jobs.pump.unlocked, false);
  assert.deepEqual({ truck: s.upgrades.truck, tools: s.upgrades.tools, hands: s.upgrades.hands, estimator: s.upgrades.manager }, { truck: 3, tools: 1, hands: 2, estimator: 0 });
  for (const [k, v] of Object.entries(s.upgrades)) if (!['truck', 'tools', 'hands'].includes(k)) assert.equal(v, 0, k);
  assert.deepEqual(G.unlockedClients(s), ['corner']);
  assert.ok(G.incomeRate(s) > 0);
  assert.equal(JSON.parse(serialize(s)).v, SAVE_VERSION, 're-saves as current version');
});
test('v2 round trip keeps out, clients, estimator', () => {
  const s = G.newGame(T0, 3);
  s.jobs.alarm.unlocked = true; s.jobs.alarm.techs = 4; s.jobs.alarm.out = 3;
  G.addRep(s, G.clientRepNeeded('plaza')); s.upgrades.manager = 2; s.cash = 12;
  const l = deserialize(serialize(s), T0);
  assert.equal(l.ok, true);
  assert.equal(l.state.jobs.alarm.out, 3);
  assert.equal(l.state.clients.plaza, true);
  assert.equal(l.state.clients.school, false);
  assert.equal(l.state.upgrades.manager, 2);
});
test('v2 load clamps out to techs and ignores junk', () => {
  const s = G.newGame(T0, 3);
  const raw = JSON.parse(serialize(s));
  raw.jobs.extinguisher = { unlocked: true, techs: 3, out: 99 };
  raw.jobs.alarm = { unlocked: true, techs: 2, out: -4 };
  raw.clients = { plaza: 'yes', ghost: true };
  const l = deserialize(JSON.stringify(raw), T0);
  assert.equal(l.state.jobs.extinguisher.out, 3);
  assert.equal(l.state.jobs.alarm.out, 0);
  assert.equal(l.state.clients.plaza, false);
  assert.equal((l.state.clients as any).ghost, undefined);
});
