// v0.4 batch 5: inspector visits, client reviews, joke achievements (no story milestones).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as E from '../src/logic/events.ts';
import * as C from '../src/logic/cast.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import events from '../src/data/events.json' with { type: 'json' };
import { setCrew } from './helpers.ts';
const T0 = new Date(2026, 11, 7, 10).getTime();

test('inspector: coverage of the services a client buys drives pass/fail', () => {
  const s = G.newGame(T0, 1);
  assert.equal(E.coverage(s, 'corner'), 0);
  setCrew(s, 'extinguisher', 2);
  assert.equal(E.coverage(s, 'corner'), 0.5);
  setCrew(s, 'emlight_m', 1);
  assert.equal(E.coverage(s, 'corner'), 1);
  let pass = 0;
  for (let seed = 1; seed <= 100; seed++) { const t = G.newGame(T0, seed); setCrew(t, 'extinguisher', 2); setCrew(t, 'emlight_m', 2); t.inspIn = 0; const r = E.tickInspector(t, 1); if (r.visit?.passed) pass++; }
  let pass0 = 0;
  for (let seed = 1; seed <= 100; seed++) { const t = G.newGame(T0, seed); t.inspIn = 0; const r = E.tickInspector(t, 1); if (r.visit?.passed) pass0++; }
  assert.ok(pass === 100, `full coverage always passes (${pass})`);
  assert.ok(pass0 < 60, `no coverage mostly fails (${pass0} passed)`);
});

test('inspector: a pass gives rep and a star; a fail costs a capped fine (never negative cash) and a star', () => {
  const s = G.newGame(T0, 2);
  setCrew(s, 'extinguisher', 3); setCrew(s, 'emlight_m', 3);
  const rep0 = s.rep, st0 = E.stars(s, 'corner');
  const r = E.visit(s, 'corner', true);
  assert.ok(r.passed && s.rep > rep0 && E.stars(s, 'corner') > st0);
  s.cash = 1e12;
  const f = E.visit(s, 'corner', false);
  assert.ok(!f.passed && f.fine > 0);
  assert.ok(f.fine <= G.incomeRate(s) * events.inspector.fineIncomeSeconds + 1e-6 && f.fine <= 1e12 * events.inspector.fineCashShare);
  s.cash = 0;
  const g = E.visit(s, 'corner', false);
  assert.equal(s.cash, 0); assert.ok(g.fine >= 0);
  for (let i = 0; i < 10; i++) E.visit(s, 'corner', false);
  assert.ok(E.stars(s, 'corner') >= 1);
});

test('reviews: clients post seeded star reviews; the average sets a reputation multiplier', () => {
  const s = G.newGame(T0, 3);
  assert.equal(E.avgStars(s), 4);
  const base = G.repMult(s);
  setCrew(s, 'extinguisher', 2); setCrew(s, 'emlight_m', 2);
  s.reviewIn = 0;
  const r = E.tickReviews(s, 1);
  assert.ok(r.review && r.review.stars >= 1 && r.review.stars <= 5 && r.review.quote.length > 0);
  for (let i = 0; i < 20; i++) E.visit(s, 'corner', true);
  assert.ok(E.avgStars(s) > 4.5);
  assert.ok(G.repMult(s) > base);
  for (let i = 0; i < 20; i++) E.visit(s, 'corner', false);
  assert.ok(G.repMult(s) < base);
  assert.ok(G.repMult(s) >= 1 - 0.25, 'penalty is bounded');
});

test('achievements: ~15 joke ones, data-driven, earned once, saved', () => {
  assert.ok(events.achievements.length >= 15);
  for (const a of events.achievements as any[]) assert.ok(a.id && a.name && a.desc && a.stat && a.min > 0, a.id);
  assert.doesNotMatch(JSON.stringify(events.achievements), /chapter|story|milestone/i);
  const s = G.newGame(T0, 4);
  setCrew(s, 'extinguisher', 1);
  G.tap(s, 'extinguisher');
  let got = E.checkAchievements(s);
  assert.ok(got.some((a) => a.id === 'coffee'));
  assert.deepEqual(E.checkAchievements(s), [], 'once');
  s.kyleIn = 0; C.tickKyle(s, 1);
  C.fireKyle(s);
  got = E.checkAchievements(s);
  assert.ok(got.some((a) => a.id === 'cantfire'));
  const l = deserialize(serialize(s), T0).state;
  assert.ok(l.ach.includes('coffee') && l.ach.includes('cantfire'));
  assert.equal(l.stats.taps, 1);
});

test('stats are counted where things happen (taps, rush, Kyle found, speed 4)', () => {
  const s = G.newGame(T0, 5);
  setCrew(s, 'extinguisher', 2);
  for (let i = 0; i < 3; i++) G.tap(s, 'extinguisher');
  assert.equal(s.stats.taps, 3);
  s.rush = { job: 'extinguisher', left: 5, need: 1, taps: 0 };
  G.rushRespond(s);
  assert.equal(s.stats.rushDone, 1);
  G.setSpeed(s, 4);
  assert.equal(s.stats.speed4, 1);
  s.kyleIn = 0; C.tickKyle(s, 1);
  while (s.kyle) C.findKyle(s);
  assert.equal(s.stats.kyleFound, 1);
});
