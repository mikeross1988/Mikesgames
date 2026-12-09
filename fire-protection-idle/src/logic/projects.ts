// GC projects: one-off jobs from general contractors (S537 verifications, retrofits, acceptance tests).
// Accepting ties up techs of one trade for a while; they come back with a lump sum and reputation.
// Live play only. Pure: no DOM, no clock.
import projectsData from '../data/projects.json' with { type: 'json' };
import * as G from './game.ts';
import type { GameState, GcOffer } from './types.ts';

export type ProjectDef = (typeof projectsData)[number];
export const PROJECTS = projectsData as ProjectDef[];
const PB = G.BALANCE.projects;
const gap = (s: GameState) => PB.minGap + G.nextRand(s) * (PB.maxGap - PB.minGap);
const tradeJobs = (s: GameState, trade: string) => G.JOBS.filter((j) => j.trade === trade && s.jobs[j.id].unlocked);
/** Techs of a trade free for a project (not on Mike's call). */
export function tradeTechs(s: GameState, trade: string): number {
  return tradeJobs(s, trade).reduce((n, j) => n + s.jobs[j.id].techs - (s.mike && s.mike.pulledJob === j.id ? 1 : 0), 0);
}
export function available(s: GameState): ProjectDef[] {
  return PROJECTS.filter((p) => s.clients[p.client] && tradeJobs(s, p.trade).length > 0);
}
export function makeOffer(s: GameState, id: string): GcOffer | null {
  const p = PROJECTS.find((x) => x.id === id);
  if (!p) return null;
  const jobs = tradeJobs(s, p.trade);
  const best = jobs.length ? jobs.reduce((a, b) => (b.baseValue > a.baseValue ? b : a)) : G.JOBS[0];
  const pay = Math.max(G.incomeRate(s) * p.payIncomeSeconds, G.tapValue(s, best.id) * p.payTaps, 1);
  const rep = best.rep * p.repJobs * G.repMult(s);
  return { id: p.id, name: p.name, trade: p.trade, client: p.client, techs: p.techs, seconds: p.seconds, pay, rep, gc: p.gc, pitch: p.pitch, left: PB.offerSeconds };
}
export function canAccept(s: GameState): boolean {
  const o = s.gcOffer;
  return !!o && !s.gc && tradeTechs(s, o.trade) >= o.techs;
}
/** Pull techs: idle ones first (they get sent out), then working ones. */
export function acceptProject(s: GameState): boolean {
  if (!canAccept(s)) return false;
  const o = s.gcOffer!;
  let need = o.techs;
  const pulled: Record<string, number> = {};
  const jobs = tradeJobs(s, o.trade);
  for (const j of jobs) { if (need <= 0) break; const k = Math.min(need, G.idleTechs(s, j.id)); if (k > 0) { G.dispatch(s, j.id, k); pulled[j.id] = (pulled[j.id] || 0) + k; need -= k; } }
  for (const j of jobs) {
    if (need <= 0) break;
    const free = s.jobs[j.id].out - (pulled[j.id] || 0) - (s.mike && s.mike.pulledJob === j.id ? 1 : 0);
    const k = Math.min(need, Math.max(0, free));
    if (k > 0) { pulled[j.id] = (pulled[j.id] || 0) + k; need -= k; }
  }
  if (need > 0) return false; // cannot happen after canAccept, but never half-accept
  s.gc = { offer: o, left: o.seconds, pulled };
  s.gcOffer = null;
  return true;
}
export function declineProject(s: GameState) {
  s.gcOffer = null;
  s.gcIn = gap(s);
}
export interface ProjectTick { offered: GcOffer | null; done: { name: string; pay: number; rep: number } | null; expired: boolean }
export function tickProjects(s: GameState, dt: number): ProjectTick {
  const out: ProjectTick = { offered: null, done: null, expired: false };
  if (!(dt > 0) || !Number.isFinite(dt)) return out;
  if (s.gc) {
    s.gc.left -= dt;
    if (s.gc.left <= 0) {
      const o = s.gc.offer;
      s.gc = null;
      const pay = G.addCash(s, o.pay);
      G.addRep(s, o.rep);
      s.gcIn = gap(s);
      s.stats.gcDone++;
      out.done = { name: o.name, pay, rep: o.rep };
    }
    return out;
  }
  if (s.gcOffer) {
    s.gcOffer.left -= dt;
    if (s.gcOffer.left <= 0) { s.gcOffer = null; s.gcIn = gap(s); out.expired = true; }
    return out;
  }
  s.gcIn -= dt;
  if (s.gcIn > 0) return out;
  const av = available(s);
  if (!av.length) { s.gcIn = gap(s); return out; }
  const p = av[Math.min(av.length - 1, Math.floor(G.nextRand(s) * av.length))];
  s.gcOffer = makeOffer(s, p.id);
  out.offered = s.gcOffer;
  return out;
}
