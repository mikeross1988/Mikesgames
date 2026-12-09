// v0.6 (Mike, Dec 9, 11:44): a line must never mention a trade the player doesn't have yet. Radio chatter, Kyle,
// Mike's calls and rants, grumbles and rush titles only use trades with techs hired AND work unlocked.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as C from '../src/logic/cast.ts';
import * as L from '../src/logic/loop.ts';

// deliberately broader than the game's own word list (src/data/calls.json tradeWords): this is the audit
const OTHER = /alarm|panel|detector|smoke|horn|strobe|pull station|CFAA|S53\d|trouble|ground fault|sprinkler|riser|valve|FDC|pump|standpipe|NFPA ?25|427A|electrician|conduit|309A|breaker|emergency light|exit sign|simplex/i;
const MON = new Date(2026, 11, 7, 9).getTime();

function collect(s: G.GameState, seed: number, hours: number, t0 = MON): string[] {
  const out: string[] = [];
  let t = t0, chat = 0;
  for (let i = 1; i <= hours * 3600; i++) {
    t += 1000;
    const f = L.frame(s, t);
    if (i - chat >= 12) { chat = i; out.push(C.nextChatter(s).line); }
    if (s.mike) { out.push(s.mike.title, s.mike.quip, s.mike.callback); if (s.mike.rant) out.push(s.mike.rant); if (s.mike.choice == null && i % 7 === 0) { const r = G.mikeChoose(s, "talk"); if (r.line) out.push(r.line); } }
    if (s.rush) out.push(s.rush.title || '');
    if (f.mike?.grumble) out.push(f.mike.grumble);
    if (f.mike?.ended) out.push(f.mike.ended.callback);
    if (s.kyle) { out.push(s.kyle.where); if (i % 5 === 0) { const r = C.findKyle(s); if (r.line) out.push(r.line); } if (i % 97 === 0) out.push(C.fireKyle(s).line); }
    if (f.ky?.back) out.push(f.ky.back);
    if (s.rush && i % 3 === 0) G.rushRespond(s);
  }
  return out.filter(Boolean);
}

test('fresh save with only extinguisher techs: a long seeded sim never shows a line from or about the other trades', () => {
  for (const seed of [1, 2, 3, 4]) {
    const s = G.newGame(MON, seed); s.tutorial = -1;
    s.jobs.ext.techs = s.jobs.ext.out = 3;
    const lines = collect(s, seed, 6);
    assert.ok(lines.length > 300, 'sample is big enough: ' + lines.length);
    const bad = [...new Set(lines.filter((l) => OTHER.test(l)))];
    assert.deepEqual(bad, [], `seed ${seed}`);
  }
});

test('the same lines DO appear once the trade has techs and unlocked work', () => {
  const s = G.newGame(MON, 5); s.tutorial = -1;
  G.addRep(s, 1e7);
  s.jobs.ext.techs = s.jobs.ext.out = 3; s.jobs.fa.techs = s.jobs.fa.out = 3; s.jobs.spr.techs = s.jobs.spr.out = 3; s.jobs.elec.techs = 2;
  const lines = collect(s, 5, 6);
  for (const re of [/panel|alarm|trouble/i, /sprinkler|riser|valve|pump/i]) assert.ok(lines.some((l) => re.test(l)), String(re));
});

test('a trade with techs but no unlocked work stays quiet; electricians need only techs', () => {
  const s = G.newGame(MON, 6);
  s.jobs.spr.techs = 5; // sprinkler work needs Office Tower: still locked
  assert.equal(G.tradeOpen(s, 'spr'), false);
  assert.equal(G.lineOk(s, 'Who has the key to the sprinkler room?'), false);
  G.addRep(s, 1e7);
  assert.equal(G.tradeOpen(s, 'spr'), true);
  assert.equal(G.lineOk(s, 'Who has the key to the sprinkler room?'), true);
  assert.equal(G.lineOk(s, 'Our electrician relocated the panel.'), false);
  s.jobs.elec.techs = 1; s.jobs.fa.techs = 1;
  assert.equal(G.lineOk(s, 'Our electrician relocated the panel.'), true);
  assert.equal(G.lineOk(s, 'Tags go ON the extinguisher.'), true, 'the starting trade is always open');
});

test('every pool keeps plain lines so a filtered pool is never empty', () => {
  const s = G.newGame(MON, 7);
  for (const [name, pool] of Object.entries(G.linePools())) assert.ok(pool.filter((l) => G.lineOk(s, l)).length >= 3, `${name} has generic lines`);
});
