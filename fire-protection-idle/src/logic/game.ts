// Pure game logic. No DOM, no storage, no clock reads (time is passed in).
import balance from '../data/balance.json' with { type: 'json' };
import jobsData from '../data/jobs.json' with { type: 'json' };
import upgradesData from '../data/upgrades.json' with { type: 'json' };
import clientsData from '../data/clients.json' with { type: 'json' };
import mikeData from '../data/mike.json' with { type: 'json' };
import callsData from '../data/calls.json' with { type: 'json' };
import calendarData from '../data/calendar.json' with { type: 'json' };
import castData from '../data/cast.json' with { type: 'json' };
import eventsData from '../data/events.json' with { type: 'json' };
import type { GameState, JobDef, UpgradeDef, ClientDef, ElapsedResult, SimReport, ManagerBuy, MikeCall, MikeTick } from './types.ts';
import { fmt, fmtDuration } from './format.ts';
export type { GameState, JobDef, UpgradeDef, ClientDef, ElapsedResult, SimReport, RushCall, ManagerBuy, BuyLogEntry, MikeCall, MikeTick, GcOffer, GcActive } from './types.ts';

export const BALANCE = balance;
export const JOBS = jobsData as JobDef[];
export const UPGRADES = upgradesData as UpgradeDef[];
export const CLIENTS = clientsData as ClientDef[];
export const MIKE = mikeData;
export const CALLS = callsData;
export const CALENDAR = calendarData;
export const CAST = castData;
export const jobDef = (id: string): JobDef | undefined => JOBS.find((j) => j.id === id);
export const upgradeDef = (id: string): UpgradeDef | undefined => UPGRADES.find((u) => u.id === id);
export const clientDef = (id: string): ClientDef | undefined => CLIENTS.find((c) => c.id === id);

export function newGame(nowMs: number, seed = 1): GameState {
  const jobs: GameState['jobs'] = {};
  const firstJobs = new Set(CLIENTS.filter((c) => c.rep <= 0).flatMap((c) => c.services));
  for (const j of JOBS) jobs[j.id] = { unlocked: firstJobs.has(j.id), techs: 0, out: 0 };
  const upgrades: GameState['upgrades'] = {};
  for (const u of UPGRADES) upgrades[u.id] = 0;
  const clients: GameState['clients'] = {};
  for (const c of CLIENTS) clients[c.id] = c.rep <= 0;
  return { cash: balance.startCash, rep: 0, totalEarned: 0, lastSeen: nowMs, rng: seed >>> 0, jobs, upgrades, clients, estClock: 0, rushIn: balance.rush.firstDelay, rush: null, daysRuined: 0, fridaysRuined: 0, mikeIn: mikeData.firstDelay, mike: null, managerWait: 0, buyLog: [], gcIn: balance.projects.firstDelay, gcOffer: null, gc: null, gameClock: 0, kyleIn: castData.kyle.firstDelay, kyle: null, kyleFireAttempts: 0, chatLast: -1, speed: 1, inspIn: eventsData.inspector.firstDelay, reviewIn: eventsData.reviews.firstDelay, stars: {}, stats: newStats(), ach: [], tutorial: 0, seen: [] };
}
export function newStats(): GameState['stats'] {
  return { taps: 0, rushDone: 0, gcDone: 0, kyleFound: 0, talkFixed: 0, sigDone: 0, inspPass: 0, inspFail: 0, reviews: 0, speed4: 0 };
}

export function nextRand(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const upgradeMult = (s: GameState, kind: UpgradeDef['kind']) =>
  UPGRADES.filter((u) => u.kind === kind).reduce((m, u) => m * Math.pow(u.perLevel, s.upgrades[u.id] || 0), 1);
const clientMult = (s: GameState, kind: 'value' | 'speed' | 'rush') =>
  CLIENTS.reduce((m, c) => (s.clients[c.id] && c.effect && c.effect.kind === kind ? m * c.effect.mult : m), 1);
export const speedMult = (s: GameState) => upgradeMult(s, 'speed') * clientMult(s, 'speed');
export const valueMult = (s: GameState) => upgradeMult(s, 'value') * clientMult(s, 'value');
/** Average client review over open clients (4 stars until reviewed). */
export function avgStars(s: GameState): number {
  const open = CLIENTS.filter((c) => s.clients[c.id]);
  if (!open.length) return 4;
  return open.reduce((n, c) => n + (s.stars && s.stars[c.id] != null ? s.stars[c.id] : 4), 0) / open.length;
}
const RV = eventsData.reviews;
export const reviewMult = (s: GameState) => Math.max(RV.minMult, Math.min(RV.maxMult, 1 + (avgStars(s) - 4) * RV.starRepBonus));
export const repMult = (s: GameState) => upgradeMult(s, 'rep') * reviewMult(s);

// ---------- reputation: earned by finishing jobs; thresholds open clients (and their job type) ----------
export const clientRepNeeded = (id: string) => clientDef(id)?.rep ?? Infinity;
export const nextClient = (s: GameState) => CLIENTS.find((c) => !s.clients[c.id]) || null;
/** Open every client whose threshold is met, and each opened client's job type. Returns newly opened ids. */
export function checkUnlocks(s: GameState): string[] {
  const opened: string[] = [];
  for (const c of CLIENTS) if (!s.clients[c.id] && s.rep >= c.rep) { s.clients[c.id] = true; opened.push(c.id); }
  for (const c of CLIENTS) if (s.clients[c.id]) for (const id of c.services) if (s.jobs[id]) s.jobs[id].unlocked = true;
  return opened;
}
export function addRep(s: GameState, amount: number): string[] {
  if (amount > 0 && Number.isFinite(amount)) s.rep = Math.min(s.rep + amount, balance.maxCash);
  return checkUnlocks(s);
}
const mikeBusyOn = (s: GameState, id: string) => (s.mike && s.mike.pulledJob === id ? 1 : 0);
const gcBusyOn = (s: GameState, id: string) => (s.gc ? s.gc.pulled[id] || 0 : 0);
const kyleBusyOn = (s: GameState, id: string) => (s.kyle && s.kyle.job === id ? 1 : 0);
const workingOut = (s: GameState, id: string) => Math.max(0, (s.jobs[id]?.out || 0) - mikeBusyOn(s, id) - gcBusyOn(s, id) - kyleBusyOn(s, id));
/** How many open clients buy this service. */
export const jobClients = (s: GameState, id: string) => CLIENTS.reduce((n, c) => (s.clients[c.id] && c.services.includes(id) ? n + 1 : n), 0);
/** More clients buying the same service = denser routes: +clientServiceBonus per extra client. */
export const serviceMult = (s: GameState, id: string) => 1 + balance.clientServiceBonus * Math.max(0, jobClients(s, id) - 1);

/** Reputation per second from dispatched techs. */
export function repRate(s: GameState): number {
  const sp = speedMult(s), rm = repMult(s);
  const lv = s.upgrades.coordinator || 0;
  const coord = lv > 0 ? (jobDef(bestTapJob(s))?.rep ?? 0) * rm * lv * balance.coordinator.tapsPerSecond : 0;
  return coord + JOBS.reduce((sum, j) => {
    const st = s.jobs[j.id];
    return st.unlocked ? sum + (workingOut(s, j.id) * j.rep * sp * rm) / j.baseSeconds : sum;
  }, 0);
}

export function addCash(s: GameState, amount: number) {
  if (!(amount > 0) || !Number.isFinite(amount)) return 0;
  const room = balance.maxCash - s.cash;
  const got = Math.min(amount, Math.max(0, room));
  s.cash += got;
  s.totalEarned = Math.min(s.totalEarned + amount, balance.maxCash * 1000);
  return got;
}

/** $ per second one dispatched tech produces on this job. */
export function jobRatePerTech(s: GameState, id: string): number {
  const j = jobDef(id);
  if (!j) return 0;
  return (j.baseValue / j.baseSeconds) * speedMult(s) * valueMult(s) * serviceMult(s, id);
}
export function jobRate(s: GameState, id: string): number {
  const st = s.jobs[id];
  if (!st || !st.unlocked) return 0;
  return jobRatePerTech(s, id) * workingOut(s, id);
}
/** Service Coordinator: auto-taps the best job (no emergencies). Books at the base tap value: the Dispatcher's
 *  bonus is for YOUR taps, otherwise the two multiply and the shop runs away (v0.4 bot-player find). $/s before costs. */
export function coordinatorTapValue(s: GameState): number {
  const id = bestTapJob(s), j = jobDef(id);
  return j && s.jobs[id]?.unlocked ? j.baseValue * valueMult(s) : 0;
}
export function coordinatorRate(s: GameState): number {
  const lv = s.upgrades.coordinator || 0;
  return lv > 0 ? coordinatorTapValue(s) * lv * balance.coordinator.tapsPerSecond : 0;
}
export const grossRate = (s: GameState) => JOBS.reduce((sum, j) => sum + jobRate(s, j.id), 0) + coordinatorRate(s);
/** The books, per second: payroll for every hired tech (bench included), van/tool wear, tax on profit.
 *  Costs are capped at a share of gross, so a big idle bench can never push the shop into debt. */
export function books(s: GameState) {
  const gross = grossRate(s), C = balance.costs;
  let payroll = 0;
  for (const j of JOBS) if (s.jobs[j.id].unlocked) payroll += s.jobs[j.id].techs * jobRatePerTech(s, j.id) * C.payrollShare;
  let wear = gross * C.wearShare;
  const cap = gross * C.maxCostShare;
  if (payroll + wear > cap) { const k = cap / (payroll + wear); payroll *= k; wear *= k; }
  const tax = Math.max(0, gross - payroll - wear) * C.taxRate;
  return { gross, payroll, wear, tax, net: Math.max(0, gross - payroll - wear - tax) };
}
/** What lands in the bank per second (after costs). */
export function incomeRate(s: GameState): number {
  return books(s).net;
}
export const SPEEDS = balance.speeds as number[];
export function setSpeed(s: GameState, v: number) { s.speed = SPEEDS.includes(v) ? v : 1; if (s.speed === 4) s.stats.speed4++; }
export const unlockedCount = (s: GameState) => JOBS.filter((j) => s.jobs[j.id].unlocked).length;
export const unlockedClients = (s: GameState) => CLIENTS.filter((c) => s.clients[c.id]).map((c) => c.id);

/** The unlocked job whose tap pays most. */
export function bestTapJob(s: GameState): string {
  let best = JOBS[0].id, v = -1;
  for (const j of JOBS) if (s.jobs[j.id].unlocked && j.baseValue > v) { v = j.baseValue; best = j.id; }
  return best;
}

export function tapValue(s: GameState, id: string): number {
  const j = jobDef(id);
  if (!j || !s.jobs[id]?.unlocked) return 0;
  return j.baseValue * valueMult(s) * upgradeMult(s, 'tap');
}
export function tap(s: GameState, id: string): { earned: number; emergency: boolean } {
  const v = tapValue(s, id);
  if (v <= 0) return { earned: 0, emergency: false };
  const emergency = nextRand(s) < balance.emergencyChance;
  const earned = addCash(s, v * (emergency ? balance.emergencyMultiplier : 1));
  s.stats.taps++;
  addRep(s, jobDef(id)!.rep * repMult(s));
  return { earned, emergency };
}

// ---------- hiring + dispatch ----------
export function hireCost(s: GameState, id: string): number {
  const j = jobDef(id), st = s.jobs[id];
  if (!j || !st || !st.unlocked || st.techs >= balance.maxTechsPerJob) return Infinity;
  return Math.ceil(j.hireBase * Math.pow(balance.hireGrowth, st.techs));
}
/** Hiring puts a tech in the shop. They earn only after they are dispatched. */
export function hire(s: GameState, id: string): boolean {
  const c = hireCost(s, id);
  if (!(c <= s.cash)) return false;
  s.cash -= c; s.jobs[id].techs++;
  return true;
}
export const idleTechs = (s: GameState, id: string) => (s.jobs[id] ? s.jobs[id].techs - s.jobs[id].out : 0);
export function dispatch(s: GameState, id: string, n = 1): number {
  const st = s.jobs[id];
  if (!st || !st.unlocked) return 0;
  const k = Math.max(0, Math.min(Math.floor(n), st.techs - st.out));
  st.out += k;
  return k;
}
export function recall(s: GameState, id: string, n = 1): number {
  const st = s.jobs[id];
  if (!st) return 0;
  const k = Math.max(0, Math.min(Math.floor(n), st.out));
  st.out -= k;
  return k;
}
export function sendAll(s: GameState): number {
  return JOBS.reduce((sum, j) => sum + dispatch(s, j.id, Infinity), 0);
}

export function upgradeCost(s: GameState, id: string): number {
  const u = upgradeDef(id);
  if (!u) return Infinity;
  const lv = s.upgrades[id] || 0;
  if (lv >= u.maxLevel) return Infinity;
  return Math.ceil(u.baseCost * Math.pow(u.growth, lv));
}
/** Tiers must be bought in order: the required upgrade has to be maxed first. */
export function upgradeAvailable(s: GameState, id: string): boolean {
  const u = upgradeDef(id);
  if (!u) return false;
  if ((s.upgrades[id] || 0) >= u.maxLevel) return false;
  if (u.requires) { const r = upgradeDef(u.requires); if (!r || (s.upgrades[r.id] || 0) < r.maxLevel) return false; }
  return true;
}
export function buyUpgrade(s: GameState, id: string): boolean {
  if (!upgradeAvailable(s, id)) return false;
  const c = upgradeCost(s, id);
  if (!(c <= s.cash)) return false;
  s.cash -= c; s.upgrades[id] = (s.upgrades[id] || 0) + 1;
  return true;
}

// ---------- estimator (office staff): auto-hire + dispatch ----------
export const estimatorInterval = (s: GameState) => {
  const lv = s.upgrades.manager || 0;
  return lv > 0 ? balance.estimator.baseSeconds / lv : Infinity;
};
const accountantRule = (s: GameState) => {
  const lv = s.upgrades.accountant || 0;
  return lv > 0 ? balance.accountant.levels[Math.min(lv, balance.accountant.levels.length) - 1] : null;
};
/** Cash the Service Manager will not touch (only with an Accountant). */
export function managerReserve(s: GameState): number {
  const r = accountantRule(s);
  return r ? incomeRate(s) * r.reserveSeconds : 0;
}
type Opt = { kind: 'hire' | 'upgrade'; id: string; cost: number; score: number; label: string };
/** Net share of a working tech's billing (after payroll, wear and tax). */
const workShare = () => (1 - balance.costs.payrollShare - balance.costs.wearShare) * (1 - balance.costs.taxRate);
/** Estimated $/s gain of one more level of an upgrade (shop AND office items). */
function upgradeGain(s: GameState, u: UpgradeDef, rate: number): number {
  const nf = workShare();
  switch (u.kind) {
    case 'speed': case 'value': return rate * (u.perLevel - 1);
    case 'tap': return 0; // the Dispatcher boosts YOUR taps only; the manager cannot tap
    case 'autotap': return coordinatorTapValue(s) * balance.coordinator.tapsPerSecond * nf;
    case 'rep': return rate * (u.perLevel - 1) * 0.3; // reputation opens clients sooner: worth something
    case 'auto': return rate * 0.03;
    case 'budget': return rate * 0.01;
  }
  return 0;
}
/** Everything the manager could buy with `cash`, best value per dollar first (hires, shop and office). */
export function managerOptions(cash: number, s: GameState): Opt[] {
  const rate = incomeRate(s);
  const out: Opt[] = [];
  for (const j of JOBS) {
    if (!s.jobs[j.id].unlocked) continue;
    const c = hireCost(s, j.id);
    if (c <= cash) out.push({ kind: 'hire', id: j.id, cost: c, score: (jobRatePerTech(s, j.id) * workShare()) / c, label: `Hire ${j.short}` });
  }
  for (const u of UPGRADES) {
    if (!upgradeAvailable(s, u.id)) continue;
    const c = upgradeCost(s, u.id), gain = upgradeGain(s, u, rate);
    if (c <= cash && gain > 0) out.push({ kind: 'upgrade', id: u.id, cost: c, score: gain / c, label: `Buy ${u.name}` }); // no money for nothing
  }
  return out.sort((a, b) => b.score - a.score || a.cost - b.cost);
}
/** Cash the manager may touch: with an Accountant, keep a reserve (N s of income). */
function spendableCash(s: GameState): number {
  const rule = accountantRule(s);
  return Math.max(0, s.cash - (rule ? managerReserve(s) : 0));
}
/** Per purchase: no Accountant = at most half of cash; with one = a share of the cash above the reserve. */
function managerBudget(s: GameState): number {
  const rule = accountantRule(s);
  return spendableCash(s) * (rule ? rule.spendFraction : balance.estimator.spendFraction);
}
/** What the manager is going for: the best-scored item it can pay for, or a shop/office item worth saving
 *  for when it is only a few minutes of income away. */
export function managerPlan(s: GameState): { target: Opt | null; saving: boolean } {
  const all = managerOptions(balance.maxCash, s);
  if (!all.length) return { target: null, saving: false };
  const top = all[0], spend = spendableCash(s);
  if (top.cost <= spend) return { target: top, saving: false };
  if (top.kind === 'upgrade' && top.cost <= spend + incomeRate(s) * balance.estimator.saveUpSeconds) return { target: top, saving: true };
  const can = managerOptions(spend, s)[0];
  return can ? { target: can, saving: false } : { target: top, saving: true };
}
function doManagerBuy(s: GameState, o: Opt, rule: ReturnType<typeof accountantRule>): ManagerBuy {
  if (o.kind === 'hire') { hire(s, o.id); dispatch(s, o.id); }
  else buyUpgrade(s, o.id);
  const short = o.label.replace(/^(Hire|Buy) /, '') + ', $' + fmt(o.cost);
  s.buyLog = [{ text: short, cost: o.cost }, ...(s.buyLog || [])].slice(0, 10);
  s.managerWait = 0;
  return { kind: o.kind, id: o.id, job: o.kind === 'hire' ? o.id : undefined, cost: o.cost, reason: `${o.label}: ${rule ? 'best return' : 'best value'}` };
}
/** One Service Manager action.
 *  - A shop/office item it was going for and can now pay for: buy it (keeps the Accountant's reserve).
 *  - Anything within the per-purchase budget: buy the best of those.
 *  - Saving up: keep the cash, but never longer than saveUpSeconds.
 *  - Over budget for waitSeconds: buy the best spendable pick anyway (still keeps the reserve). */
export function estimatorStep(s: GameState): ManagerBuy | null {
  const rule = accountantRule(s);
  const plan = managerPlan(s);
  const wait = s.managerWait || 0;
  const spend = spendableCash(s);
  if (plan.target && !plan.saving && plan.target.kind === 'upgrade' && plan.target.cost <= spend) return doManagerBuy(s, plan.target, rule);
  if (plan.saving && wait < balance.estimator.saveUpSeconds) return null;
  const bestBudget = managerOptions(managerBudget(s), s)[0];
  if (bestBudget) return doManagerBuy(s, bestBudget, rule);
  const bestSpendable = managerOptions(spend, s)[0];
  if (bestSpendable && wait >= balance.estimator.waitSeconds) return doManagerBuy(s, bestSpendable, rule);
  return null;
}
/** One line: last buy and next target. The Accountant's reserve is a separate sub-note (managerNote). */
export function managerStatus(s: GameState): string {
  if (!(s.upgrades.manager > 0)) return 'Not hired yet';
  const plan = managerPlan(s);
  if (!plan.target) return 'Nothing left to buy';
  const last = s.buyLog && s.buyLog[0] ? s.buyLog[0].text.replace(/, \$.*$/, '') : 'nothing yet';
  const t = plan.target;
  let when = '';
  if (plan.saving) {
    const need = t.cost - spendableCash(s), rate = incomeRate(s);
    when = rate > 0 ? ` saving, ~${fmtDuration(need / rate)}` : ' saving';
  } else {
    const left = Math.max(0, Math.ceil(estimatorInterval(s) - (s.estClock || 0)));
    when = ` in ${left}s`;
  }
  return `Last: ${last} · Next: ${t.label.replace(/^(Hire|Buy) /, '')} ($${fmt(t.cost)})${when}`;
}
export function managerNote(s: GameState): string {
  const reserve = managerReserve(s);
  return s.upgrades.manager > 0 && accountantRule(s) && reserve > 0 ? `Keeping $${fmt(reserve)} reserve (Accountant)` : '';
}

// ---------- time ----------
const emptyReport = (): SimReport => ({ costs: { payroll: 0, wear: 0, tax: 0 }, earned: 0, spent: 0, byJob: {}, hires: {}, buys: [], repGained: 0, unlocked: [] });
function noteBuy(rep: SimReport, a: ManagerBuy) {
  if (a.kind === 'hire') rep.hires[a.id] = (rep.hires[a.id] || 0) + 1;
  rep.buys.push(a); rep.spent += a.cost;
}
function earnChunk(s: GameState, dt: number, rep: SimReport, repEff = 1) {
  if (!(dt > 0)) return;
  const rr = repRate(s) * dt * repEff; // measured before any unlock bonus applies (no compounding)
  const b = books(s);
  const nf = b.gross > 0 ? b.net / b.gross : 0; // share of every dollar that is left after costs
  rep.costs.payroll += b.payroll * dt; rep.costs.wear += b.wear * dt; rep.costs.tax += b.tax * dt;
  for (const j of JOBS) {
    const r = jobRate(s, j.id);
    if (r > 0) { const got = addCash(s, r * dt * nf); rep.byJob[j.id] = (rep.byJob[j.id] || 0) + got; rep.earned += got; }
  }
  const cr = coordinatorRate(s);
  if (cr > 0) { const id = bestTapJob(s); const got = addCash(s, cr * dt * nf); rep.byJob[id] = (rep.byJob[id] || 0) + got; rep.earned += got; }
  if (rr > 0) { const r0 = s.rep; rep.unlocked.push(...addRep(s, rr)); rep.repGained += s.rep - r0; }
}
/** Advance by dt seconds: income, plus estimator actions on their interval. Used live and offline. */
export function simulate(s: GameState, dt: number): SimReport {
  const rep = emptyReport();
  if (!(dt > 0) || !Number.isFinite(dt)) return rep;
  const every = estimatorInterval(s);
  if (!Number.isFinite(every)) { earnChunk(s, dt, rep); return rep; }
  let left = dt;
  while (left > 1e-9) {
    const step = Math.min(left, Math.max(1e-6, every - s.estClock));
    earnChunk(s, step, rep);
    s.estClock += step; left -= step;
    if (s.estClock >= every - 1e-9) {
      s.estClock = 0;
      const a = estimatorStep(s);
      if (a) noteBuy(rep, a);
      else if (managerPlan(s).target) s.managerWait = (s.managerWait || 0) + every;
      else s.managerWait = 0;
    }
  }
  return rep;
}
/** Plain income for dt seconds (no estimator). Kept for simple callers and the soak tests. */
export function advance(s: GameState, dt: number): number {
  if (!(dt > 0) || !Number.isFinite(dt)) return 0;
  const r = emptyReport(); earnChunk(s, dt, r); return r.earned;
}

/** Catch up to `nowMs`: idle income for the elapsed time, capped (8h).
 *  A long absence (welcome-back threshold): cash at the rate you left with, then a capped
 *  manager burst on return (no compounding). Short / live ticks: income + the manager's
 *  normal interval, so a just-loaded save or a 100ms tick does not dump the offline burst. */
export function applyElapsed(s: GameState, nowMs: number): ElapsedResult {
  if (!Number.isFinite(nowMs)) return { ...emptyReport(), seconds: 0, capped: false };
  const rawSec = (nowMs - s.lastSeen) / 1000;
  s.lastSeen = nowMs;
  if (!(rawSec > 0)) return { ...emptyReport(), seconds: 0, capped: false };
  const cap = balance.offlineCapHours * 3600;
  const seconds = Math.min(rawSec, cap);
  tickCalendar(s, rawSec); // the calendar keeps real time, even past the income cap
  if (seconds < balance.offlinePopupMinSeconds) {
    const rep = simulate(s, seconds * balance.offlineEfficiency);
    return { ...rep, seconds, capped: rawSec > cap };
  }
  const rep = emptyReport();
  // Offline: cash at the rate you left with; reputation builds slower without you (offlineRepEfficiency).
  earnChunk(s, seconds * balance.offlineEfficiency, rep, balance.offlineRepEfficiency);
  const lv = s.upgrades.manager || 0;
  const hireCap = lv * (balance.estimator.offlineHireCapPerLevel || 0);
  for (let i = 0; i < hireCap; i++) {
    const a = estimatorStep(s);
    if (!a) break;
    noteBuy(rep, a);
  }
  return { ...rep, seconds, capped: rawSec > cap };
}

/** Short "while you were away" lines for the popup. */
export function awayLines(r: ElapsedResult): string[] {
  const lines = [`Away ${fmtDuration(r.seconds)}${r.capped ? ' (8h max)' : ''}: +$${fmt(r.earned)}`];
  const buys = r.buys || [];
  if (r.earned <= 0 && !buys.length && !(r.repGained > 0)) return [lines[0]];
  const jobs = JOBS.filter((j) => (r.byJob[j.id] || 0) > 0).sort((a, b) => r.byJob[b.id] - r.byJob[a.id]).slice(0, 3);
  for (const j of jobs) lines.push(`${j.emoji} ${j.name}: +$${fmt(r.byJob[j.id])}`);
  if (r.repGained > 0) lines.push(`⭐ Reputation +${fmt(r.repGained)}`);
  const c = r.costs;
  if (c && c.payroll + c.wear + c.tax > 0) lines.push(`🧾 Costs: $${fmt(c.payroll)} payroll, $${fmt(c.wear + c.tax)} tax+wear`);
  const opened = (r.unlocked || []).map((id) => clientDef(id)?.name ?? id);
  if (opened.length) lines.push(`🏢 New client${opened.length > 1 ? 's' : ''}: ${opened.slice(0, 2).join(', ')}${opened.length > 2 ? ' +' + (opened.length - 2) : ''}`);
  // group the Service Manager's purchases by reason, one line each
  const counts = new Map<string, number>();
  for (const b of buys) counts.set(b.reason, (counts.get(b.reason) || 0) + 1);
  const hiredTotal = Object.values(r.hires).reduce((a, b) => a + b, 0);
  if (hiredTotal > 0) lines.push(`🧑‍💼 Manager hired ${hiredTotal} tech${hiredTotal > 1 ? 's' : ''} ($${fmt(r.spent)})`);
  for (const [reason, n] of [...counts].slice(0, 3)) lines.push(`• ${reason}${n > 1 ? ' x' + n : ''}`);
  return lines.map((l) => (l.length > 46 ? l.slice(0, 45) + '…' : l));
}

// ---------- rush service calls ----------
const gap = (s: GameState, nowMs?: number) => (balance.rush.minGap + nextRand(s) * (balance.rush.maxGap - balance.rush.minGap)) * (nowMs != null && Number.isFinite(nowMs) ? seasonOf(nowMs).rushGapMult : 1);
export function rushBonus(s: GameState, job: string): number {
  const byTap = tapValue(s, job) * balance.rush.bonusTaps;
  const byIncome = incomeRate(s) * balance.rush.bonusIncomeSeconds;
  return Math.max(byTap, byIncome) * clientMult(s, 'rush');
}
/** Live-play only (never called for offline time). */
export function tickRush(s: GameState, dt: number, nowMs?: number) {
  if (!(dt > 0) || !Number.isFinite(dt)) return;
  if (s.rush) {
    s.rush.left -= dt;
    if (s.rush.left <= 0) { s.rush = null; s.rushIn = gap(s, nowMs); }
    return;
  }
  s.rushIn -= dt;
  if (s.rushIn <= 0) {
    const open = JOBS.filter((j) => s.jobs[j.id].unlocked);
    const job = open[Math.min(open.length - 1, Math.floor(nextRand(s) * open.length))].id;
    const season = nowMs != null && Number.isFinite(nowMs) ? seasonOf(nowMs) : null;
    const title = season && nextRand(s) < calendarData.seasonTitleChance ? pickLine(s, season.titles) : rushTitle(s, job);
    s.rush = { job, left: balance.rush.timeLimit, need: balance.rush.taps, taps: 0, title };
  }
}
export function rushRespond(s: GameState): { done: boolean; bonus: number } {
  if (!s.rush) return { done: false, bonus: 0 };
  s.rush.taps++;
  if (s.rush.taps < s.rush.need) return { done: false, bonus: 0 };
  const bonus = addCash(s, rushBonus(s, s.rush.job));
  addRep(s, jobDef(s.rush.job)!.rep * balance.rush.bonusRepJobs * repMult(s));
  s.rush = null; s.rushIn = gap(s);
  s.stats.rushDone++;
  return { done: true, bonus };
}

// ---------- Friday nuisance calls (Mike) ----------
export const isFriday = (nowMs: number) => new Date(nowMs).getDay() === 5;
// ---------- in-game calendar + real seasons ----------
export function tickCalendar(s: GameState, dt: number) {
  if (dt > 0 && Number.isFinite(dt)) s.gameClock = Math.min((s.gameClock || 0) + dt, 1e15);
}
export function gameDay(s: GameState) {
  const day = Math.floor((s.gameClock || 0) / (calendarData.dayMinutes * 60));
  const dow = (calendarData.startDow + day) % 7;
  return { day, dow, name: calendarData.days[dow], left: calendarData.dayMinutes * 60 - ((s.gameClock || 0) % (calendarData.dayMinutes * 60)) };
}
/** 0 = weekday, 1 = a Friday (real OR in-game), 2 = both at once. */
export const fridayLevel = (s: GameState, nowMs: number) => (isFriday(nowMs) ? 1 : 0) + (gameDay(s).dow === 5 ? 1 : 0);
export function mikeRuleFor(s: GameState, nowMs: number) {
  const lv = fridayLevel(s, nowMs);
  if (lv === 0) return MIKE.weekday;
  if (lv === 1) return MIKE.friday;
  const f = MIKE.friday, k = calendarData.stacked;
  return { minGap: f.minGap * k.gapMult, maxGap: f.maxGap * k.gapMult, callChance: Math.min(1, f.callChance + k.callChanceAdd), rantChance: Math.min(1, f.rantChance + k.rantChanceAdd) };
}
type Season = { id: string; label: string; rushGapMult: number; titles: string[]; months: number[] };
export function seasonOf(nowMs: number): Season {
  const m = new Date(nowMs).getMonth() + 1;
  const all = calendarData.seasons as Record<string, Omit<Season, 'id'>>;
  for (const [id, v] of Object.entries(all)) if (v.months.includes(m)) return { id, ...v };
  return { id: 'winter', ...all.winter };
}
const mikeGap = (s: GameState, nowMs: number) => {
  const r = mikeRuleFor(s, nowMs);
  return r.minGap + nextRand(s) * (r.maxGap - r.minGap);
};
export function pickLine(s: GameState, lines: string[]): string {
  return lines[Math.min(lines.length - 1, Math.floor(nextRand(s) * lines.length))];
}
export function genTitle(s: GameState): string {
  const g = CALLS.gen;
  return pickLine(s, g.who) + ' ' + pickLine(s, g.sure) + ' ' + pickLine(s, g.issue) + '. ' + pickLine(s, g.tail);
}
export function rushTitle(s: GameState, job: string): string {
  const map = CALLS.rushTitles as Record<string, string[]>;
  return pickLine(s, map[job] || map.default);
}
function mikeCallTitle(s: GameState): string {
  const w = CALLS.titleWeights;
  const roll = nextRand(s);
  if (roll < w.generated) return genTitle(s);
  if (roll < w.generated + w.apprentice) return pickLine(s, CALLS.gen.apprentice);
  if (roll < w.generated + w.apprentice + w.office) return pickLine(s, CALLS.gen.office);
  return pickLine(s, MIKE.titles);
}
function startMike(s: GameState, nowMs: number): MikeCall {
  const rule = mikeRuleFor(s, nowMs);
  if (nextRand(s) < MIKE.signature.chance) {
    // Mike's signature: a ground fault hunt. Long, no talking out of it, pays big.
    let pulledJob: string | null = null;
    for (const j of JOBS) if (s.jobs[j.id].out > 0) { pulledJob = j.id; break; }
    const d = MIKE.signature.seconds;
    return { tech: 'Mike', title: pickLine(s, MIKE.signature.titles), quip: pickLine(s, MIKE.signature.quips), callback: MIKE.signature.done, rant: null, left: d, duration: d, pulledJob, stormed: false, rantAt: d, payout: Math.max(MIKE.payout, incomeRate(s) * MIKE.signature.incomeSeconds), signature: true, choice: 'send', choiceLeft: 0 };
  }
  const title = mikeCallTitle(s);
  const quip = pickLine(s, fridayLevel(s, nowMs) > 0 ? MIKE.quips : MIKE.weekdayQuips);
  const callback = pickLine(s, MIKE.callbacks);
  const rants = !!((nextRand(s) < rule.rantChance));
  const rant = rants ? pickLine(s, MIKE.rants) : null;
  const stormed = !!(rants && nextRand(s) < MIKE.stormBackChance);
  let pulledJob: string | null = null;
  for (const j of JOBS) if (s.jobs[j.id].out > 0) { pulledJob = j.id; break; }
  const duration = MIKE.durationSeconds;
  return { tech: 'Mike', title, quip, callback, rant, left: duration, duration, pulledJob, stormed, rantAt: duration * MIKE.rantAtFraction, payout: MIKE.payout, choice: null, choiceLeft: MIKE.choiceSeconds };
}
/** The call's choice: talk the super through it (might fix it, ends the call) or send Mike. One pick per call. */
export function mikeChoose(s: GameState, pick: 'send' | 'talk', nowMs = 0): { line: string; fixed: boolean } {
  const m = s.mike;
  if (!m || m.choice) return { line: '', fixed: false };
  if (pick === 'send') { m.choice = 'send'; return { line: m.quip, fixed: false }; }
  m.choice = 'talk';
  if (nextRand(s) < MIKE.talk.fixChance) {
    const line = pickLine(s, MIKE.talk.fixed);
    addRep(s, (jobDef(bestTapJob(s))?.rep ?? 1) * MIKE.talk.repJobs * repMult(s));
    s.mike = null;
    s.mikeIn = mikeGap(s, nowMs);
    s.stats.talkFixed++;
    return { line, fixed: true };
  }
  m.choice = 'send';
  return { line: pickLine(s, MIKE.talk.notFixed), fixed: false };
}

/** Live-play only (never called for offline time). Clock is passed in so tests can inject a Friday. */
export function tickMike(s: GameState, dt: number, nowMs: number): MikeTick {
  const out = (): MikeTick => ({ spawned: false, rantStarted: false, ended: null, call: s.mike });
  if (!(dt > 0) || !Number.isFinite(dt) || !Number.isFinite(nowMs)) return out();
  if (s.mike) {
    if (s.mike.choice == null) { s.mike.choiceLeft -= dt; if (s.mike.choiceLeft <= 0) s.mike.choice = 'send'; }
    const prevLeft = s.mike.left;
    s.mike.left -= dt;
    let rantStarted = false;
    if (s.mike.rant) {
      const rantLeft = s.mike.duration - s.mike.rantAt;
      if (prevLeft > rantLeft && s.mike.left <= rantLeft) {
        rantStarted = true;
        if (s.mike.stormed) {
          const after = rantLeft - s.mike.left;
          s.mike.duration = MIKE.stormBackSeconds / 0.2;
          s.mike.left = MIKE.stormBackSeconds - after;
          s.mike.rantAt = 0;
        }
      }
    }
    if (s.mike.left <= 0) {
      const ended = s.mike;
      if (ended.payout > 0) addCash(s, ended.payout);
      if (ended.signature) s.stats.sigDone++;
      if (ended.stormed && ended.pulledJob) recall(s, ended.pulledJob, 1);
      s.mike = null;
      s.mikeIn = mikeGap(s, nowMs);
      return { spawned: false, rantStarted, ended, call: null };
    }
    return { spawned: false, rantStarted, ended: null, call: s.mike };
  }
  s.mikeIn -= dt;
  if (s.mikeIn > 0) return out();
  s.mikeIn = mikeGap(s, nowMs);
  if (nextRand(s) >= mikeRuleFor(s, nowMs).callChance) return out();
  s.mike = startMike(s, nowMs);
  s.daysRuined++;
  if (fridayLevel(s, nowMs) > 0) s.fridaysRuined++;
  return { spawned: true, rantStarted: false, ended: null, call: s.mike };
}
