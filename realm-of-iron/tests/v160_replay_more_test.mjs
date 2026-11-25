// Replay follow-ups: status line no longer overlaps the "Battle for X" title (393x851, 360x640),
// dead units leave the board during the replay, and (optional, arg5=back) Back on a replay rebuilt
// from lastReplay must not wipe the army (QA patch 0002).
// Usage: node v160_replay_more_test.mjs <html> <shotDir> <tag> [checks=title,dead,back]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'url';
import { mkdirSync } from 'fs';
const url = pathToFileURL(process.argv[2] || '/workspace/medieval-game/src/realm-of-iron.src.html').href;
const SHOT = process.argv[3] || '/workspace/kelly/evidence';
const TAG = process.argv[4] || 'after';
const CHECKS = (process.argv[5] || 'title,dead,back').split(',');
mkdirSync(SHOT, { recursive: true });
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check(c, m) { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) errors.push(m); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'], headless: true });

async function battle(vw, vh) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('realm-of-iron-no-install-prompt', '1'); });
  await page.goto(url); await page.waitForFunction(() => window.__game && document.readyState === 'complete'); await sleep(400);
  const G = (fn, a) => page.evaluate(fn, a);
  await G(() => { const g = window.__game; g.start({ difficulty: 'normal', slot: 1 }); try { g.skipTutorial(); } catch (e) {} try { g.setMuted(true); } catch (e) {} });
  await G(() => { const g = window.__game; g.skipToIntermission && g.skipToIntermission(); g.setTroops && g.setTroops({ swordsman: 8, archer: 4, knight: 3 }); });
  await sleep(600);
  await G(() => { const g = window.__game; g.attack('greenvale'); g.fieldAutoPlace(); g.fieldFight(); g.fieldOrders && g.fieldOrders('charge'); for (let i = 0; i < 120; i++) { const r = g.fieldStep(1); if (r && r.phase === 'result') break; } });
  await sleep(200);
  return { ctx, page, G };
}
async function frameText(G) {
  return G(async () => {
    const calls = [], P = CanvasRenderingContext2D.prototype, orig = P.fillText;
    P.fillText = function (txt, x, y) { const tr = this.getTransform(), w = this.measureText(txt).width, al = this.textAlign;
      const x0 = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x;
      calls.push({ txt: String(txt), x0: tr.a * x0 + tr.e, x1: tr.a * (x0 + w) + tr.e, y: tr.d * y + tr.f, cw: this.canvas.width, px: parseFloat((this.font.match(/(\d+(?:\.\d+)?)px/) || [])[1]) * tr.d });
      return orig.apply(this, arguments); };
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    P.fillText = orig; return calls;
  });
}

if (CHECKS.includes('title')) {
  for (const [vw, vh] of [[393, 851], [360, 640]]) {
    const { ctx, page, G } = await battle(vw, vh);
    await G(() => { window.__game.startReplay(); window.__game.setReplaySpeed(1); });
    await sleep(900);
    const calls = await frameText(G);
    const title = calls.filter(c => c.txt.startsWith('Battle for')).pop();
    const status = calls.filter(c => /^Replay\s+\d/.test(c.txt)).pop();
    check(!!title && !!status, `${vw}x${vh}: title and replay status drawn (${title && title.txt} | ${status && status.txt})`);
    if (title && status) {
      const gap = Math.abs(status.y - title.y);
      const overlapX = status.x0 < title.x1 && title.x0 < status.x1;
      // Title descenders (~0.25em) + status ascenders (~0.8em) must fit between the two baselines.
      const need = 0.25 * title.px + 0.8 * status.px;
      check(!(overlapX && gap < need), `${vw}x${vh}: replay status does not overlap the title (baseline gap=${gap.toFixed(1)}px, needs >= ${need.toFixed(1)}px)`);
      check(status.x0 >= 0 && status.x1 <= status.cw, `${vw}x${vh}: replay status fits the screen (${Math.round(status.x0)}..${Math.round(status.x1)} of ${status.cw})`);
    }
    await page.screenshot({ path: `${SHOT}/replay-header-${vw}x${vh}-${TAG}.png`, clip: { x: 0, y: 0, width: vw, height: 90 } });
    await page.screenshot({ path: `${SHOT}/replay-header-full-${vw}x${vh}-${TAG}.png` });
    await ctx.close();
  }
}

if (CHECKS.includes('dead')) {
  const { ctx, page, G } = await battle(393, 851);
  const res = await G(() => { const fb = window.__game.fieldBattle(); return { start: fb.soldiers.length, alive: fb.soldiers.filter(s => !s.dead).length, dead: fb.soldiers.filter(s => s.dead).length }; });
  check(res.dead > 0, 'the battle had casualties to replay: ' + JSON.stringify(res));
  await G(() => { window.__game.startReplay(); window.__game.setReplaySpeed(4); });
  const end = (await G(() => window.__game.replayState())).end;
  await page.waitForFunction(() => { const r = window.__game.replayState(); return r.active && r.t >= r.end - 0.001; }, null, { timeout: 30000 });
  await sleep(300);
  const fin = await G(() => { const fb = window.__game.fieldBattle(); return { n: fb.soldiers.length, dead: fb.soldiers.filter(s => s.dead).length }; });
  await page.screenshot({ path: `${SHOT}/replay-end-393-${TAG}.png` });
  check(fin.dead === 0, `no dead bodies left at the end of the replay (end=${end.toFixed(1)}s, units=${fin.n}, dead=${fin.dead})`);
  // mid-replay: a unit that dies is drawn fading, then removed
  await G(() => { window.__game.handleBtn('replay-back'); window.__game.startReplay(); window.__game.setReplaySpeed(1); });
  let sawFading = false;
  for (let i = 0; i < 40 && !sawFading; i++) { await sleep(150); sawFading = await G(() => window.__game.fieldBattle().soldiers.some(s => s.dead)); }
  check(sawFading, 'a dying unit is still shown (death fade) right after it falls');
  await ctx.close();
}

if (CHECKS.includes('back')) {
  const { ctx, page, G } = await battle(393, 851);
  await G(() => window.__game.handleBtn('field-confirm'));
  await sleep(400);
  const t0 = await G(() => window.__game.getState().troops);
  await G(() => window.__game.handleBtn('field-replay'));
  await sleep(200);
  const ph = await G(() => (window.__game.fieldBattle() || {}).phase);
  check(ph === 'replay', 'a replay rebuilt from lastReplay starts: ' + ph);
  await G(() => window.__game.handleBtn('replay-back'));
  await sleep(200);
  const afterBack = await G(() => ({ fb: window.__game.fieldBattle() && window.__game.fieldBattle().phase, ids: window.__game.uiButtons().map(b => b.id) }));
  if (afterBack.ids.includes('field-confirm')) { await G(() => window.__game.handleBtn('field-confirm')); await sleep(300); }
  const t1 = await G(() => window.__game.getState().troops);
  await page.screenshot({ path: `${SHOT}/replay-lastreplay-back-393-${TAG}.png` });
  check(JSON.stringify(t0) === JSON.stringify(t1) && Object.values(t1).every(v => Number.isFinite(v)), `troops survive Back (and Continue if shown) on a rebuilt replay: before=${JSON.stringify(t0)} after=${JSON.stringify(t1)} afterBack=${JSON.stringify(afterBack.fb)}`);
  check(!afterBack.fb, 'Back closes a rebuilt replay instead of showing a fake result screen: ' + afterBack.fb);
  await ctx.close();
}
console.log(errors.length ? 'FAILED ' + errors.length : 'ALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
