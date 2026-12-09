// The cast: dispatch chatter and Kyle, the ghost apprentice. Live play only. Pure: no DOM, no clock.
import * as G from './game.ts';
import type { GameState } from './types.ts';

const K = G.CAST.kyle;
const castBy = Object.fromEntries(G.CAST.cast.map((c) => [c.id, c]));
export const who = (id: string) => castBy[id];

/** Next dispatch-radio line, seeded, never the same line twice in a row. */
export function nextChatter(s: GameState): { who: string; name: string; emoji: string; line: string } {
  // only lines from or about trades the player has (techs hired and work unlocked); see G.lineOk
  const all = G.CAST.chatter;
  const idx = all.map((_, k) => k).filter((k) => G.lineOk(s, all[k].line));
  const lines = idx.map((k) => all[k]);
  let j = Math.min(lines.length - 1, Math.floor(G.nextRand(s) * lines.length));
  if (idx[j] === s.chatLast) j = (j + 1) % lines.length;
  const i = idx[j];
  s.chatLast = i;
  const c = castBy[all[i].who];
  return { who: c.id, name: c.name, emoji: c.emoji, line: all[i].line };
}

const kyleGap = (s: GameState) => K.minGap + G.nextRand(s) * (K.maxGap - K.minGap);
export interface KyleTick { vanished: boolean; back: string | null }
export function tickKyle(s: GameState, dt: number): KyleTick {
  const out: KyleTick = { vanished: false, back: null };
  if (!(dt > 0) || !Number.isFinite(dt)) return out;
  if (s.kyle) {
    s.kyle.left -= dt;
    if (s.kyle.left <= 0) { s.kyle = null; s.kyleIn = kyleGap(s); out.back = G.pickLine(s, K.wanderedBack); }
    return out;
  }
  s.kyleIn -= dt;
  if (s.kyleIn > 0) return out;
  s.kyleIn = kyleGap(s);
  // Kyle rides with whichever crew has someone out (not Mike's or a GC project's)
  const job = G.JOBS.find((j) => s.jobs[j.id].out - (s.mike?.pulledJob === j.id ? 1 : 0) - (s.gc?.pulled[j.id] || 0) > 0);
  if (!job) return out;
  s.kyle = { job: job.id, left: K.seconds, taps: 0, need: K.findTaps, where: G.pickOk(s, K.wheres) };
  out.vanished = true;
  return out;
}
export function findKyle(s: GameState): { found: boolean; line: string } {
  if (!s.kyle) return { found: false, line: '' };
  s.kyle.taps++;
  if (s.kyle.taps < s.kyle.need) return { found: false, line: `Checking… ${s.kyle.taps}/${s.kyle.need}` };
  s.kyle = null;
  s.kyleIn = kyleGap(s);
  s.stats.kyleFound++;
  return { found: true, line: G.pickOk(s, K.found) };
}
/** You can try. Somebody always talks you out of it. */
export function fireKyle(s: GameState): { fired: false; line: string; who: string } {
  s.kyleFireAttempts = (s.kyleFireAttempts || 0) + 1;
  const to = K.talkedOut.filter((x) => G.lineOk(s, x.line));
  const t = to[Math.min(to.length - 1, Math.floor(G.nextRand(s) * to.length))];
  const c = castBy[t.who];
  return { fired: false, line: `${c.emoji} ${c.name}: ${t.line}`, who: t.who };
}
