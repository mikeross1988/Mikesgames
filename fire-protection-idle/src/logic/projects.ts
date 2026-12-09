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
/** Techs of a trade free for a project (not on Mike's call). Trade ids are crew ids. */
export function tradeTechs(s: GameState, trade: string): number {
  const st = s.jobs[trade];
  return st ? Math.max(0, st.techs - (s.mike && s.mike.pulledJob === trade ? 1 : 0)) : 0;
}
const crewOf = (p: { trade: string; techs: number; crew?: Record<string, number> }) => (p.crew && Object.keys(p.crew).length ? p.crew : { [p.trade]: p.techs });
/** Projects at clients you have. Electrician installs are offered even before you hire one (that's how you learn you need them). */
export function available(s: GameState): ProjectDef[] {
  return PROJECTS.filter((p) => s.clients[p.client] && Object.keys(crewOf(p)).every((t) => t === 'elec' || G.fedWork(s, t).length > 0));
}
export function makeOffer(s: GameState, id: string): GcOffer | null {
  const p = PROJECTS.find((x) => x.id === id);
  if (!p) return null;
  const crew = crewOf(p);
  const tapBest = Math.max(1, ...Object.keys(crew).map((t) => G.tapValue(s, t)), G.tapValue(s, G.bestTapJob(s)));
  const pay = Math.max(G.incomeRate(s) * p.payIncomeSeconds, tapBest * p.payTaps, 1);
  const rep = Math.max(1, G.tapRep(s, G.bestTapJob(s))) * p.repJobs * G.repMult(s);
  const techs = Object.values(crew).reduce((a, b) => a + b, 0);
  return { id: p.id, name: p.name, trade: p.trade, crew: { ...crew }, client: p.client, techs, seconds: p.seconds, pay, rep, gc: p.gc, pitch: p.pitch, left: PB.offerSeconds };
}
export function canAccept(s: GameState): boolean {
  const o = s.gcOffer;
  return !!o && !s.gc && Object.entries(o.crew || { [o.trade]: o.techs }).every(([t, n]) => tradeTechs(s, t) >= n);
}
/** Pull techs from each trade the project needs: idle ones first (they get sent out), then working ones. */
export function acceptProject(s: GameState): boolean {
  if (!canAccept(s)) return false;
  const o = s.gcOffer!;
  const pulled: Record<string, number> = {};
  for (const [t, n] of Object.entries(o.crew || { [o.trade]: o.techs })) {
    let need = n;
    const k = Math.min(need, G.idleTechs(s, t));
    if (k > 0) { G.dispatch(s, t, k); pulled[t] = k; need -= k; }
    if (need > 0) {
      const free = s.jobs[t].out - (pulled[t] || 0) - (s.mike && s.mike.pulledJob === t ? 1 : 0);
      const k2 = Math.min(need, Math.max(0, free));
      pulled[t] = (pulled[t] || 0) + k2; need -= k2;
    }
    if (need > 0) return false; // cannot happen after canAccept, but never half-accept
  }
  s.gc = { offer: o, left: o.seconds, pulled };
  s.gcOffer = null;
  return true;
}
/** Service Manager: takes a waiting GC project that needs electricians when the crew can staff it, so it doesn't expire unused.
 *  Projects without electricians stay the player's call. */
export function managerTakesProject(s: GameState): boolean {
  if (!((s.upgrades.manager || 0) > 0) || !s.gcOffer || s.gc) return false;
  if (!(Object.keys(s.gcOffer.crew || { [s.gcOffer.trade]: 1 }).includes('elec'))) return false;
  return acceptProject(s);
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
