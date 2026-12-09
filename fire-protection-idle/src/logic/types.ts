export interface JobDef { id: string; name: string; icon: string; tag: string; baseValue: number; baseSeconds: number; hireBase: number; rep: number; client: string; short: string }
export interface UpgradeDef { id: string; name: string; icon: string; desc: string; kind: 'speed' | 'value' | 'tap' | 'auto' | 'rep' | 'budget'; perLevel: number; baseCost: number; growth: number; maxLevel: number; group: string; requires?: string }
export interface ClientDef { id: string; name: string; icon: string; rep: number; effect: { kind: 'value' | 'speed' | 'rush'; mult: number } | null; bonusText: string }
/** techs = hired; out = dispatched to clients (only these earn). */
export interface JobState { unlocked: boolean; techs: number; out: number }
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
}
export interface MikeTick { spawned: boolean; rantStarted: boolean; ended: MikeCall | null; call: MikeCall | null }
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
}
export interface BuyLogEntry { text: string; cost: number }
export interface ManagerBuy { kind: 'hire' | 'upgrade'; id: string; cost: number; reason: string; job?: string }
export interface SimReport { earned: number; spent: number; byJob: Record<string, number>; hires: Record<string, number>; buys: ManagerBuy[]; repGained: number; unlocked: string[] }
export interface ElapsedResult extends SimReport { seconds: number; capped: boolean }
