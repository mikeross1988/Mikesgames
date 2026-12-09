/** A trade crew (Extinguisher, Fire Alarm, Sprinkler, Electrician). You hire by trade. */
export interface JobDef { id: string; name: string; icon: string; emoji: string; trade: string; tag: string; hireBase: number; short: string; tapLabel: string; ladder?: boolean }
/** A kind of work a client sends to a trade. minRank: 0 apprentice, 1 credentialed, 2 senior. */
export interface WorkDef { id: string; crew: string; name: string; short: string; emoji: string; value: number; seconds: number; rep: number; minRank: number }
export interface UpgradeDef { id: string; name: string; icon: string; desc: string; kind: 'speed' | 'value' | 'tap' | 'auto' | 'rep' | 'budget' | 'autotap'; perLevel: number; baseCost: number; growth: number; maxLevel: number; group: string; requires?: string }
export interface ClientDef { id: string; name: string; icon: string; rep: number; effect: { kind: 'value' | 'speed' | 'rush'; mult: number } | null; bonusText: string; services: string[] }
/** techs = hired; out = dispatched to clients (only these earn). */
export interface JobState { unlocked: boolean; techs: number; out: number; cred: number; sen: number; hireOff?: number; rk?: number[]; mult?: number } // cred/sen: how many of techs are credentialed / senior; hireOff (v0.6.0 fixes): extra techs added when an old ranked extinguisher crew became plain techs, hire price uses techs - hireOff
export interface RushCall { job: string; left: number; need: number; taps: number; title?: string }
export interface MikeCall {
  tech: 'Mike';
  title: string;
  quip: string;
  callback: string;
  rant: string | null;
  left: number;
  duration: number;
  pulledJob: string | null;
  stormed: boolean;
  rantAt: number;
  payout: number;
  signature?: boolean; // Mike's ground fault hunt
  choice: 'send' | 'talk' | null; // null = you haven't picked yet
  choiceLeft: number;
  nuisance?: boolean; // not an emergency: Mike goes and loses it
}
export interface MikeTick { spawned: boolean; rantStarted: boolean; ended: MikeCall | null; call: MikeCall | null; grumble: string | null }
export interface GameState {
  cash: number;
  rep: number; // reputation: total ever earned (never spent); unlocks clients + job types
  totalEarned: number;
  lastSeen: number; // ms epoch
  rng: number; // mulberry32 state
  jobs: Record<string, JobState>;
  upgrades: Record<string, number>;
  clients: Record<string, boolean>;
  estClock: number; // seconds since the estimator last acted
  rushIn: number; // seconds until the next rush call (not while one is active)
  rush: RushCall | null; // transient, never saved
  daysRuined: number;
  fridaysRuined: number;
  mikeIn: number;
  managerWait: number; // seconds the best pick has been over budget
  buyLog: BuyLogEntry[]; // seconds until the next nuisance roll
  mike: MikeCall | null; // transient, never saved
  gcIn: number; // seconds until the next GC project offer (live only)
  gcOffer: GcOffer | null; // transient
  gc: GcActive | null; // transient: on load, pulled techs are simply idle again
  gameClock: number; // seconds of in-game calendar time (moves with real time, offline too)
  kyleIn: number;
  kyle: KyleGone | null; // transient
  kyleFireAttempts: number;
  chatLast: number; // last chatter line index (no back-to-back repeats)
  speed: number; // live-play speed toggle: 1, 2, 5 or 10
  inspIn: number;
  reviewIn: number;
  stars: Record<string, number>; // client reviews, 1-5
  stats: Stats;
  ach: string[]; // earned achievement ids
  tutorial: number; // first-time tutorial step; -1 = done
  mikeCalls: number; // calls so far (the first one always comes, early)
  grumbleIn: number; // live only
  madAgo: number; // seconds since Mike last lost it (live only)
  mikeSince?: number; // v0.6.0: seconds since the last Mike call started (live only); caps the gap between calls
  seen: string[]; // first-buy bubbles already shown (upgrade ids, 'hire:<job>')
}
export interface Stats { taps: number; rushDone: number; gcDone: number; kyleFound: number; talkFixed: number; sigDone: number; inspPass: number; inspFail: number; reviews: number; speedMax: number }
export interface KyleGone { job: string; left: number; taps: number; need: number; where: string }
export interface GcOffer { id: string; name: string; trade: string; crew: Record<string, number>; client: string; techs: number; seconds: number; pay: number; rep: number; gc: string; pitch: string; left: number }
export interface GcActive { offer: GcOffer; left: number; pulled: Record<string, number> }
export interface BuyLogEntry { text: string; cost: number }
export interface ManagerBuy { kind: 'hire' | 'upgrade' | 'train'; id: string; cost: number; reason: string; job?: string }
export interface Costs { payroll: number; wear: number; tax: number }
export interface SimReport { costs: Costs; earned: number; spent: number; byJob: Record<string, number>; hires: Record<string, number>; buys: ManagerBuy[]; repGained: number; unlocked: string[] }
export interface ElapsedResult extends SimReport { seconds: number; capped: boolean }
