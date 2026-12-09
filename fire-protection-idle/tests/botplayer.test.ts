// Headless bot players: days/weeks of play through the real loop (src/logic/loop.ts), pressing every button,
// leaving and coming back, at every speed, plus deliberate break attempts. Fails on stalls, NaN/negative money,
// an idle manager, or e-notation in any player-facing number.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/logic/game.ts';
import * as P from '../src/logic/projects.ts';
import * as C from '../src/logic/cast.ts';
import * as E from '../src/logic/events.ts';
import * as L from '../src/logic/loop.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import { fmt, fmtDuration } from '../src/logic/format.ts';
import { mulberry } from './helpers.ts';

const T0 = new Date(2026, 11, 7, 9).getTime(); // a Monday morning

function walk(o: any, path: string, bad: string[]) {
  if (typeof o === 'number') { if (!Number.isFinite(o)) bad.push(`${path}=${o}`); return; }
  if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], path + '.' + k, bad);
}
const ENOTE = /\d[eE][+-]?\d|NaN|Infinity|undefined/;
function texts(s: G.GameState): string[] {
  const out = [fmt(s.cash), fmt(s.rep), fmt(G.incomeRate(s)), G.managerStatus(s), G.managerNote(s)];
  const b = G.books(s); out.push(fmt(b.payroll), fmt(b.wear), fmt(b.tax), fmt(b.gross), fmt(b.net));
  for (const j of G.JOBS) out.push(fmt(G.hireCost(s, j.id)), fmt(G.jobRate(s, j.id)), fmt(G.tapValue(s, j.id)));
  for (const u of G.UPGRADES) { const c = G.upgradeCost(s, u.id); if (Number.isFinite(c)) out.push(fmt(c)); }
  if (s.gcOffer) out.push(fmt(s.gcOffer.pay), fmtDuration(s.gcOffer.seconds));
  return out;
}
function check(s: G.GameState, where: string) {
  const bad: string[] = [];
  walk(s, 's', bad);
  assert.deepEqual(bad, [], where + ' non-finite numbers');
  assert.ok(s.cash >= 0, where + ' negative cash ' + s.cash);
  assert.ok(s.rep >= 0, where + ' negative rep');
  for (const j of G.JOBS) {
    const q = s.jobs[j.id];
    assert.ok(Number.isInteger(q.techs) && Number.isInteger(q.out) && q.out >= 0 && q.out <= q.techs, `${where} ${j.id} techs ${q.techs}/${q.out}`);
  }
  for (const t of texts(s)) assert.doesNotMatch(t, ENOTE, where + ' bad text: ' + t);
}

type Bot = { s: G.GameState; t: number; rnd: () => number; idleSince: number; lastBuys: number; liveSec: number; at1x?: boolean };
function newBot(seed: number, from?: string): Bot {
  const s = from ? deserialize(from, T0).state : G.newGame(T0, seed);
  return { s, t: T0, rnd: mulberry(seed), idleSince: -1, lastBuys: 0, liveSec: 0 };
}
const pick = <T>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];

/** One "real" second of play: the bot presses something (or several things), then the loop runs. */
function liveSecond(b: Bot, presses: number) {
  const s = b.s, r = b.rnd;
  for (let i = 0; i < presses; i++) {
    const u = r();
    const open = G.JOBS.filter((j) => s.jobs[j.id].unlocked).map((j) => j.id);
    if (u < 0.35) G.tap(s, G.bestTapJob(s));
    else if (u < 0.43) G.hire(s, pick(r, open));
    else if (u < 0.45) G.train(s, pick(r, open), r() < 0.7 ? 1 : 2); // v0.5: ranks
    else if (u < 0.5) G.dispatch(s, pick(r, open), 1);
    else if (u < 0.52) G.recall(s, pick(r, open), 1);
    else if (u < 0.58) G.sendAll(s);
    else if (u < 0.63) G.rushRespond(s);
    else if (u < 0.72) G.buyUpgrade(s, pick(r, G.UPGRADES).id);
    else if (u < 0.75) G.mikeChoose(s, r() < 0.5 ? 'talk' : 'send', b.t);
    else if (u < 0.78) P.acceptProject(s);
    else if (u < 0.79) P.declineProject(s);
    else if (u < 0.81) C.findKyle(s);
    else if (u < 0.815) C.fireKyle(s);
    else if (u < 0.82) { if (!b.at1x) G.setSpeed(s, pick(r, G.SPEEDS)); }
    else if (u < 0.83) C.nextChatter(s);
    else if (u < 0.84) { const c = deserialize(serialize(s), b.t).state; b.s = c; return liveSecond(b, 0); }
    else { // best affordable thing, like a player who reads the cards
      const o = G.managerOptions(s.cash, s)[0];
      if (o) o.kind === 'hire' ? (G.hire(s, o.id), G.dispatch(s, o.id)) : o.kind === 'train' ? G.train(s, o.id.split(':')[0], Number(o.id.split(':')[1])) : G.buyUpgrade(s, o.id);
    }
  }
  b.t += 1000;
  const f = L.frame(b.s, b.t);
  b.liveSec++;
  return f;
}

/** Idle-manager watch: owned, and it could afford something useful, yet bought nothing for 10 game-minutes. */
function watchManager(b: Bot, where: string) {
  const s = b.s;
  if (!(s.upgrades.manager > 0)) { b.idleSince = -1; return; }
  const n = s.buyLog.length + (s.buyLog[0]?.cost || 0);
  const canBuy = G.managerOptions(Math.max(0, s.cash - G.managerReserve(s)), s).length > 0;
  if (n !== b.lastBuys || !canBuy) { b.lastBuys = n; b.idleSince = -1; return; }
  if (b.idleSince < 0) b.idleSince = b.liveSec;
  const gameSec = (b.liveSec - b.idleSince) * s.speed;
  assert.ok(gameSec < 600, `${where}: manager idle ${gameSec}s with $${fmt(s.cash)} and ${G.managerStatus(s)}`);
}

function session(b: Bot, seconds: number, pressesPerSec: number, where: string) {
  for (let i = 0; i < seconds; i++) {
    liveSecond(b, pressesPerSec);
    if (i % 5 === 0) { check(b.s, `${where} t+${i}s`); watchManager(b, where); }
  }
}
function away(b: Bot, seconds: number, where: string) {
  b.t += seconds * 1000;
  const f = L.frame(b.s, b.t);
  check(b.s, where + ' after away ' + fmtDuration(seconds));
  for (const l of G.awayLines(f.elapsed)) assert.doesNotMatch(l, ENOTE, where + ' away line ' + l);
  return f;
}

test('bot players: a week of real days (sessions + overnight gaps), every button, all speeds — no NaN, no negatives, no e-notation, manager never idles', () => {
  for (const seed of [1, 2, 3]) {
    const b = newBot(seed);
    for (let day = 0; day < 7; day++) {
      for (let k = 0; k < 3; k++) {
        session(b, 300 + Math.floor(b.rnd() * 900), 1 + Math.floor(b.rnd() * 4), `seed${seed} day${day} s${k}`);
        away(b, 1800 + Math.floor(b.rnd() * 7200), `seed${seed} day${day}`);
      }
      away(b, 10 * 3600, `seed${seed} night${day}`);
    }
    assert.ok(G.unlockedClients(b.s).length >= 5, `seed${seed}: a week of play should open most clients (got ${G.unlockedClients(b.s).length})`);
    assert.ok(b.s.upgrades.manager > 0 && b.s.stats.taps > 0);
  }
});

test('bot player at max speed (10x, v0.5) and in 4.9s frames (~49x): the loop keeps up, nothing breaks, progress is faster than 1x', () => {
  const slow = newBot(9), fast = newBot(9);
  G.setSpeed(fast.s, 10);
  for (let i = 0; i < 3600; i++) {
    liveSecond(slow, 1);
    liveSecond(fast, 1);
    G.setSpeed(fast.s, 10); // the bot may have pressed Speed; keep this one at 10x
    if (i % 10 === 0) { check(fast.s, 'fast ' + i); watchManager(fast, 'fast'); }
  }
  assert.ok(fast.s.totalEarned > slow.s.totalEarned * 1.5, 'speed toggle speeds things up');
  const chunky = newBot(10); G.setSpeed(chunky.s, 10);
  for (let i = 0; i < 2000; i++) { chunky.t += 4900; L.frame(chunky.s, chunky.t); if (i % 20 === 0) G.sendAll(chunky.s); if (i % 10 === 0) check(chunky.s, 'chunky ' + i); }
});

test('break attempts: tap fuzz with junk ids, double taps, no-cash buys, huge offline gaps, clock going backwards', () => {
  const b = newBot(5);
  const s = b.s;
  const junk: any[] = ['nope', '', undefined, null, '__proto__', 'constructor', 'toString', 42, {}, 'hire:alarm'];
  for (const j of junk) {
    assert.doesNotThrow(() => { G.tap(s, j); G.hire(s, j); G.dispatch(s, j, 1); G.recall(s, j, 5); G.buyUpgrade(s, j); G.setSpeed(s, j as any); });
  }
  check(s, 'after junk');
  assert.equal(s.speed, 1);
  // no-cash buys: nothing happens, cash stays >= 0
  s.cash = 0;
  for (const j of G.JOBS) assert.equal(G.hire(s, j.id), false);
  for (const u of G.UPGRADES) assert.equal(G.buyUpgrade(s, u.id), false);
  assert.equal(P.acceptProject(s), false);
  check(s, 'no cash');
  // double taps: the same buy twice in one millisecond only buys what cash allows
  s.cash = G.hireCost(s, 'ext');
  assert.equal(G.hire(s, 'ext'), true);
  assert.equal(G.hire(s, 'ext'), false);
  check(s, 'double hire');
  // 3000 taps in one frame
  for (let i = 0; i < 3000; i++) G.tap(s, 'ext');
  check(s, 'tap flood');
  // huge offline gaps: a year, then a decade, then the clock going backwards, then NaN time
  away(b, 365 * 86400, 'year');
  away(b, 3650 * 86400, 'decade');
  b.t -= 5 * 86400e3; L.frame(s, b.t); check(s, 'clock back');
  L.frame(s, NaN); L.frame(s, Infinity); check(s, 'NaN clock');
  b.t += 2000; L.frame(s, b.t); check(s, 'after NaN');
  // max-out: absurd cash must not overflow anything or show e-notation
  s.cash = G.BALANCE.maxCash; G.addCash(s, 1e300); check(s, 'max cash');
  for (let i = 0; i < 2000; i++) { const o = G.managerOptions(s.cash, s)[0]; if (!o) break; o.kind === 'hire' ? G.hire(s, o.id) : G.buyUpgrade(s, o.id); }
  b.t += 1000; L.frame(s, b.t); check(s, 'maxed out');
});

test("break attempts: old saves (v1, v2 like Mike's, v3, garbage) load and play a session cleanly", () => {
  const saves = [
    JSON.stringify({ v: 1, cash: 500, lastSeen: T0 - 3600e3, upgrades: { truck: 2 }, techs: 3 }),
    JSON.stringify({ v: 2, cash: 3.2e9, totalEarned: 9e10, lastSeen: T0 - 3 * 86400e3, rng: 77,
      jobs: { extinguisher: { unlocked: true, techs: 480, out: 470 }, alarm: { unlocked: true, techs: 310, out: 300 }, annual: { unlocked: true, techs: 220, out: 220 }, sprinkler: { unlocked: true, techs: 95, out: 90 } },
      upgrades: { estimator: 5, truck: 20, tools: 18, hands: 12, pickup: 1, cargo: 1, kit: 1, gauges: 1, admin: 4 },
      clients: { corner: true, plaza: true, school: true, office: true }, estClock: 12, rushIn: 30 }),
    JSON.stringify({ v: 3, cash: 1e6, rep: 50000, totalEarned: 1e7, lastSeen: T0, rng: 3, jobs: { extinguisher: { unlocked: true, techs: 20, out: 20 } }, upgrades: { manager: 2 }, clients: { corner: true, plaza: true, school: true } }),
    '{"v":4,"cash":"lots","jobs":null,"rep":-5,"speed":99,"stats":7}',
    'not json at all',
    JSON.stringify({ v: 99, cash: NaN }),
  ];
  saves.forEach((raw, i) => {
    const b = newBot(20 + i, raw);
    check(b.s, 'loaded save ' + i);
    away(b, 3600, 'save ' + i);
    session(b, 600, 3, 'save ' + i);
  });
});

test('break attempts: stacked Fridays (real Friday + in-game Friday + signature call + rush + GC + Kyle all at once)', () => {
  const fri = new Date(2026, 11, 11, 15).getTime(); // a real Friday afternoon
  const b = newBot(31);
  b.t = fri; b.s.lastSeen = fri;
  const s = b.s;
  s.cash = 1e9; G.addRep(s, G.clientRepNeeded('hospital'));
  for (const j of G.JOBS) { s.jobs[j.id].unlocked = true; s.jobs[j.id].techs = 30; s.jobs[j.id].out = 30; }
  s.upgrades.manager = 3;
  // walk the in-game calendar to a Friday
  for (let i = 0; i < 20 && G.gameDay(s).dow !== 5; i++) G.tickCalendar(s, G.CALENDAR.dayMinutes * 60);
  assert.equal(G.gameDay(s).dow, 5);
  assert.equal(G.fridayLevel(s, fri), 2, 'stacked');
  const rule = G.mikeRuleFor(s, fri);
  for (const v of Object.values(rule)) assert.ok(Number.isFinite(v as number));
  assert.ok(rule.callChance <= 1 && rule.minGap > 0);
  s.mikeIn = 0; s.rushIn = 0; s.gcIn = 0; s.kyleIn = 0; s.inspIn = 0; s.reviewIn = 0;
  for (let i = 0; i < 1800; i++) {
    liveSecond(b, 3);
    if (i % 5 === 0) check(b.s, 'stacked friday ' + i);
  }
  assert.ok(b.s.daysRuined >= 1 && b.s.fridaysRuined >= 1, 'Mike ruined a Friday');
});

test('full start-to-finish playthrough: a fresh game, played like a person (sessions, breaks, overnight), reaches every client and the last trade, with the manager and Coordinator bought', () => {
  // v0.5: 10x speed compresses the whole game (that is what it is for), so the pacing playthrough plays at 1x;
  // the speed button gets its own runs above.
  const b = newBot(77); b.at1x = true;
  let sessions = 0;
  while (G.unlockedClients(b.s).length < G.CLIENTS.length && sessions < 200) {
    session(b, 900, 2, 'playthrough s' + sessions);
    away(b, sessions % 4 === 3 ? 9 * 3600 : 2 * 3600, 'playthrough');
    sessions++;
  }
  assert.equal(G.unlockedClients(b.s).length, G.CLIENTS.length, `finished in ${sessions} sessions`);
  for (const j of G.JOBS) assert.ok(b.s.jobs[j.id].unlocked, j.id + ' unlocked');
  assert.ok(b.s.upgrades.manager > 0 && b.s.upgrades.coordinator > 0);
  assert.ok(b.s.ach.length >= 5, 'some achievements on the way: ' + b.s.ach.length);
  console.log(`# playthrough: ${sessions} sessions, ${(b.liveSec / 3600).toFixed(1)}h live, ${b.s.ach.length} achievements`);
  assert.ok(sessions >= 3, 'not a one-sitting game');
});
