// v0.4 batch 3: cast, ghost apprentice, dispatch chatter, Mike's signature event, choices on calls,
// in-game calendar (game Fridays stack with real ones), real seasons.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as C from '../src/logic/cast.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import cast from '../src/data/cast.json' with { type: 'json' };
import calendar from '../src/data/calendar.json' with { type: 'json' };
import { setCrew } from './helpers.ts';
const MON = new Date(2026, 11, 7, 10).getTime(); // local Monday
const FRI = new Date(2026, 11, 11, 10).getTime(); // local Friday
const JUL = new Date(2026, 6, 6, 10).getTime();

test('cast: dispatcher, service manager, accountant, super, apprentice, GC, inspector; plenty of chatter', () => {
  const roles = cast.cast.map((c: any) => c.role).join('|');
  for (const r of ['Dispatcher', 'Service Manager', 'Accountant', 'Super', 'Apprentice', 'GC', 'Inspector']) assert.match(roles, new RegExp(r), r);
  assert.ok(cast.chatter.length >= 25);
  const ids = new Set(cast.cast.map((c: any) => c.id));
  for (const l of cast.chatter as any[]) assert.ok(ids.has(l.who) && l.line.length <= 90, l.line);
});

test('chatter: seeded, varied, no repeats back to back', () => {
  const a = G.newGame(MON, 4), b = G.newGame(MON, 4);
  const la = Array.from({ length: 30 }, () => C.nextChatter(a));
  const lb = Array.from({ length: 30 }, () => C.nextChatter(b));
  assert.deepEqual(la, lb);
  assert.ok(new Set(la.map((x) => x.line)).size >= 15);
  for (let i = 1; i < la.length; i++) assert.notEqual(la[i].line, la[i - 1].line);
});

test('ghost apprentice: Kyle vanishes with a tech, Find him brings him back, Fire him always gets talked down', () => {
  const s = G.newGame(MON, 8);
  setCrew(s, 'ext', 4);
  const r0 = G.incomeRate(s);
  s.kyleIn = 0.1;
  const ev = C.tickKyle(s, 1);
  assert.ok(ev.vanished && s.kyle, 'Kyle is gone');
  assert.ok(G.incomeRate(s) < r0, 'his tech is not earning');
  for (let i = 0; i < 5; i++) {
    const f = C.fireKyle(s);
    assert.equal(f.fired, false);
    assert.ok(f.line.length > 0);
  }
  assert.equal(s.kyleFireAttempts, 5);
  assert.ok(s.kyle, 'still employed, still missing');
  let found = false;
  for (let i = 0; i < 10 && !found; i++) found = C.findKyle(s).found;
  assert.ok(found);
  assert.equal(s.kyle, null);
  assert.ok(Math.abs(G.incomeRate(s) - r0) < 1e-9);
  assert.ok(s.kyleIn > 0);
});

test('ghost apprentice: wanders back by himself; never with nobody hired; save drops him safely', () => {
  const s = G.newGame(MON, 9);
  s.kyleIn = 0.1; C.tickKyle(s, 1);
  assert.equal(s.kyle, null, 'no techs: no Kyle event');
  setCrew(s, 'ext', 2);
  s.kyleIn = 0.1; C.tickKyle(s, 1);
  assert.ok(s.kyle);
  const l = deserialize(serialize(s), MON).state;
  assert.equal(l.kyle, null);
  assert.equal(l.jobs.ext.techs, 2);
  const ev = C.tickKyle(s, 10000);
  assert.ok(ev.back && s.kyle === null);
});

test('Mike signature event: a rare ground fault hunt that pays big', () => {
  let seen = 0, total = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const s = G.newGame(MON, seed);
    setCrew(s, 'ext', 10); s.jobs.fa.techs = 1; // fire alarm open: Mike's ground fault hunts
    s.mikeIn = 0; let g = 0;
    while (!s.mike && g++ < 50) G.tickMike(s, Math.max(0.01, s.mikeIn) + 0.01, MON);
    if (!s.mike) continue;
    total++;
    if (s.mike.signature) {
      seen++;
      assert.match(s.mike.title, /ground fault/i);
      assert.ok(s.mike.payout >= G.incomeRate(s) * G.MIKE.signature.incomeSeconds * 0.999);
      assert.equal(s.mike.choice, 'send', 'no talking your way out of a ground fault');
    }
  }
  assert.ok(seen > 0 && seen / total < 0.2, `${seen}/${total}`);
});

test('choices on calls: talk the super through it (may fix it, ends early) or send Mike; auto-sends if you ignore it', () => {
  const mk = (seed: number) => { const s = G.newGame(MON, seed); s.mikeCalls = 1; setCrew(s, 'ext', 3); s.mikeIn = 0; let g = 0; while ((!s.mike || s.mike.signature || s.mike.nuisance) && g++ < 200) { if (s.mike) s.mike = null; G.tickMike(s, Math.max(0.01, s.mikeIn) + 0.01, MON); } return s; };
  const s = mk(3);
  assert.equal(s.mike!.choice, null);
  G.tickMike(s, G.MIKE.choiceSeconds + 0.1, MON);
  assert.equal(s.mike!.choice, 'send', 'ignored = Mike goes');
  let fixed = 0, sent = 0;
  for (let seed = 10; seed < 70; seed++) {
    const t = mk(seed);
    const r = G.mikeChoose(t, 'talk');
    assert.ok(r.line.length > 0);
    if (r.fixed) { fixed++; assert.equal(t.mike, null); } else { sent++; assert.equal(t.mike!.choice, 'send'); }
    assert.equal(G.mikeChoose(t, 'talk').line, '', 'one choice per call');
  }
  assert.ok(fixed > 5 && sent > 5, `${fixed} fixed, ${sent} sent`);
});

test('calendar: a game day lasts N real minutes; game Friday counts as Friday; both at once is the worst', () => {
  const s = G.newGame(MON, 1);
  assert.equal(G.gameDay(s).name, calendar.days[calendar.startDow]);
  const dayS = calendar.dayMinutes * 60;
  G.tickCalendar(s, dayS * ((5 - calendar.startDow + 7) % 7) + 1);
  assert.equal(G.gameDay(s).name, 'Fri');
  assert.equal(G.fridayLevel(s, MON), 1, 'game Friday');
  assert.equal(G.fridayLevel(s, FRI), 2, 'stacked: real + game Friday');
  const t = G.newGame(MON, 1);
  assert.equal(G.fridayLevel(t, MON), 0);
  assert.equal(G.fridayLevel(t, FRI), 1);
  const r1 = G.mikeRuleFor(s, MON), r2 = G.mikeRuleFor(s, FRI);
  assert.ok(r2.maxGap < r1.maxGap && r2.callChance >= r1.callChance && r2.rantChance > r1.rantChance);
  // offline time moves the calendar too, and the save keeps it
  const u = G.newGame(MON, 1);
  G.applyElapsed(u, MON + dayS * 1000 * 2.5);
  assert.equal(G.gameDay(u).day, 2);
  assert.equal(G.gameDay(deserialize(serialize(u), MON).state).day, 2);
});

test('stacked Fridays: a ruined game Friday counts in Fridays ruined', () => {
  const s = G.newGame(MON, 2);
  setCrew(s, 'ext', 2);
  G.tickCalendar(s, calendar.dayMinutes * 60 * ((5 - calendar.startDow + 7) % 7) + 1);
  s.mikeIn = 0; let g = 0;
  while (!s.mike && g++ < 50) G.tickMike(s, Math.max(0.01, s.mikeIn) + 0.01, MON);
  assert.ok(s.mike);
  assert.equal(s.fridaysRuined, 1);
});

test('seasons: real month picks the season; it changes rush pacing and adds seasonal call titles', () => {
  assert.equal(G.seasonOf(MON).id, 'winter');
  assert.equal(G.seasonOf(JUL).id, 'summer');
  const titles = new Set<string>();
  for (let seed = 1; seed < 80; seed++) { const s = G.newGame(MON, seed); G.addRep(s, G.clientRepNeeded('office')); setCrew(s, 'spr', 2); s.rushIn = 0; G.tickRush(s, 0.1, MON); if (s.rush) titles.add(s.rush.title!); }
  const winter = ((calendar.seasons as any).winter.titles as { title: string }[]).map((t) => t.title);
  assert.ok([...titles].some((t) => winter.includes(t)), 'winter titles show up in December');
  const a = G.newGame(MON, 5), b = G.newGame(JUL, 5);
  G.tickRush(a, 0.01, MON); G.tickRush(b, 0.01, JUL); // no-op ticks
  assert.notEqual((calendar.seasons as any).winter.rushGapMult, (calendar.seasons as any).summer.rushGapMult);
});
