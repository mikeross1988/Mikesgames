// Stephanie (b): Mike's call gap must never go over about 3.5 min (210 s game time) at 1x; average stays around 2-3 min;
// a migrated save's first call still comes at 75-90 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as L from '../src/logic/loop.ts';
import * as S from '../src/logic/save.ts';

const MON = new Date(2026, 11, 7, 9).getTime(), FRI = new Date(2026, 11, 11, 9).getTime();
function run(s: G.GameState, t0: number, seconds: number) {
  let t = t0, last = s.mikeCalls; const at: number[] = [];
  for (let i = 1; i <= seconds; i++) { t += 1000; if (s.mike && !s.mike.choice) G.mikeChoose(s, 'send', t); L.frame(s, t); if (s.mikeCalls > last) { last = s.mikeCalls; at.push(i); } }
  const g = at.slice(1).map((x, i) => x - at[i]);
  return { first: at[0], max: Math.max(...g), avg: g.reduce((a, b) => a + b, 0) / g.length, n: at.length };
}
const migrated = (ver: number, seed: number) => {
  const jobs = ver === 4 ? { extinguisher: { techs: 30, out: 26 }, alarm: { techs: 8, out: 8 }, sprinkler: { techs: 6, out: 5 } } : { ext: { techs: 30, out: 26, cred: 10, sen: 5 }, fa: { techs: 15, out: 15, cred: 5, sen: 3 }, spr: { techs: 12, out: 10, cred: 4, sen: 2 }, elec: { techs: 6, out: 0, cred: 2, sen: 1 } };
  return S.deserialize(JSON.stringify({ v: ver, cash: 3.5e8, rep: 5e9, totalEarned: 4e10, lastSeen: MON, rng: seed, jobs, upgrades: { pickup: 3, manager: 1 }, clients: { corner: true, plaza: true, school: true }, mikeIn: 900, gameClock: 12960, tutorial: -1, speed: 1, stats: {} }), MON).state;
};

test('(b) Mike call gap never exceeds 210 s over a seeded 2 h run (5 seeds, weekday and Friday); average stays around 2-3 min', () => {
  for (const t0 of [MON, FRI]) for (const seed of [1, 2, 3, 4, 5]) {
    const s = G.newGame(t0, seed); s.tutorial = -1; s.jobs.ext.techs = s.jobs.ext.out = 3;
    const r = run(s, t0, 7200);
    assert.ok(r.max <= 210, `${t0 === FRI ? 'Fri' : 'Mon'} seed ${seed}: max gap ${r.max}s > 210`);
    assert.ok(r.avg >= 110 && r.avg <= 190, `${t0 === FRI ? 'Fri' : 'Mon'} seed ${seed}: average gap ${r.avg.toFixed(0)}s`);
  }
});

test('(b) migrated v4 and v5 saves: first Mike call at 75-90 s, later gaps capped at 210 s', () => {
  for (const ver of [4, 5]) for (const seed of [1, 99, 4242, 31337, 7]) {
    const r = run(migrated(ver, seed), MON, 7200);
    assert.ok(r.first >= 75 && r.first <= 90, `v${ver} seed ${seed}: first call at ${r.first}s`);
    assert.ok(r.max <= 210, `v${ver} seed ${seed}: max gap ${r.max}s`);
  }
});
