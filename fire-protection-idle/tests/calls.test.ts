import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import * as G from '../src/logic/game.ts';
import { serialize, deserialize } from '../src/logic/save.ts';
import balance from '../src/data/balance.json' with { type: 'json' };
import calendar from '../src/data/calendar.json' with { type: 'json' };
import calls from '../src/data/calls.json' with { type: 'json' };

const T0 = 1_700_000_000_000;
const banned = /\b(fuck|shit|ass|asshole|bitch|bastard|damn|dammit|crap|piss|dick|cock|cunt|fag|whore|slut|bullshit|goddamn|motherfucker)\b/i;

test('generated title is deterministic per seed', () => {
  const a = G.newGame(T0, 5);
  const b = G.newGame(T0, 5);
  const t1 = G.genTitle(a);
  const t2 = G.genTitle(b);
  assert.equal(t1, t2);
  assert.match(t1, /\S+ \S+ .+\. \S+/);
  const c = G.newGame(T0, 5);
  const again = G.genTitle(c);
  assert.equal(again, t1);
});

// v0.5: rush calls are REAL emergencies for a trade your clients use (burst pipe, panel in alarm, dead pump...).
test('rush title is a real emergency for a trade with client work, seeded, not persisted', () => {
  const a = G.newGame(T0, 8);
  const b = G.newGame(T0, 8);
  a.jobs.ext.techs = b.jobs.ext.techs = 1; // v0.6: emergencies only for trades you have techs in
  G.tickRush(a, balance.rush.firstDelay + 0.1);
  G.tickRush(b, balance.rush.firstDelay + 0.1);
  assert.ok(a.rush && a.rush.title, 'rush should carry a title');
  assert.equal(a.rush!.job, b.rush!.job);
  assert.equal(a.rush!.title, b.rush!.title);
  const em = calls.emergencies as Record<string, string[]>;
  assert.ok(G.fedWork(a, a.rush!.job).length > 0, 'only trades your clients use');
  const seasonal = Object.values(calendar.seasons as any).flatMap((x: any) => x.titles.map((t: any) => t.title));
  assert.ok(em[a.rush!.job].includes(a.rush!.title!) || seasonal.includes(a.rush!.title!), `title "${a.rush!.title}" not a ${a.rush!.job} emergency`);
  for (const id of Object.keys(em)) {
    const s = G.newGame(T0, 3);
    assert.ok(em[id].includes(G.rushTitle(s, id)));
  }
});

test('v0.5: no nuisance calls in the emergency lists (a missing pin is a Mike call, not a rush call)', () => {
  const nuisance = /\bpin\b|tag|chirp|bulb|quieter|snowbank|fog machine|pulled the station|kid/i;
  const em = Object.values(calls.emergencies as Record<string, string[]>).flat();
  const seasonal = Object.values(calendar.seasons as any).flatMap((x: any) => x.titles.map((t: any) => t.title));
  for (const t of [...em, ...seasonal]) assert.doesNotMatch(t, nuisance, t);
  // the nuisance ones live with Mike, every one with a bleeped rant
  for (const n of G.MIKE.nuisance) { assert.match(n.rant, /#@%!/); assert.ok(n.title.length > 5); }
  assert.ok(G.MIKE.nuisance.some((n) => /pin/i.test(n.title)), 'the missing pin is a Mike nuisance call');
});

test('no unbleeped profanity across all JSON lines', () => {
  const dir = new URL('../src/data/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 5, 'expected the data folder');
  for (const f of files) {
    const raw = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(raw, banned, f);
    assert.doesNotMatch(raw, /f\*+ck|sh\*t|a\*\*|b!tch/i, f);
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

test('rush text fits at 412x915 and 915x412', async () => {
  assert.ok(existsSync(HTML), 'build first: ' + HTML);
  const longest = Object.values(calls.emergencies as Record<string, string[]>).flat().sort((a, b) => b.length - a.length)[0];
  const cr = await chromium();
  const b = await cr.launch({ executablePath: CHROME });
  const problems: string[] = [];
  try {
    for (const [name, w, h] of [['412x915 portrait', 412, 915], ['915x412 landscape', 915, 412]] as [string, number, number][]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      const errs: string[] = [];
      p.on('pageerror', (e) => errs.push(String(e)));
      await p.goto('file://' + HTML);
      await p.evaluate((title) => (window as any).__fci.debugShowRush(title), longest);
      await p.waitForTimeout(150);
      await p.evaluate(() => document.getElementById('rush')!.scrollIntoView({ block: 'nearest' }));
      const info = await p.evaluate(({ vw, vh, expect }) => {
        const el = document.getElementById('rush-text')!;
        const card = document.getElementById('rush')!;
        const r = el.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        const clip = el.scrollWidth > el.clientWidth + 1 || card.scrollWidth > card.clientWidth + 1;
        const off = c.left < -1 || c.right > vw + 1 || r.left < -1 || r.right > vw + 1;
        return { text: el.textContent || '', clip, off, top: c.top, bottom: c.bottom, left: c.left, right: c.right, shown: (el.textContent || '').includes(expect) };
      }, { vw: w, vh: h, expect: longest });
      if (!info.shown) problems.push(`[${name}] rush text missing title: ${info.text}`);
      if (info.clip) problems.push(`[${name}] rush text clipped: ${info.text}`);
      if (info.off) problems.push(`[${name}] rush row off screen ${Math.round(info.left)}..${Math.round(info.right)}`);
      for (const e of errs) problems.push(`[${name}] page error: ${e}`);
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(problems, []);
});
