// Cosmetic city map logic. Pure and headless-testable: van routes follow the road grid and
// van positions come only from the clock and the job cycle.
import map from '../data/map.json' with { type: 'json' };
import * as G from './game.ts';

export type Rect = { x: number; y: number; w: number; h: number };
export type Pt = { x: number; y: number };
export interface Slot { building: string; slot: number; curb: Pt; dir: 'h' | 'v'; path: Pt[]; rect: Rect }
export interface Pose { rect: Rect; phase: 'out' | 'work' | 'back'; facing: 'left' | 'right' | 'up' | 'down'; progress: number; cycle: number; s: number; path: Pt[] }
export interface FleetVan { job: string; slot: Slot; cycleSeconds: number; offset: number; mike?: boolean }

export const MAP = map;
const LANE = 8, MIN_GAP = 4, OUT = 0.2, WORK_END = 0.8;
type Road = (typeof map.roads)[number];
const center = (r: Road) => (r.dir === 'h' ? r.y + r.h / 2 : r.x + r.w / 2);
const len = (a: Pt, b: Pt) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const insideRect = (p: Pt, r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
export const onRoad = (p: Pt) => map.roads.some((r) => insideRect(p, r));
const overlapArea = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inflate = (r: Rect, g: number): Rect => ({ x: r.x - g, y: r.y - g, w: r.w + 2 * g, h: r.h + 2 * g });
const tooClose = (a: Rect, b: Rect) => overlapArea(a, inflate(b, MIN_GAP)) > 0;

/** Right-hand traffic: offset from the centre line, perpendicular to travel. */
export function laneShift(dir: 'h' | 'v', sgn: number): Pt {
  return dir === 'h' ? { x: 0, y: sgn > 0 ? LANE : -LANE } : { x: sgn > 0 ? -LANE : LANE, y: 0 };
}
function toward(b: Rect, road: Road): Pt {
  if (road.dir === 'h') return { x: 0, y: b.y + b.h / 2 < center(road) ? -LANE : LANE };
  return { x: b.x + b.w / 2 < center(road) ? -LANE : LANE, y: 0 };
}

export function vanRect(p: Pt, dir: 'h' | 'v', shift: Pt = { x: 0, y: 0 }): Rect {
  const w = dir === 'h' ? map.van.w : map.van.vw, h = dir === 'h' ? map.van.h : map.van.vh;
  return { x: Math.round(p.x + shift.x - w / 2), y: Math.round(p.y + shift.y - h / 2), w, h };
}

function clampOnRoad(p: Pt, road: Road): Pt {
  if (road.dir === 'h') return { x: Math.min(Math.max(p.x, road.x + map.van.w / 2), road.x + road.w - map.van.w / 2), y: center(road) };
  return { x: center(road), y: Math.min(Math.max(p.y, road.y + map.van.vh / 2), road.y + road.h - map.van.vh / 2) };
}

/** Nearest point on any road centre line to a building, kept far enough from map edges for a van. */
function curbFor(b: Rect): { pt: Pt; road: Road } {
  let best: { pt: Pt; road: Road; d: number } | null = null;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  for (const r of map.roads) {
    const pt = clampOnRoad(r.dir === 'h' ? { x: cx, y: 0 } : { x: 0, y: cy }, r);
    const c = center(r);
    const d = r.dir === 'h' ? Math.max(0, Math.max(b.y - c, c - (b.y + b.h))) : Math.max(0, Math.max(b.x - c, c - (b.x + b.w)));
    if (!best || d < best.d) best = { pt, road: r, d };
  }
  return { pt: best!.pt, road: best!.road };
}
export const intersections = (): Pt[] => {
  const out: Pt[] = [];
  for (const h of map.roads.filter((r) => r.dir === 'h')) for (const v of map.roads.filter((r) => r.dir === 'v')) out.push({ x: center(v), y: center(h) });
  return out;
};
/** Shortest route along road centre lines (tiny graph: intersections + the two end points). */
export function route(a: Pt, b: Pt): Pt[] {
  const nodes: Pt[] = [a, b, ...intersections()];
  const roadsOf = (p: Pt) => map.roads.filter((r) => (r.dir === 'h' ? p.y === center(r) && p.x >= r.x && p.x <= r.x + r.w : p.x === center(r) && p.y >= r.y && p.y <= r.y + r.h));
  const n = nodes.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), done = Array(n).fill(false);
  dist[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break;
    done[u] = true;
    const ru = roadsOf(nodes[u]);
    for (let v = 0; v < n; v++) {
      if (done[v] || v === u) continue;
      if (!roadsOf(nodes[v]).some((r) => ru.includes(r))) continue;
      const d = dist[u] + len(nodes[u], nodes[v]);
      if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
  }
  const path: Pt[] = [];
  for (let i = 1; i >= 0; i = prev[i]) { path.unshift(nodes[i]); if (i === 0) break; }
  return path[0] === a ? path : [a, b];
}

function shopDocks(): Pt[] {
  const { road } = curbFor(map.shop);
  const lo = road.dir === 'v' ? road.y + map.van.vh / 2 : road.x + map.van.w / 2;
  const hi = road.dir === 'v' ? road.y + road.h - map.van.vh / 2 : road.x + road.w - map.van.w / 2;
  const blocked = intersections().map((p) => road.dir === 'v'
    ? { lo: p.y - 16 - map.van.vh / 2, hi: p.y + 16 + map.van.vh / 2 }
    : { lo: p.x - 16 - map.van.w / 2, hi: p.x + 16 + map.van.w / 2 });
  const spots: number[] = [];
  for (let a = lo; a <= hi; a++) if (!blocked.some((b) => a >= b.lo && a <= b.hi)) spots.push(a);
  const n = map.maxVans, out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = spots[n === 1 ? (spots.length >> 1) : Math.round(i * (spots.length - 1) / (n - 1))];
    out.push(clampOnRoad(road.dir === 'v' ? { x: 0, y: a } : { x: a, y: 0 }, road));
  }
  return out;
}

let SLOTS: Slot[] | null = null;
export function parkingSlots(): Slot[] {
  if (SLOTS) return SLOTS;
  const docks = shopDocks();
  const out: Slot[] = [];
  for (const b of map.buildings) {
    const { pt, road } = curbFor(b);
    for (let i = 0; i < map.slotsPerBuilding; i++) {
      const step = i * ((road.dir === 'h' ? map.van.w : map.van.vh) + 6);
      const sign = road.dir === 'h' ? (pt.x < map.w / 2 ? 1 : -1) : (pt.y < map.h / 2 ? 1 : -1);
      const curb = clampOnRoad(road.dir === 'h' ? { x: pt.x + sign * step, y: 0 } : { x: 0, y: pt.y + sign * step }, road);
      const dock = docks[out.length % docks.length];
      out.push({ building: b.id, slot: i, curb, dir: road.dir as 'h' | 'v', path: route(dock, curb), rect: vanRect(curb, road.dir as 'h' | 'v', toward(b, road)) });
    }
  }
  return (SLOTS = out);
}
export const shopCurb = () => curbFor(map.shop).pt;

function along(path: Pt[], f: number): { p: Pt; dir: 'h' | 'v'; sgn: number; s: number; total: number } {
  const total = path.slice(1).reduce((sum, p, i) => sum + len(path[i], p), 0) || 1;
  return alongS(path, Math.max(0, Math.min(1, f)) * total);
}
function alongS(path: Pt[], sWant: number): { p: Pt; dir: 'h' | 'v'; sgn: number; s: number; total: number } {
  const total = path.slice(1).reduce((sum, p, i) => sum + len(path[i], p), 0) || 1;
  let d = Math.max(0, Math.min(total, sWant));
  const s = d;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], L = len(a, b);
    const dir: 'h' | 'v' = a.y === b.y ? 'h' : 'v';
    const sgn = dir === 'h' ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y);
    if (d <= L || i === path.length - 1) {
      const t = L ? Math.min(1, d / L) : 0;
      return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, dir, sgn: sgn || 1, s, total };
    }
    d -= L;
  }
  return { p: path[0], dir: 'h', sgn: 1, s: 0, total };
}
const facingOf = (dir: 'h' | 'v', sgn: number): Pose['facing'] => (dir === 'h' ? (sgn > 0 ? 'right' : 'left') : sgn > 0 ? 'down' : 'up');

function movingPose(path: Pt[], f: number, phase: 'out' | 'back', cycle: number, progress: number): Pose {
  const a = along(path, f);
  return { rect: vanRect(a.p, a.dir, laneShift(a.dir, a.sgn)), phase, facing: facingOf(a.dir, a.sgn), progress, cycle, s: a.s, path };
}

export function vanPose(slot: Slot, t: number, cycleSeconds: number, offset: number): Pose {
  const u = t / cycleSeconds + offset;
  const cycle = Math.floor(u);
  const f = u - cycle;
  if (f < OUT) return movingPose(slot.path, f / OUT, 'out', cycle, 0);
  if (f < WORK_END) return { rect: slot.rect, phase: 'work', facing: slot.dir === 'h' ? 'right' : 'down', progress: (f - OUT) / (WORK_END - OUT), cycle, s: 0, path: slot.path };
  return movingPose([...slot.path].reverse(), (f - WORK_END) / (1 - WORK_END), 'back', cycle, 1);
}

function shopBay(slot: Slot): Rect {
  // The shop's bay (beside the shop, off the road). Vans waiting here are inside the shop and are not drawn.
  const { road } = curbFor(map.shop);
  const p = slot.path[0];
  const b = map.shop;
  if (road.dir === 'v') {
    const x = b.x + b.w <= road.x ? b.x + b.w + map.van.vw / 2 + 1 : b.x - map.van.vw / 2 - 1;
    return vanRect({ x, y: p.y }, 'v');
  }
  const y = b.y + b.h <= road.y ? b.y + b.h + map.van.h / 2 + 1 : b.y - map.van.h / 2 - 1;
  return vanRect({ x: p.x, y }, 'h');
}

function retreat(p: Pose, px: number): Pose {
  if (p.phase === 'work') return p;
  const a = alongS(p.path, p.s - px);
  return { rect: vanRect(a.p, a.dir, laneShift(a.dir, a.sgn)), phase: p.phase, facing: facingOf(a.dir, a.sgn), progress: p.progress, cycle: p.cycle, s: a.s, path: p.path };
}

function body(p: Pose): number { return p.facing === 'left' || p.facing === 'right' ? p.rect.w : p.rect.h; }
function alongFacing(p: Pose): number {
  const x = p.rect.x + p.rect.w / 2, y = p.rect.y + p.rect.h / 2;
  return p.facing === 'right' ? x : p.facing === 'left' ? -x : p.facing === 'down' ? y : -y;
}

function inIntersection(r: Rect): boolean {
  return intersections().some((p) => overlapArea(r, { x: p.x - 16, y: p.y - 16, w: 32, h: 32 }) > 0);
}

/** Visible vans (v0.5): each trade with techs out sends vans to the open clients that buy its work, one van per
 *  trade+client, trades interleaved, capped at maxVans. Extra techs are implied. */
export function fleet(s: G.GameState): FleetVan[] {
  const open = new Set(G.unlockedClients(s));
  const all = parkingSlots().filter((p) => open.has(p.building));
  const used = new Set<string>();
  const taken: Rect[] = [];
  const pick = (prefer: string) => {
    // a free slot at that client that doesn't overlap a used one (two slots can share a short road end)
    const free = (p: Slot) => !used.has(p.building + '#' + p.slot) && !taken.some((r) => overlapArea(inflate(r, MIN_GAP), p.rect) > 0);
    const hit = all.find((p) => p.building === prefer && free(p));
    if (hit) { used.add(hit.building + '#' + hit.slot); taken.push(hit.rect); }
    return hit;
  };
  const crews = G.JOBS.map((j) => {
    const w = G.workingByRank(s, j.id).reduce((a, b) => a + b, 0);
    const fed = G.fedWork(s, j.id);
    const buyers = G.CLIENTS.filter((c) => open.has(c.id) && c.services.some((id) => fed.some((f) => f.id === id))).map((c) => c.id);
    const secs = fed.length ? Math.max(...fed.map((f) => f.seconds)) : 6;
    return { id: j.id, n: Math.min(w, buyers.length), buyers, secs };
  }).filter((c) => c.n > 0);
  const want: { crew: string; client: string; secs: number }[] = [];
  for (let k = 0; want.length < map.maxVans && crews.some((c) => c.n > k); k++) for (const c of crews) if (c.n > k && want.length < map.maxVans) want.push({ crew: c.id, client: c.buyers[k], secs: c.secs });
  const speed = G.speedMult(s);
  const docks = shopDocks();
  const vans: FleetVan[] = [];
  for (const w of want) {
    const base = pick(w.client);
    if (!base) continue;
    const i = vans.length;
    const slot: Slot = { ...base, path: route(docks[i % docks.length], base.curb) };
    vans.push({ job: w.crew, slot, cycleSeconds: Math.max(4, w.secs / speed), offset: want.length ? (i + 0.17) / want.length : 0 });
  }
  if (s.mike) {
    const existing = s.mike.pulledJob ? vans.find((v) => v.job === s.mike!.pulledJob) : undefined;
    if (existing) { existing.mike = true; existing.cycleSeconds = s.mike.duration; existing.offset = 0; }
    else {
      const prefer = '';
      const open = new Set(G.unlockedClients(s));
      const all = parkingSlots().filter((p) => open.has(p.building));
      const clear = (p: Slot) => !vans.some((v) => (v.slot.building === p.building && v.slot.slot === p.slot) || overlapArea(inflate(v.slot.rect, MIN_GAP), p.rect) > 0);
      const base = all.find((p) => p.building === prefer && clear(p)) || all.find(clear) || all[0];
      if (base) {
        const dock = shopDocks()[0];
        const extra: FleetVan = { job: s.mike.pulledJob || 'mike', slot: { ...base, path: route(dock, base.curb) }, cycleSeconds: s.mike.duration, offset: 0, mike: true };
        if (vans.length < map.maxVans) vans.push(extra);
        else if (vans.length) { vans[vans.length - 1].mike = true; vans[vans.length - 1].cycleSeconds = s.mike.duration; vans[vans.length - 1].offset = 0; }
      }
    }
  }
  return vans;
}

export function fleetAt(s: G.GameState, t: number): { job: string; slot: Slot; pose: Pose; cycleSeconds: number; offset: number; mike?: boolean }[] {
  const items = fleet(s).map((v) => {
    if (v.mike && s.mike) {
      const dur = Math.max(0.01, s.mike.duration);
      const f = Math.max(0, Math.min(1, 1 - s.mike.left / dur));
      return { ...v, pose: vanPose(v.slot, f * dur, dur, 0) };
    }
    return { ...v, pose: vanPose(v.slot, t, v.cycleSeconds, v.offset) };
  });
  const pathLen = (path: Pt[]) => path.slice(1).reduce((n, p, i) => n + len(path[i], p), 0);
  const hold = (it: typeof items[number], why: 'shop' | 'client') => {
    const rect = why === 'client' ? it.slot.rect : shopBay(it.slot);
    it.pose = { ...it.pose, rect, facing: why === 'client' ? (it.slot.dir === 'h' ? 'right' : 'down') : it.pose.facing, phase: why === 'client' ? 'work' : it.pose.phase };
  };
  // Pull out of a bay only when the driveway is clear; otherwise wait off the travel lane.
  const PULL = 6;
  for (const it of items) {
    if (it.pose.phase === 'work') continue;
    const nearStart = it.pose.s < PULL;
    const nearEnd = pathLen(it.pose.path) - it.pose.s < PULL;
    const why: 'shop' | 'client' | null = (it.pose.phase === 'out' && nearStart) || (it.pose.phase === 'back' && nearEnd) ? 'shop'
      : (it.pose.phase === 'back' && nearStart) || (it.pose.phase === 'out' && nearEnd) ? 'client' : null;
    if (!why) continue;
    const travel = it.pose.rect;
    const blocked = items.some((o) => o !== it && overlapArea(travel, inflate(o.pose.rect, MIN_GAP)) > 0);
    if (nearStart && it.pose.s < 2 || blocked) hold(it, why);
  }
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    const groups: Record<string, typeof items> = {};
    for (const it of items) {
      if (it.pose.phase === 'work') continue;
      if (overlapArea(it.pose.rect, shopBay(it.slot)) === it.pose.rect.w * it.pose.rect.h) continue; // waiting in shop bay
      (groups[it.pose.facing] ||= []).push(it);
    }
    for (const g of Object.values(groups)) {
      g.sort((a, b) => alongFacing(b.pose) - alongFacing(a.pose));
      for (let i = 1; i < g.length; i++) {
        const lead = g[i - 1], fol = g[i];
        const need = body(lead.pose) / 2 + body(fol.pose) / 2 + MIN_GAP;
        const gap = alongFacing(lead.pose) - alongFacing(fol.pose);
        if (gap >= need) continue;
        const before = fol.pose.s;
        fol.pose = retreat(fol.pose, Math.max(3, need - gap));
        if (fol.pose.s < PULL) hold(fol, fol.pose.phase === 'out' ? 'shop' : 'client');
        if (fol.pose.s !== before) moved = true;
      }
    }
    for (const a of items) {
      if (a.pose.phase === 'work') continue;
      for (const b of items) {
        if (a === b || overlapArea(a.pose.rect, b.pose.rect) === 0) continue;
        const bFixed = b.pose.phase === 'work';
        const cross = inIntersection(a.pose.rect) && inIntersection(b.pose.rect);
        const aYields = bFixed || (cross && items.indexOf(a) > items.indexOf(b));
        if (!aYields) continue;
        const before = a.pose.s;
        a.pose = retreat(a.pose, 4);
        if (a.pose.s < PULL) hold(a, a.pose.phase === 'out' ? 'shop' : 'client');
        if (a.pose.s !== before) moved = true;
      }
    }
    if (!moved) break;
  }
  // v0.5 (Mike: "vans on the sidewalk"): a van waiting for the driveway stays inside the shop, out of sight,
  // instead of parking on the sidewalk next to it.
  return items.filter((it) => it.pose.phase === 'work' || overlapArea(it.pose.rect, shopBay(it.slot)) !== it.pose.rect.w * it.pose.rect.h);
}
