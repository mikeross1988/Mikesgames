import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import { serialize, deserialize, SAVE_VERSION } from '../src/logic/save.ts';
import { setCrew } from './helpers.ts';
import balance from '../src/data/balance.json' with { type: 'json' };

const T0 = 1_700_000_000_000;

test('save version matches balance.json and is in the payload', () => {
  assert.equal(SAVE_VERSION, balance.saveVersion);
  const s = G.newGame(T0, 7);
  assert.equal(JSON.parse(serialize(s)).v, SAVE_VERSION);
});
test('save -> load round trip', () => {
  const s = G.newGame(T0, 7);
  s.cash = 1234.5; s.jobs.alarm.unlocked = true; setCrew(s, 'alarm', 3); s.upgrades.truck = 2;
  s.totalEarned = 9999;
  const l = deserialize(serialize(s), T0 + 5);
  assert.equal(l.ok, true);
  assert.deepEqual(l.state.jobs, s.jobs);
  assert.deepEqual(l.state.upgrades, s.upgrades);
  assert.equal(l.state.cash, 1234.5);
  assert.equal(l.state.totalEarned, 9999);
  assert.equal(l.state.lastSeen, s.lastSeen);
});
test('load: null/empty/corrupt -> fresh game, ok=false', () => {
  for (const raw of [null, '', 'not json', '{', '[]', '"x"', '{"v":1}']) {
    const l = deserialize(raw as string | null, T0);
    assert.equal(l.ok, false, String(raw));
    assert.equal(l.state.cash, balance.startCash);
    assert.equal(l.state.jobs.extinguisher.unlocked, true);
  }
});
test('load: unknown/future version -> fresh game, not crash', () => {
  const s = G.newGame(T0, 7); s.cash = 5;
  const raw = JSON.parse(serialize(s)); raw.v = 999;
  const l = deserialize(JSON.stringify(raw), T0);
  assert.equal(l.ok, false);
  assert.equal(l.state.cash, balance.startCash);
});
test('load sanitizes bad values (NaN, negative, huge, unknown ids)', () => {
  const s = G.newGame(T0, 7);
  const raw = JSON.parse(serialize(s));
  raw.cash = -50; raw.totalEarned = 'abc';
  raw.jobs.alarm = { unlocked: true, techs: 99999999 };
  raw.jobs.ghost = { unlocked: true, techs: 5 };
  raw.upgrades.truck = 1e9; raw.upgrades.tools = -3; raw.upgrades.hands = 1.5;
  raw.lastSeen = 'yesterday';
  const l = deserialize(JSON.stringify(raw), T0);
  assert.equal(l.ok, true);
  const st = l.state;
  assert.equal(st.cash, 0);
  assert.equal(st.totalEarned, 0);
  assert.equal(st.jobs.alarm.techs, balance.maxTechsPerJob);
  assert.equal((st.jobs as any).ghost, undefined);
  assert.equal(st.upgrades.truck, 30);
  assert.equal(st.upgrades.tools, 0);
  assert.equal(st.upgrades.hands, 1);
  assert.equal(st.lastSeen, T0);
});
test('load: lastSeen in the future is clamped to now', () => {
  const s = G.newGame(T0 + 1e9, 7);
  const l = deserialize(serialize(s), T0);
  assert.equal(l.state.lastSeen, T0);
});
test('new job added in a later version appears locked in an old save', () => {
  const s = G.newGame(T0, 7);
  const raw = JSON.parse(serialize(s));
  delete raw.jobs.pump;
  const l = deserialize(JSON.stringify(raw), T0);
  assert.equal(l.state.jobs.pump.unlocked, false);
  assert.equal(l.state.jobs.pump.techs, 0);
});
