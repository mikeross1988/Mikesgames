// v0.5 fix round (Mike's Samsung test, Dec 9 + Kelly's flags). One test per item; the trade layout tests are in
// trades.test.ts, vans-in-lanes in map.test.ts, text timing in toastq.test.ts, screen tests in ui_v05.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as G from '../src/logic/game.ts';
import * as L from '../src/logic/loop.ts';
import * as P from '../src/logic/projects.ts';
import { play } from './pacing.ts';
import mike from '../src/data/mike.json' with { type: 'json' };
import calls from '../src/data/calls.json' with { type: 'json' };
import version from '../src/data/version.json' with { type: 'json' };

const MON = new Date(2026, 11, 7, 9).getTime(), FRI = new Date(2026, 11, 11, 9).getTime();

/** Real-time 1x play: one frame per second; returns when Mike called and every time he lost it (rant or grumble). */
function mikeRun(t0: number, seed: number, seconds: number) {
  const s = G.newGame(t0, seed); s.tutorial = -1;
  s.jobs.ext.techs = s.jobs.ext.out = 3;
  let t = t0, firstCall = -1; const mad: number[] = [];
  for (let i = 1; i <= seconds; i++) {
    t += 1000; const f = L.frame(s, t);
    if (f.mike?.spawned && firstCall < 0) firstCall = i;
    if (f.mike?.rantStarted || f.mike?.grumble) mad.push(i);
  }
  return { firstCall, mad };
}

// ---- item 2: Mike shows up early on a fresh save ----
test('item 2: on a fresh save Mike calls within 2 minutes and his first rant lands within 5 (seeded)', () => {
  for (const seed of [1, 2, 3, 4, 5]) for (const t0 of [MON, FRI]) {
    const r = mikeRun(t0, seed, 400);
    assert.ok(r.firstCall > 0 && r.firstCall <= 120, `seed ${seed}: first call at ${r.firstCall}s`);
    assert.ok(r.mad.length > 0 && r.mad[0] <= 300, `seed ${seed}: first rant at ${r.mad[0]}s`);
  }
});

// ---- steering 8:45: he gets mad a lot more often, with a cooldown ----
test('rant rate: rant chances raised in JSON; every nuisance call rants; he loses it every 2-3 min at 1x, never spammy', () => {
  assert.equal(mike.weekday.rantChance, 0.3);
  assert.equal(mike.friday.rantChance, 0.6);
  assert.ok(mike.nuisance.length >= 5 && mike.nuisance.every((n: any) => n.rant && /#@%!/.test(n.rant)), 'nuisance calls carry bleeped rants');
  for (const seed of [1, 2, 3]) {
    const r = mikeRun(MON, seed, 7200);
    const avg = 7200 / r.mad.length;
    assert.ok(avg >= 120 && avg <= 180, `seed ${seed}: weekday every ${avg.toFixed(0)}s`);
    const gaps = r.mad.slice(1).map((x, i) => x - r.mad[i]);
    assert.ok(Math.min(...gaps) >= mike.grumble.cooldown - 1, `cooldown: min gap ${Math.min(...gaps)}s`);
    const f = mikeRun(FRI, seed, 7200);
    assert.ok(7200 / f.mad.length < avg + 15, 'Fridays are at least as bad');
    assert.ok(7200 / f.mad.length >= 90, 'but not constant');
  }
});
test('every nuisance call ends in a rant', () => {
  const s = G.newGame(MON, 9); s.tutorial = -1; s.mikeCalls = 3;
  let nuis = 0;
  for (let i = 0; i < 400 && nuis < 20; i++) { const c = (G as any).startMike(s, MON); if (c.nuisance) { nuis++; assert.ok(c.rant, 'nuisance without a rant: ' + c.title); } }
  assert.ok(nuis >= 5);
});

// ---- items 3 + 4: terminology audit; Gord kid-pulls-a-station line is gone ----
const dataText = readdirSync('src/data').filter((f) => f.endsWith('.json')).map((f) => readFileSync('src/data/' + f, 'utf8')).join('\n')
  + readFileSync('src/main.ts', 'utf8') + readFileSync('src/render/ui.ts', 'utf8') + readFileSync('src/shell.html', 'utf8');
const sentences = dataText.split(/(?<=[.!?"])\s+|\n/);
test('item 3: electricians install/relocate panels; the FA tech verifies (CAN/ULC-S537). No line says otherwise', () => {
  const bad = sentences.filter((l) =>
    /electrician[^."]*\bverif/i.test(l) && !/CFAA|FA tech|fire alarm tech/i.test(l)
    || /(CFAA|FA|fire alarm) techs?\b[^."]*\b(install|relocat|mov)\w*[^."]*panel/i.test(l)
    || /(you|your crew|tech) (moved|relocated|installed) the (FA |fire alarm )?panel/i.test(l));
  assert.deepEqual(bad, []);
  for (const l of sentences.filter((x) => /S537/.test(x) && /panel/i.test(x) && /electrician/i.test(x))) assert.match(l, /CFAA|FA tech|verif/i, l);
});
test('item 4: no line about a kid pulling a pull station during a drill (Gord or anyone)', () => {
  assert.deepEqual(sentences.filter((l) => /pull(ed|s|ing)? (the |a )?(pull )?station|pull station/i.test(l) && /kid|drill|gord/i.test(l)), []);
});

// ---- item 6: rush calls are real emergencies; nuisance ones are Mike's ----
test('item 6: rush titles are real emergencies; "missing pin" type stuff is a Mike nuisance call', () => {
  const all = JSON.stringify(calls.emergencies);
  assert.doesNotMatch(all, /pin|tag|sign|dust|blocked|cabinet/i);
  assert.ok(mike.nuisance.some((n: any) => /pin/i.test(n.title)));
});

// ---- item 10 (Kelly): speeds, 10x does not flood, manager pacing and big buys ----
test('Kelly: 10x does not flood calls/GC offers: events run at most at 2x', () => {
  const count = (speed: number) => {
    const s = G.newGame(MON, 4); s.tutorial = -1; G.addRep(s, G.clientRepNeeded('school')); s.jobs.fa.techs = s.jobs.fa.out = 6; s.jobs.ext.techs = s.jobs.ext.out = 6;
    G.setSpeed(s, speed); let t = MON, mikeN = 0, gcN = 0;
    for (let i = 0; i < 1800; i++) { t += 1000; const f = L.frame(s, t); if (f.mike?.spawned) mikeN++; if (f.pj?.offered) gcN++; if (s.gcOffer) P.declineProject(s); if (s.mike) s.mike.choice = s.mike.choice ?? 'send'; }
    return { mikeN, gcN };
  };
  const c2 = count(2), c10 = count(10);
  assert.ok(c10.mikeN <= c2.mikeN + 2 && c10.gcN <= c2.gcN + 2, `2x ${JSON.stringify(c2)} vs 10x ${JSON.stringify(c10)}`);
  assert.equal(G.BALANCE.eventSpeedCap, 2);
});
test('Kelly: manager-only play is within 2x of active play (was 2.3-4.5x)', () => {
  const T0 = 1_700_000_000_000, target = 6;
  const active = play(1, true, 7 * 3600, target).reachedAt;
  const s = G.newGame(T0, 1); s.upgrades.manager = 1; G.hire(s, 'ext'); G.dispatch(s, 'ext');
  let t = 0;
  while (G.unlockedClients(s).length < target && t < 30 * 3600) { G.simulate(s, 10); t += 10; }
  assert.ok(active > 0 && t / active <= 2, `manager-only ${(t / 3600).toFixed(2)}h vs active ${(active / 3600).toFixed(2)}h = x${(t / active).toFixed(2)}`);
});
test('Kelly: with lots of cash the manager opens with a big buy, not a cheap one', () => {
  const s = G.newGame(MON, 5);
  G.addRep(s, G.clientRepNeeded('office'));
  s.jobs.ext.techs = s.jobs.ext.out = 10; s.jobs.fa.techs = s.jobs.fa.out = 4; // v0.6.0 final: crew cap 4
  s.upgrades.manager = 1; s.cash = 5e6;
  const opts = G.managerOptions(s.cash * 0.5, s);
  const cheapest = Math.min(...opts.map((o) => o.cost));
  const decent = opts.filter((o) => o.score >= opts[0].score * G.BALANCE.estimator.bigBuyFloor);
  const biggest = decent.reduce((a, b) => (b.score * b.cost > a.score * a.cost ? b : a));
  assert.ok(opts[0].cost <= 1000, 'the old pick (best ratio only) was a cheap course'); // v0.6.0 final: first licence course $400
  const a = G.estimatorStep(s)!;
  assert.ok(a, 'bought something');
  assert.ok(a.cost > cheapest, `opened with a $${a.cost} buy, not the $${cheapest} one`);
  assert.equal(a.cost, biggest.cost, 'the decent-value buy that adds the most income');
});
test('Kelly: version is in data (footer reads it); v0.6 is checked in v06.test.ts', () => {
  assert.match(version.version, /^0\.\d+\.\d+$/);
});
