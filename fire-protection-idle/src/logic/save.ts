import balance from '../data/balance.json' with { type: 'json' };
import { newGame, JOBS, UPGRADES, CLIENTS, checkUnlocks, MIKE } from './game.ts';
import type { GameState } from './types.ts';

export const SAVE_VERSION: number = balance.saveVersion; // 4
export const SAVE_KEY: string = balance.saveKey;

export function serialize(s: GameState): string {
  return JSON.stringify({ v: SAVE_VERSION, cash: s.cash, rep: s.rep, totalEarned: s.totalEarned, lastSeen: s.lastSeen, rng: s.rng, jobs: s.jobs, upgrades: s.upgrades, clients: s.clients, estClock: s.estClock, rushIn: s.rushIn, daysRuined: s.daysRuined, fridaysRuined: s.fridaysRuined, mikeIn: s.mikeIn, managerWait: s.managerWait, buyLog: s.buyLog, gcIn: s.gcIn, gcPulled: s.gc ? s.gc.pulled : undefined, gameClock: s.gameClock, kyleIn: s.kyleIn, kyleFireAttempts: s.kyleFireAttempts, speed: s.speed, inspIn: s.inspIn, reviewIn: s.reviewIn, stars: s.stars, stats: s.stats, ach: s.ach, tutorial: s.tutorial, seen: s.seen });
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
  if (ver !== 1 && ver !== 2 && ver !== 3 && ver !== 4) return fresh();
  if (typeof d.jobs !== 'object' || !d.jobs || typeof d.upgrades !== 'object' || !d.upgrades) return fresh();
  const s = newGame(nowMs, 1);
  s.cash = num(d.cash, 0, balance.maxCash, 0);
  s.totalEarned = num(d.totalEarned, 0, balance.maxCash * 1000, 0);
  s.lastSeen = num(d.lastSeen, 0, nowMs, nowMs);
  s.rng = num(d.rng, 0, 4294967295, 1) >>> 0;
  for (const j of JOBS) {
    const sj = d.jobs[j.id];
    if (sj && typeof sj === 'object') {
      s.jobs[j.id].unlocked = s.jobs[j.id].unlocked || sj.unlocked === true;
      const techs = Math.floor(num(sj.techs, 0, balance.maxTechsPerJob, 0));
      s.jobs[j.id].techs = techs;
      // v1 had no dispatch: everyone hired was working.
      s.jobs[j.id].out = ver === 1 ? techs : Math.floor(num(sj.out, 0, techs, 0));
      // a GC project in progress is not saved: its pulled techs come back idle
      const pulled = d.gcPulled && typeof d.gcPulled === 'object' ? Math.floor(num(d.gcPulled[j.id], 0, techs, 0)) : 0;
      s.jobs[j.id].out = Math.max(0, s.jobs[j.id].out - pulled);
    }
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
  s.speed = [1, 2, 4].includes(d.speed) ? d.speed : 1;
  s.inspIn = num(d.inspIn, 0, 10000, s.inspIn);
  s.reviewIn = num(d.reviewIn, 0, 10000, s.reviewIn);
  if (d.stars && typeof d.stars === 'object') for (const c of CLIENTS) if (typeof d.stars[c.id] === 'number') s.stars[c.id] = num(d.stars[c.id], 1, 5, 4);
  if (d.stats && typeof d.stats === 'object') for (const k of Object.keys(s.stats) as (keyof typeof s.stats)[]) s.stats[k] = Math.floor(num(d.stats[k], 0, 1e15, 0));
  if (ver < 4) {
    // returning players: no tutorial, and no first-buy bubbles for things they already own
    s.tutorial = -1;
    s.seen = [...UPGRADES.filter((u) => s.upgrades[u.id] > 0).map((u) => u.id), ...JOBS.filter((j) => s.jobs[j.id].techs > 0).map((j) => 'hire:' + j.id)];
  } else {
    s.tutorial = typeof d.tutorial === 'number' && Number.isFinite(d.tutorial) ? Math.max(-1, Math.min(100, Math.floor(d.tutorial))) : -1;
    s.seen = Array.isArray(d.seen) ? d.seen.filter((x: unknown) => typeof x === 'string').slice(0, 200) : [];
  }
  s.ach = Array.isArray(d.ach) ? d.ach.filter((x: unknown) => typeof x === 'string').slice(0, 100) : [];
  const log = Array.isArray(d.buyLog) ? d.buyLog : [];
  s.buyLog = log.filter((e: any) => e && typeof e.text === 'string' && typeof e.cost === 'number' && Number.isFinite(e.cost)).slice(0, 10).map((e: any) => ({ text: String(e.text).slice(0, 80), cost: Math.max(0, e.cost) }));

  checkUnlocks(s);
  return { ok: true, state: s };
}
