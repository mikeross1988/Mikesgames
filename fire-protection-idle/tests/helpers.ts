export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

import * as G from '../src/logic/game.ts';
/** Put `n` techs on a job and send them all out (v0.2: only dispatched techs earn). */
export function setCrew(s: G.GameState, id: string, n: number) {
  s.jobs[id].techs = n;
  s.jobs[id].out = n;
}
