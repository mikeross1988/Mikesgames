import balance from '../data/balance.json' with { type: 'json' };
import { newGame, JOBS, UPGRADES, CLIENTS, checkUnlocks, MIKE, SPEEDS, hasLadder, RANK_MULT, fitCrew } from './game.ts';
import type { GameState } from './types.ts';

export const SAVE_VERSION: number = balance.saveVersion; // 5
/** v1-v4 job ids -> v0.5 trade crew (and the rank those techs come over at). */
export const LEGACY_JOBS: Record<string, { crew: string; rank: number }> = {
  extinguisher: { crew: 'ext', rank: 0 }, emlight_m: { crew: 'fa', rank: 0 }, alarm: { crew: 'fa', rank: 0 }, repairs: { crew: 'fa', rank: 1 }, annual: { crew: 'fa', rank: 1 },
  emlight_a: { crew: 'fa', rank: 0 }, sprinkler: { crew: 'spr', rank: 0 }, nfpa25q: { crew: 'spr', rank: 1 }, nfpa25a: { crew: 'spr', rank: 1 }, pump: { crew: 'spr', rank: 2 },
};
export const SAVE_KEY: string = balance.saveKey;

export function serialize(s: GameState): string {
  return JSON.stringify({ v: SAVE_VERSION, cash: s.cash, rep: s.rep, totalEarned: s.totalEarned, lastSeen: s.lastSeen, rng: s.rng, jobs: s.jobs, upgrades: s.upgrades, clients: s.clients, estClock: s.estClock, rushIn: s.rushIn, daysRuined: s.daysRuined, fridaysRuined: s.fridaysRuined, mikeIn: s.mikeIn, managerWait: s.managerWait, buyLog: s.buyLog, gcIn: s.gcIn, gcPulled: s.gc ? s.gc.pulled : undefined, gameClock: s.gameClock, kyleIn: s.kyleIn, kyleFireAttempts: s.kyleFireAttempts, speed: s.speed, inspIn: s.inspIn, reviewIn: s.reviewIn, stars: s.stars, stats: s.stats, ach: s.ach, tutorial: s.tutorial, seen: s.seen, mikeCalls: s.mikeCalls });
}

const num = (x: unknown, lo: number, hi: number, dflt: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : dflt;

/** Never throws. Bad / unknown-version data gives a fresh game with ok=false.
 *  Version 1 (v0.1) saves migrate: every hired tech is treated as already dispatched.
 *  Version 2 (v0.2) saves migrate: ids were kept stable through the v0.3 renames, bought clients and
 *  jobs stay unlocked, and reputation is credited up to the biggest client already owned. */
export function deserialize(raw: string | null, nowMs: number): { ok: boolean; state: GameState } {
  const fresh = () => ({ ok: false, state: newGame(nowMs, (nowMs >>> 0) || 1) });
  if (!raw) return fresh();
  let d: any;
  try { d = JSON.parse(raw); } catch { return fresh(); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return fresh();
  const ver = d.v;
  if (ver !== 1 && ver !== 2 && ver !== 3 && ver !== 4 && ver !== 5) return fresh();
  if (typeof d.jobs !== 'object' || !d.jobs || typeof d.upgrades !== 'object' || !d.upgrades) return fresh();
  const s = newGame(nowMs, 1);
  s.cash = num(d.cash, 0, balance.maxCash, 0);
  s.totalEarned = num(d.totalEarned, 0, balance.maxCash * 1000, 0);
  s.lastSeen = num(d.lastSeen, 0, nowMs, nowMs);
  s.rng = num(d.rng, 0, 4294967295, 1) >>> 0;
  const pulledOf = (id: string) => (d.gcPulled && typeof d.gcPulled === 'object' ? Math.max(0, Math.floor(num(d.gcPulled[id], 0, 1e6, 0))) : 0);
  if (ver >= 5) {
    for (const j of JOBS) {
      const sj = d.jobs[j.id];
      if (!sj || typeof sj !== 'object') continue;
      const st = s.jobs[j.id];
      st.techs = Math.floor(num(sj.techs, 0, balance.maxTechsPerJob, 0));
      st.out = Math.max(0, Math.floor(num(sj.out, 0, st.techs, 0)) - pulledOf(j.id)); // a GC project in progress is not saved
      st.sen = Math.floor(num(sj.sen, 0, st.techs, 0));
      st.cred = Math.floor(num(sj.cred, 0, st.techs - st.sen, 0));
      if (Array.isArray(sj.rk) && sj.rk.length === st.techs && sj.rk.length <= 1000 && sj.rk.every((r: unknown) => r === 0 || r === 1 || r === 2)) st.rk = sj.rk.slice();
      const m = num(sj.mult, 1, 1e12, 1); if (m > 1) st.mult = m; // crew bonus from a fitted old crew (v0.6.0 final)
      const off = Math.floor(num((sj as any).hireOff, 0, st.techs, 0));
      if (off > 0) st.hireOff = off; else delete st.hireOff;
    }
  } else {
    // v0.5: the screen is the four trades. Every old job's techs join their trade; techs from jobs that need a
    // credential (S536 annuals, FA repairs, NFPA 25) come over credentialed, fire pump techs come over senior.
    for (const [old, to] of Object.entries(LEGACY_JOBS)) {
      const sj = d.jobs[old];
      if (!sj || typeof sj !== 'object') continue;
      const techs = Math.floor(num(sj.techs, 0, balance.maxTechsPerJob, 0));
      const out = ver === 1 ? techs : Math.max(0, Math.floor(num(sj.out, 0, techs, 0)) - pulledOf(old)); // v1 had no dispatch
      const st = s.jobs[to.crew];
      const room = Math.max(0, balance.maxTechsPerJob - st.techs), k = Math.min(techs, room);
      st.techs += k; st.out += Math.min(out, k);
      if (to.rank === 1) st.cred += k; else if (to.rank === 2) st.sen += k;
    }
  }
  // v0.6: extinguisher techs have no ranks. An old ranked crew becomes plain techs worth the same (cred x2, senior x4).
  for (const j of JOBS) {
    const st = s.jobs[j.id];
    if (hasLadder(j.id) || !(st.cred || st.sen)) { if (!hasLadder(j.id)) { st.cred = 0; st.sen = 0; } continue; }
    const sen = Math.min(st.sen, st.techs), cred = Math.min(st.cred, st.techs - sen), M = RANK_MULT;
    const techs = Math.min(balance.maxTechsPerJob, Math.round(st.techs + cred * (M[1] - 1) + sen * (M[2] - 1)));
    st.out = st.techs > 0 ? Math.min(techs, Math.round(st.out * techs / st.techs)) : 0;
    if (j.id === 'ext') st.hireOff = (st.hireOff || 0) + Math.max(0, techs - st.techs); // v0.6.0: next hire is priced off the old headcount
    st.techs = techs; st.cred = 0; st.sen = 0;
  }
  // v0.3 renamed the Estimator to the Service Manager (id 'estimator' -> 'manager').
  const legacy: Record<string, string> = { manager: 'estimator' };
  for (const u of UPGRADES) {
    const v = d.upgrades[u.id] ?? (legacy[u.id] ? d.upgrades[legacy[u.id]] : undefined);
    s.upgrades[u.id] = Math.floor(num(v, 0, u.maxLevel, 0));
  }
  if (ver >= 2) {
    const dc = d.clients && typeof d.clients === 'object' ? d.clients : {};
    for (const c of CLIENTS) s.clients[c.id] = c.rep <= 0 || dc[c.id] === true;
    s.estClock = num(d.estClock, 0, 3600, 0);
    s.rushIn = num(d.rushIn, 0, 1000, balance.rush.firstDelay);
  }
  if (ver >= 3) s.rep = num(d.rep, 0, balance.maxCash, 0);
  // v0.4 raised the reputation ladder: a save keeps its clients and gets rep up to what they now need
  s.rep = Math.max(s.rep, ...CLIENTS.filter((c) => s.clients[c.id]).map((c) => c.rep));
  s.fridaysRuined = Math.floor(num(d.fridaysRuined, 0, 1e12, 0));
  s.daysRuined = Math.floor(num(d.daysRuined, 0, 1e12, s.fridaysRuined));
  s.mikeIn = num(d.mikeIn, 0, 10000, MIKE.firstDelay);
  s.managerWait = num(d.managerWait, 0, 1e6, 0);
  s.gcIn = num(d.gcIn, 0, 10000, balance.projects.firstDelay);
  s.gameClock = num(d.gameClock, 0, 1e15, 0);
  s.kyleIn = num(d.kyleIn, 0, 10000, s.kyleIn);
  s.kyleFireAttempts = Math.floor(num(d.kyleFireAttempts, 0, 1e12, 0));
  s.speed = SPEEDS.includes(d.speed) ? d.speed : d.speed === 4 ? 5 : 1; // v0.4 had 4x; v0.5 has 1/2/5/10
  s.inspIn = num(d.inspIn, 0, 10000, s.inspIn);
  s.reviewIn = num(d.reviewIn, 0, 10000, s.reviewIn);
  if (d.stars && typeof d.stars === 'object') for (const c of CLIENTS) if (typeof d.stars[c.id] === 'number') s.stars[c.id] = num(d.stars[c.id], 1, 5, 4);
  if (d.stats && typeof d.stats === 'object') {
    for (const k of Object.keys(s.stats) as (keyof typeof s.stats)[]) s.stats[k] = Math.floor(num(d.stats[k], 0, 1e15, 0));
    if (ver < 5) s.stats.speedMax = 0; // 4x was not the top speed any more
  }
  s.mikeCalls = Math.floor(num(d.mikeCalls, 0, 1e12, 0));
  // a save that has never had a Mike call (old versions) meets him 75-90s after loading, however long its old timer was
  if (s.mikeCalls === 0) s.mikeIn = Math.min(s.mikeIn, MIKE.firstDelay + 15 * ((s.rng >>> 0) % 1000) / 1000);
  if (ver < 4) {
    // returning players: no tutorial, and no first-buy bubbles for things they already own
    s.tutorial = -1;
    s.seen = [...UPGRADES.filter((u) => s.upgrades[u.id] > 0).map((u) => u.id), ...JOBS.filter((j) => s.jobs[j.id].techs > 0).map((j) => 'hire:' + j.id)];
  } else {
    s.tutorial = typeof d.tutorial === 'number' && Number.isFinite(d.tutorial) ? Math.max(-1, Math.min(100, Math.floor(d.tutorial))) : -1;
    s.seen = Array.isArray(d.seen) ? d.seen.filter((x: unknown) => typeof x === 'string').slice(0, 200) : [];
    if (ver < 5) s.seen = [...new Set(s.seen.map((x: string) => (x.startsWith('hire:') && LEGACY_JOBS[x.slice(5)] ? 'hire:' + LEGACY_JOBS[x.slice(5)].crew : x)))];
  }
  s.ach = Array.isArray(d.ach) ? d.ach.filter((x: unknown) => typeof x === 'string').slice(0, 100) : [];
  const log = Array.isArray(d.buyLog) ? d.buyLog : [];
  s.buyLog = log.filter((e: any) => e && typeof e.text === 'string' && typeof e.cost === 'number' && Number.isFinite(e.cost)).slice(0, 10).map((e: any) => ({ text: String(e.text).slice(0, 80), cost: Math.max(0, e.cost) }));

  checkUnlocks(s);
  // v0.6.0 final: crews over the cap (old mass-hired saves) become ranks, then a crew bonus. No income lost.
  for (const j of JOBS) fitCrew(s, j.id);
  return { ok: true, state: s };
}
