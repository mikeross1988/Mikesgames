// One game-loop tick, shared by the page (main.ts) and the headless bot-player tests, so the tests run the real loop.
import * as G from './game.ts';
import * as P from './projects.ts';
import * as C from './cast.ts';
import * as E from './events.ts';

export type Frame = {
  away: boolean; elapsed: G.ElapsedResult; buys: any[];
  mike?: ReturnType<typeof G.tickMike>; pj?: ReturnType<typeof P.tickProjects>; ky?: ReturnType<typeof C.tickKyle>;
  iv?: ReturnType<typeof E.tickInspector>; rv?: ReturnType<typeof E.tickReviews>; ach: ReturnType<typeof E.checkAchievements>;
};

export function frame(s: G.GameState, nowMs: number): Frame {
  const r = G.applyElapsed(s, nowMs);
  const away = r.seconds >= G.BALANCE.offlinePopupMinSeconds && (r.earned > 0 || r.spent > 0);
  const f: Frame = { away, elapsed: r, buys: (r.buys || []).slice(), ach: [] };
  if (!away && r.seconds < 5) {
    const extra = r.seconds * (s.speed - 1); // speed toggle: live play only
    if (extra > 0) { const x = G.simulate(s, extra * G.BALANCE.offlineEfficiency); G.tickCalendar(s, extra); f.buys.push(...x.buys); }
    // calls, GC projects, Kyle and visits never run faster than eventSpeedCap: 10x must not flood the phone
    const dt = r.seconds * Math.min(s.speed, G.BALANCE.eventSpeedCap);
    G.tickRush(s, dt, nowMs); // rush calls only while you are playing
    f.mike = G.tickMike(s, dt, nowMs);
    f.pj = P.tickProjects(s, dt);
    P.managerTakesProject(s);
    f.ky = C.tickKyle(s, dt);
    f.iv = E.tickInspector(s, dt);
    f.rv = E.tickReviews(s, dt);
  }
  f.ach = E.checkAchievements(s);
  return f;
}
