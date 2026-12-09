import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import * as G from '../src/logic/game.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import { setCrew } from './helpers.ts';
import mike from '../src/data/mike.json' with { type: 'json' };
import calls from '../src/data/calls.json' with { type: 'json' };

const T0 = 1_700_000_000_000;
const fridayMs = () => new Date(2026, 11, 4, 12, 0, 0).getTime(); // Friday noon local
const mondayMs = () => new Date(2026, 11, 7, 12, 0, 0).getTime(); // Monday noon local

function spawnCall(s: G.GameState, nowMs: number, limit = 400): G.MikeCall {
  let guard = 0;
  while (!s.mike && guard++ < limit) G.tickMike(s, Math.max(s.mikeIn, 0.01) + 0.01, nowMs);
  assert.ok(s.mike, 'expected a nuisance call to spawn');
  return s.mike!;
}

test('data: Mike lines, rates, and no unbleeped profanity', () => {
  assert.equal(mike.name, 'Mike');
  assert.ok(mike.quips.length >= 10, 'need ~10 Friday quips');
  assert.ok((mike.weekdayQuips || []).length >= 6, 'need ~6 non-Friday quips');
  assert.ok(mike.rants.length >= 8, 'need ~8 rants');
  assert.ok(mike.callbacks.length >= 4);
  assert.ok(mike.titles.length >= 4);
  assert.equal(mike.weekday.callChance, 0.5);
  assert.equal(mike.weekday.rantChance, 0.1);
  assert.equal(mike.weekday.minGap, 240);
  assert.equal(mike.weekday.maxGap, 480);
  assert.equal(mike.friday.callChance, 0.8);
  assert.equal(mike.friday.rantChance, 0.35);
  assert.equal(mike.friday.minGap, 120);
  assert.equal(mike.friday.maxGap, 240);
  assert.equal(mike.stormBackChance, 0.1);
  assert.ok(mike.friday.callChance > mike.weekday.callChance);
  assert.ok(mike.friday.minGap < mike.weekday.minGap);
  assert.ok(mike.durationSeconds > 0);
  assert.ok(mike.payout >= 0);
  const raw = readFileSync(new URL('../src/data/mike.json', import.meta.url), 'utf8');
  const banned = /\b(fuck|shit|ass|asshole|bitch|bastard|damn|dammit|crap|piss|dick|cock|cunt|fag|whore|slut|bullshit|goddamn|motherfucker)\b/i;
  assert.doesNotMatch(raw, banned);
  assert.doesNotMatch(raw, /f\*+ck|sh\*t|a\*\*|b!tch/i);
  for (const r of mike.rants) {
    assert.match(r, /#@%!/, 'rants bleep swears as #@%!');
    assert.doesNotMatch(r, banned);
  }
});

test('calls happen on any day; Mike is always the one dispatched; Friday bumps both counters', () => {
  assert.equal(new Date(fridayMs()).getDay(), 5);
  assert.equal(new Date(mondayMs()).getDay(), 1);
  assert.equal(G.isFriday(fridayMs()), true);
  assert.equal(G.isFriday(mondayMs()), false);

  const mon = G.newGame(mondayMs(), 1);
  setCrew(mon, 'extinguisher', 4);
  const rate0 = G.incomeRate(mon);
  const monCall = spawnCall(mon, mondayMs());
  assert.equal(monCall.tech, 'Mike');
  assert.equal(mon.fridaysRuined, 0, 'a weekday call does not count as a ruined Friday');
  assert.ok(mon.daysRuined >= 1);
  assert.equal(G.jobRate(mon, 'extinguisher'), G.jobRatePerTech(mon, 'extinguisher') * 3);
  assert.ok(G.incomeRate(mon) < rate0);

  const fri = G.newGame(fridayMs(), 7);
  setCrew(fri, 'extinguisher', 4);
  const rateFri = G.incomeRate(fri);
  const call = spawnCall(fri, fridayMs());
  assert.equal(call.tech, 'Mike');
  assert.ok(call.left > 0);
  const pools = [...mike.titles, ...calls.gen.apprentice, ...calls.gen.office];
  const generated = calls.gen.who.some((who: string) => call.title.startsWith(who + ' '));
  assert.ok(pools.includes(call.title) || generated, 'unexpected title: ' + call.title);

  assert.ok(mike.quips.includes(call.quip));
  assert.ok(mike.callbacks.includes(call.callback));
  assert.equal(call.pulledJob, 'extinguisher', 'Mike is pulled off the job in progress');
  assert.equal(G.jobRate(fri, 'extinguisher'), G.jobRatePerTech(fri, 'extinguisher') * 3);
  assert.ok(G.incomeRate(fri) < rateFri);
  assert.equal(fri.jobs.extinguisher.out, 4, 'out count stays put; Mike is busy on the call');
  assert.ok(fri.fridaysRuined >= 1);
  assert.ok(fri.daysRuined >= fri.fridaysRuined);
});

test('Mike is always the one dispatched, even with several jobs out', () => {
  const s = G.newGame(fridayMs(), 3);
  setCrew(s, 'extinguisher', 2);
  s.jobs.alarm.unlocked = true; setCrew(s, 'alarm', 3);
  const call = spawnCall(s, fridayMs());
  assert.equal(call.tech, 'Mike');
  assert.ok(call.pulledJob === 'extinguisher' || call.pulledJob === 'alarm');
  assert.equal(s.jobs[call.pulledJob!].out, call.pulledJob === 'extinguisher' ? 2 : 3);
});

test('rant rate matches config over a seeded Friday run; storm-back is rarer', () => {
  const now = fridayMs();
  const s = G.newGame(now, 42);
  setCrew(s, 'extinguisher', 2);
  let calls = 0, rants = 0, storms = 0;
  const target = 200;
  let guard = 0;
  while (calls < target && guard++ < 20000) {
    if (!s.mike) G.tickMike(s, Math.max(s.mikeIn, 0.01) + 0.01, now);
    else {
      calls++;
      if (s.mike.rant) rants++;
      if (s.mike.stormed) storms++;
      G.tickMike(s, s.mike.left + 0.01, now);
    }
  }
  assert.equal(calls, target);
  const rantRate = rants / calls;
  const stormRateAmongRants = rants ? storms / rants : 0;
  assert.ok(rantRate > 0.25 && rantRate < 0.45, `Friday rant rate ${rantRate} from ${rants}/${calls} (want ~0.35)`);
  assert.ok(storms > 0, 'seeded run should include at least one storm-back');
  assert.ok(stormRateAmongRants < 0.25, `storms should be rare (~10% of rants), got ${stormRateAmongRants}`);
  // same seed is deterministic
  const a = G.newGame(now, 42), b = G.newGame(now, 42);
  G.tickMike(a, 500, now); G.tickMike(b, 500, now);
  assert.deepEqual(a.mike, b.mike);
  assert.equal(a.fridaysRuined, b.fridaysRuined);
});

test('Days ruined and Fridays persist; old v3 fridaysRuined is migrated and not lost', () => {
  const now = fridayMs();
  const s = G.newGame(now, 9);
  setCrew(s, 'extinguisher', 1);
  spawnCall(s, now);
  const ruined = s.fridaysRuined;
  const days = s.daysRuined;
  assert.ok(ruined >= 1);
  assert.ok(days >= ruined);
  const raw = JSON.parse(serialize(s));
  assert.equal(raw.v, 4); // v0.4 save version
  assert.equal(raw.fridaysRuined, ruined);
  assert.equal(raw.daysRuined, days);
  assert.equal(raw.mike, undefined, 'active call is transient');
  const l = deserialize(serialize(s), now + 1000);
  assert.equal(l.ok, true);
  assert.equal(l.state.fridaysRuined, ruined);
  assert.equal(l.state.daysRuined, days);
  assert.equal(l.state.mike, null);
  assert.equal(l.state.jobs.extinguisher.out, 1);

  const v3 = JSON.stringify({
    v: 3, cash: 4242, rep: 100, totalEarned: 9000, lastSeen: T0, rng: 4,
    jobs: { extinguisher: { unlocked: true, techs: 5, out: 4 } },
    upgrades: {}, clients: { corner: true }, estClock: 0, rushIn: 20,
    fridaysRuined: 7,
  });
  const old = deserialize(v3, T0);
  assert.equal(old.ok, true);
  assert.equal(old.state.cash, 4242);
  assert.equal(old.state.rep, 100);
  assert.equal(old.state.fridaysRuined, 7, 'old Friday counter is kept');
  assert.equal(old.state.daysRuined, 7, 'daysRuined migrates from fridaysRuined when missing');
  assert.equal(old.state.mike, null);
  assert.deepEqual(old.state.jobs.extinguisher, { unlocked: true, techs: 5, out: 4 });
});

test('call ends with a small payout; a storm-back returns Mike to the shop early', () => {
  const now = fridayMs();
  // seed hunt is avoided: finish a normal call and assert payout; then force a stormed call via a completed spawn loop
  const s = G.newGame(now, 1);
  const cash0 = s.cash;
  const call = spawnCall(s, now);
  G.tickMike(s, call.left + 0.01, now);
  assert.equal(s.mike, null);
  assert.equal(s.cash, cash0 + mike.payout);

  const t = G.newGame(now, 42);
  setCrew(t, 'extinguisher', 3);
  let found = false;
  for (let i = 0; i < 400 && !found; i++) {
    if (!t.mike) G.tickMike(t, Math.max(t.mikeIn, 0.01) + 0.01, now);
    else if (t.mike.stormed && t.mike.pulledJob === 'extinguisher') {
      const out = t.jobs.extinguisher.out;
      assert.equal(out, 3);
      G.tickMike(t, t.mike.left + 0.01, now);
      assert.equal(t.mike, null);
      assert.equal(t.jobs.extinguisher.out, out - 1, 'Mike storms back to the shop (idle)');
      assert.equal(t.jobs.extinguisher.techs, 3);
      found = true;
    } else {
      G.tickMike(t, t.mike.left + 0.01, now);
    }
  }
  assert.ok(found, 'seed 42 should produce a storm-back on the pulled job');
});


function countCalls(seed: number, nowMs: number, seconds: number): { calls: number; quips: string[] } {
  const s = G.newGame(nowMs, seed);
  const quips: string[] = [];
  let calls = 0;
  let t = 0;
  let guard = 0;
  while (t < seconds && guard++ < 50000) {
    const step = s.mike ? s.mike.left + 0.01 : Math.max(s.mikeIn, 0.01) + 0.01;
    const before = s.mike;
    G.tickMike(s, step, nowMs);
    t += step;
    if (!before && s.mike) { calls++; quips.push(s.mike.quip); }
  }
  return { calls, quips };
}

test('Friday call rate is higher than the weekday rate over a seeded run', () => {
  const window = 8000;
  const fri = countCalls(11, fridayMs(), window);
  const mon = countCalls(11, mondayMs(), window);
  assert.ok(mon.calls > 0, 'weekdays still get calls, got ' + mon.calls);
  assert.ok(fri.calls > mon.calls, `Friday ${fri.calls} should beat weekday ${mon.calls} in ${window}s`);
});

test('Friday quips appear only on Fridays; weekdays use weekday quips', () => {
  const fri = countCalls(3, fridayMs(), 12000);
  const mon = countCalls(3, mondayMs(), 12000);
  assert.ok(fri.calls >= 8 && mon.calls >= 4, `need a sample, Friday ${fri.calls} weekday ${mon.calls}`);
  const sig = new Set<string>(mike.signature.quips); // v0.4: ground fault hunts have their own lines, any day
  for (const q of fri.quips.filter((x: string) => !sig.has(x))) {
    assert.ok(mike.quips.includes(q), 'Friday used a non-Friday quip: ' + q);
    assert.ok(!(mike.weekdayQuips || []).includes(q), 'Friday quip also listed as weekday: ' + q);
  }
  for (const q of mon.quips.filter((x: string) => !sig.has(x))) {
    assert.ok((mike.weekdayQuips || []).includes(q), 'weekday used a Friday quip: ' + q);
    assert.ok(!mike.quips.includes(q), 'weekday quip also listed as Friday: ' + q);
  }
});

const HTML = new URL('../play/fire-chief-idle.html', import.meta.url).pathname;
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
async function chromium() {
  try { return (await import('playwright-core')).chromium; } catch {}
  const req = createRequire(import.meta.url);
  let p = process.env.PLAYWRIGHT_CORE_PATH;
  if (!p) { try { p = req.resolve('playwright-core'); } catch {} }
  if (!p) p = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js | tail -1').toString().trim();
  return (await import(pathToFileURL(p).href)).default?.chromium ?? (await import(pathToFileURL(p).href)).chromium;
}

test('Mike call card fits at 412x915 and 915x412 with no console errors', async () => {
  assert.ok(existsSync(HTML), 'build first: ' + HTML);
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const [name, w, h] of [['412x915 portrait', 412, 915], ['915x412 landscape', 915, 412]] as [string, number, number][]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      const errs: string[] = [];
      p.on('pageerror', (e) => errs.push(String(e)));
      p.on('console', (msg) => { if (msg.type() === 'error') errs.push(msg.text()); });
      await p.goto('file://' + HTML);
      // v0.4: show the card while the player is still choosing, so the Talk/Send buttons are on screen and checked.
      await p.evaluate(() => (window as any).__fci.debugShowMike(true));
      await p.waitForTimeout(200);
      await p.evaluate(() => document.getElementById('mike-call')!.scrollIntoView({ block: 'nearest' }));
      const info = await p.evaluate(({ vw, vh }) => {
        const card = document.getElementById('mike-call')!;
        const r = card.getBoundingClientRect();
        const style = getComputedStyle(card);
        const hidden = style.display === 'none' || style.visibility === 'hidden' || r.height < 8;
        const off = r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1;
        const clip = [...card.querySelectorAll('.mike-title, .mike-line, .mike-rant, .mike-morale, .mike-portrait')].some((e) => (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1);
        const btns = [...card.querySelectorAll('button')].filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => {
          const q = e.getBoundingClientRect();
          return { w: q.width, h: q.height, label: (e as HTMLElement).innerText };
        });
        const portrait = document.querySelector('#mike-call .mike-portrait');
        const pr = portrait ? portrait.getBoundingClientRect() : { width: 0, height: 0 };
        const text = card.innerText;
        const stat = document.getElementById('mike-stat')?.textContent || '';
        return { hidden, off, clip, btns, text, stat, prW: pr.width, prH: pr.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      }, { vw: w, vh: h });
      if (info.hidden) problems.push(`[${name}] Mike call card not visible`);
      if (info.off) problems.push(`[${name}] card off screen ${Math.round(info.left)}..${Math.round(info.right)}, ${Math.round(info.top)}..${Math.round(info.bottom)}`);
      if (info.clip) problems.push(`[${name}] card text clipped`);
      if (!/Mike/.test(info.text)) problems.push(`[${name}] card missing Mike`);
      if (!/#@%!/.test(info.text) && !/morale/i.test(info.text)) problems.push(`[${name}] rant or morale missing`);
      if (!/Days ruined:\s*\d+/i.test(info.stat) || !/Fridays:\s*\d+/i.test(info.stat)) problems.push(`[${name}] Days ruined stat missing: ${info.stat}`);
      if (info.prW < 36 || info.prH < 36) problems.push(`[${name}] portrait too small ${info.prW}x${info.prH}`);
      for (const btn of info.btns) if (btn.h < 40 || btn.w < 40) problems.push(`[${name}] tap target too small "${btn.label}" ${Math.round(btn.w)}x${Math.round(btn.h)}`);
      for (const e of errs) problems.push(`[${name}] console: ${e}`);
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});
