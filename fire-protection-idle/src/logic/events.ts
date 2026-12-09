// Inspector visits, client reviews and joke achievements. Live play only (achievements check anytime). Pure.
import eventsData from '../data/events.json' with { type: 'json' };
import * as G from './game.ts';
import type { GameState } from './types.ts';

const IN = eventsData.inspector, RV = eventsData.reviews;
export const ACHIEVEMENTS = eventsData.achievements;
export const stars = (s: GameState, id: string) => (s.stars && s.stars[id] != null ? s.stars[id] : 4);
export const avgStars = G.avgStars;
const setStars = (s: GameState, id: string, v: number) => { s.stars[id] = Math.round(Math.max(1, Math.min(5, v)) * 10) / 10; };

/** Share of the services a client buys that have at least one tech working right now. */
export function coverage(s: GameState, client: string): number {
  const c = G.clientDef(client);
  if (!c) return 0;
  // a service is covered when its trade has a tech out who is ranked high enough for that work
  const svc = c.services.map((id) => G.workDef(id)).filter((w) => !!w);
  if (!svc.length) return 0;
  return svc.filter((w) => G.workingByRank(s, w!.crew).some((n, r) => n > 0 && r >= w!.minRank) && G.rankRate(s, w!.crew, 2) > 0).length / svc.length;
}
const pickClient = (s: GameState) => { const open = G.unlockedClients(s); return open[Math.min(open.length - 1, Math.floor(G.nextRand(s) * open.length))]; };

export interface Visit { client: string; passed: boolean; fine: number; rep: number; line: string }
export function visit(s: GameState, client: string, passed: boolean): Visit {
  if (passed) {
    const rep = Math.max(1, G.tapRep(s, G.bestTapJob(s))) * IN.passRepJobs * G.repMult(s);
    G.addRep(s, rep);
    setStars(s, client, stars(s, client) + IN.passStar);
    s.stats.inspPass++;
    return { client, passed, fine: 0, rep, line: G.pickLine(s, IN.pass) };
  }
  const fine = Math.max(0, Math.min(s.cash * IN.fineCashShare, G.incomeRate(s) * IN.fineIncomeSeconds));
  s.cash = Math.max(0, s.cash - fine);
  setStars(s, client, stars(s, client) - IN.failStar);
  s.stats.inspFail++;
  return { client, passed, fine, rep: 0, line: G.pickLine(s, IN.fail) };
}
export function tickInspector(s: GameState, dt: number): { visit: Visit | null } {
  if (!(dt > 0) || !Number.isFinite(dt)) return { visit: null };
  s.inspIn -= dt;
  if (s.inspIn > 0) return { visit: null };
  s.inspIn = IN.minGap + G.nextRand(s) * (IN.maxGap - IN.minGap);
  const c = pickClient(s);
  const p = IN.basePass + (1 - IN.basePass) * coverage(s, c);
  return { visit: visit(s, c, G.nextRand(s) < p) };
}

export interface Review { client: string; stars: number; quote: string }
export function tickReviews(s: GameState, dt: number): { review: Review | null } {
  if (!(dt > 0) || !Number.isFinite(dt)) return { review: null };
  s.reviewIn -= dt;
  if (s.reviewIn > 0) return { review: null };
  s.reviewIn = RV.minGap + G.nextRand(s) * (RV.maxGap - RV.minGap);
  const c = pickClient(s);
  const st = Math.max(1, Math.min(5, Math.round(1 + 4 * coverage(s, c) + (G.nextRand(s) - 0.5))));
  setStars(s, c, stars(s, c) * (1 - RV.weightNew) + st * RV.weightNew);
  s.stats.reviews++;
  return { review: { client: c, stars: st, quote: G.pickLine(s, (RV.quotes as Record<string, string[]>)[String(st)]) } };
}

function statValue(s: GameState, stat: string): number {
  if (stat.startsWith('upg:')) return s.upgrades[stat.slice(4)] || 0;
  if (stat === 'daysRuined' || stat === 'fridaysRuined' || stat === 'kyleFireAttempts') return (s as any)[stat] || 0;
  if (stat === 'maxStars') return Math.max(0, ...G.unlockedClients(s).map((id) => stars(s, id)));
  if (stat === 'idle') return G.JOBS.reduce((n, j) => n + Math.max(0, G.idleTechs(s, j.id)), 0);
  return (s.stats as Record<string, number>)[stat] || 0;
}
/** Newly earned achievements (each once). */
export function checkAchievements(s: GameState) {
  const got = [];
  for (const a of ACHIEVEMENTS) if (!s.ach.includes(a.id) && statValue(s, a.stat) >= a.min) { s.ach.push(a.id); got.push(a); }
  return got;
}
