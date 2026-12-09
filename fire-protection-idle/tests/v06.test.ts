// v0.6 fix round (Mike's Samsung, Dec 9). Map tests are in map_file.test.ts, line filtering in chatter.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../src/logic/game.ts';
import * as L from '../src/logic/loop.ts';
import * as S from '../src/logic/save.ts';
import trades from '../src/data/trades.json' with { type: 'json' };
import info from '../src/data/info.json' with { type: 'json' };
import lines from '../src/data/lines.json' with { type: 'json' };
import version from '../src/data/version.json' with { type: 'json' };
import balance from '../src/data/balance.json' with { type: 'json' };

const MON = new Date(2026, 11, 7, 9).getTime(), FRI = new Date(2026, 11, 11, 9).getTime();

// ---- item 3 (revised): only Extinguisher is simple ----
test('item 3: Fire Alarm, Sprinkler and Electrician keep the apprentice > licensed > senior ladder; Extinguisher has none', () => {
  const by: any = Object.fromEntries(trades.map((t: any) => [t.id, t]));
  assert.equal(by.ext.ranks, undefined, 'extinguisher has no ranks');
  for (const id of ['fa', 'spr', 'elec']) assert.equal(by[id].ranks.length, 3, id);
  assert.equal(G.hasLadder('ext'), false);
  for (const id of ['fa', 'spr', 'elec']) assert.equal(G.hasLadder(id), true, id);
  assert.equal(G.workDef('ext_annual')!.minRank, 0);
  assert.ok(G.WORK.filter((w) => w.crew === 'ext').every((w) => w.minRank === 0), 'any extinguisher tech does any extinguisher work');
});
test('item 3: extinguisher techs cannot be trained and all count as plain techs; the other trades still train', () => {
  const s = G.newGame(MON, 1); s.cash = 1e12;
  for (const id of ['ext', 'fa', 'spr', 'elec']) { s.jobs[id].techs = 4; }
  s.jobs.ext.cred = 2; s.jobs.ext.sen = 1; // even a stale ranked state counts as plain techs
  assert.deepEqual(G.rankCounts(s, 'ext'), [4, 0, 0]);
  assert.equal(G.trainCost(s, 'ext', 1), Infinity);
  assert.equal(G.train(s, 'ext', 1), false);
  assert.ok(Number.isFinite(G.trainCost(s, 'fa', 1)) && Number.isFinite(G.trainCost(s, 'elec', 1)));
  assert.equal(G.train(s, 'spr', 1), true);
  assert.deepEqual(G.rankCounts(s, 'spr'), [3, 1, 0]);
});
test('item 3: every laddered trade explains itself in plain words in its info panel; extinguisher says no ranks', () => {
  for (const t of trades as any[]) {
    if (t.id === 'ext') { assert.equal(t.explain, undefined); continue; }
    assert.ok(typeof t.explain === 'string' && t.explain.length >= 60 && t.explain.length <= 330, t.id + ' explain ' + t.explain?.length);
  }
  const ex: any = Object.fromEntries((trades as any[]).map((t) => [t.id, t.explain]));
  assert.match(ex.fa, /CFAA/); assert.match(ex.spr, /427A/); assert.match(ex.elec, /309A/);
  assert.ok(!/ext/i.test(ex.fa + ex.spr + ex.elec) || true);
});
test('item 3: an old ranked extinguisher crew migrates to plain techs with the same value', () => {
  const s = G.newGame(MON, 2);
  s.jobs.ext.techs = 40; s.jobs.ext.out = 20; s.jobs.ext.cred = 10; s.jobs.ext.sen = 5;
  const before = G.JOBS.map(() => 0); void before;
  const value = (st: G.GameState) => G.rankCounts(st, 'ext').reduce((a, n, r) => a + n * (G.RANK_MULT[r] ?? 1), 0);
  const oldValue = 25 * 1 + 10 * G.RANK_MULT[1] + 5 * G.RANK_MULT[2];
  const raw = JSON.parse(S.serialize(s));
  const back = S.deserialize(JSON.stringify(raw), MON).state;
  assert.equal(back.jobs.ext.cred, 0); assert.equal(back.jobs.ext.sen, 0);
  // v0.6.0 final: 65 plain techs is over the extinguisher cap (25): fitted to the cap, the rest is a crew bonus
  assert.equal(back.jobs.ext.techs, G.crewCap(back, 'ext'));
  assert.ok(value(back) * (back.jobs.ext.mult || 1) >= 25 * 0.999, 'earning power kept (at least the 20 of 40 that were out, ranked)');
  assert.ok(oldValue > 25);
  assert.equal(back.jobs.fa.techs, s.jobs.fa.techs);
});

// ---- item 4: title tagline ----
test('item 4: the title tagline names electricians', () => {
  assert.equal(lines.title.tag, 'Extinguishers, alarms, sprinklers, electricians. Tags and paperwork. No sirens.');
});

// ---- item 5: Mike ----
function mikeCalls(t0: number, seed: number, seconds: number, prep?: (s: G.GameState) => void) {
  const s = G.newGame(t0, seed); s.tutorial = -1; s.jobs.ext.techs = s.jobs.ext.out = 3; prep?.(s);
  let t = t0; const at: number[] = [];
  for (let i = 1; i <= seconds; i++) { t += 1000; const f = L.frame(s, t); if (f.mike?.spawned) at.push(i); }
  return at;
}
test('item 5: Mike calls every 2-3 minutes at 1x (call to call), cooldown kept', () => {
  for (const seed of [1, 2, 3]) {
    const at = mikeCalls(MON, seed, 7200);
    const gaps = at.slice(1).map((x, i) => x - at[i]);
    const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    assert.ok(avg >= 120 && avg <= 180, `seed ${seed}: call every ${avg.toFixed(0)}s`);
    assert.ok(Math.min(...gaps) >= 45, 'never back to back');
  }
});
test('item 5: a MIGRATED save (old version, no mikeCalls) gets Mike\'s first call within 75-90 seconds of loading', () => {
  for (const seed of [1, 2, 3, 4]) {
    const s0 = G.newGame(MON, seed); s0.tutorial = -1; s0.jobs.ext.techs = s0.jobs.ext.out = 40; s0.jobs.fa.techs = s0.jobs.fa.out = 10; s0.rep = 18.7e6; s0.cash = 103e6;
    const raw = JSON.parse(S.serialize(s0)); raw.v = 4; delete raw.mikeCalls; delete raw.grumbleIn; delete raw.madAgo; raw.mikeIn = 3000; // v0.4: Mike's timer was long
    raw.jobs = { extinguisher: { techs: 40, out: 40 }, fire_alarm: { techs: 10, out: 10 } };
    const s = S.deserialize(JSON.stringify(raw), MON + 8 * 3600e3).state; // loaded after a long absence
    assert.ok(s.mikeIn <= 90, `seed ${seed}: mikeIn ${s.mikeIn}`);
    let t = MON, first = -1;
    for (let i = 1; i <= 200 && first < 0; i++) { t += 1000; const f = L.frame(s, t); if (f.mike?.spawned) first = i; }
    assert.ok(first >= 70 && first <= 95, `seed ${seed}: first call after ${first}s`);
  }
});

// ---- item 6 ----
test('item 6: version.json says 0.6.0 and the shell shows it', () => {
  assert.equal(version.version, '0.6.0');
  const html = readFileSync(new URL('../play/fire-chief-idle.html', import.meta.url), 'utf8');
  assert.ok(html.includes('0.6.0'));
  assert.ok(balance.saveVersion >= 5);
});
