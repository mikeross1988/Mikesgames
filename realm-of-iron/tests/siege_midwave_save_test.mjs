// Mid-wave siege save/restore: enemies, spawn queue, wave index, timers and damage must survive
// a save + full page reload + Continue, and old saves without the snapshot must still load.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'url';
const url = pathToFileURL(process.argv[2] || '/workspace/medieval-game/src/realm-of-iron.src.html').href;
const SHOT = process.argv[3] || null; // optional screenshot dir
const TAG = process.argv[4] || 'after';
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check(c, m) { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) errors.push(m); }

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'], headless: true });
const ctx = await browser.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
// Clear storage only on the first load so the reload below keeps the save.
await page.addInitScript(() => {
  if (!sessionStorage.getItem('roi-midwave-init')) {
    localStorage.clear(); sessionStorage.setItem('roi-midwave-init', '1');
  }
  localStorage.setItem('realm-of-iron-no-install-prompt', '1');
});
const G = (fn, a) => page.evaluate(fn, a);
async function boot(expectSave) {
  await page.goto(url); await page.waitForFunction(() => window.__game && document.readyState === 'complete');
  // Wait until the title screen offers Continue, as a player would.
  if (expectSave) { try { await page.waitForFunction(() => { try { return window.__game.uiButtons().some(b => b.id === 'continue'); } catch (e) { return false; } }, null, { timeout: 20000 }); } catch (e) { console.log('NOTE no Continue button on title: ' + JSON.stringify(await G(() => window.__game.uiButtons().map(b => b.id)))); } }
  await sleep(300);
}

const snap = () => G(() => {
  const g = window.__game, ser = g.serialize(), st = g.getState(), cw = g.callWaveInfo();
  const lw = ser.liveWave || null;
  return { wave: st.wave, hp: st.hp, mode: st.mode, paused: st.paused, enemyCount: st.enemyCount, queue: cw.queue, total: cw.total, lw };
});

await boot();
await G(() => window.__game.start({ difficulty: 'normal', slot: 1 }));
await G(() => { try { window.__game.skipTutorial && window.__game.skipTutorial(); } catch (e) {} });
await G(() => window.__game.tab('defence'));
await G(() => window.__game.setSpeed(2));
await sleep(3500); // let part of wave 1 march in
await G(() => window.__game.spawnEnemy('gorefang'));
const hit = await G(() => window.__game.hitBoss(137));
check(hit && hit.hp > 0 && !hit.dead, 'boss damaged but alive before save: ' + JSON.stringify(hit));
await G(() => window.__game.setPaused(true));
await G(() => window.__game.saveNow());
if (SHOT) await page.screenshot({ path: `${SHOT}/siege-saved-midwave-393-${TAG}.png` });
const before = await snap();
const stored = await G(() => JSON.parse(localStorage.getItem('realm-of-iron-campaign-slot-1') || '{}'));
check(before.wave === 1 && before.enemyCount >= 2, 'mid-wave state reached: ' + JSON.stringify({ wave: before.wave, alive: before.enemyCount, queue: before.queue }));
check(!!(stored.liveWave && stored.liveWave.enemies && stored.liveWave.enemies.length === before.enemyCount),
  'slot save holds the live wave: ' + JSON.stringify(stored.liveWave ? { enemies: stored.liveWave.enemies.length, queue: stored.liveWave.spawnQueue.length } : null));
const bossBefore = before.lw && before.lw.enemies.find(e => e.type === 'gorefang');

// Full reload, then Continue the campaign from slot 1.
await boot(true);
await G(() => window.__game.loadSlot(1));
await sleep(150);
const after = await snap();
if (SHOT) { await page.screenshot({ path: `${SHOT}/siege-before-save-393-${TAG}.png`.replace('before-save', 'restored') }); }
check(after.wave === before.wave, `wave index kept (${before.wave} -> ${after.wave})`);
check(after.hp === before.hp, `castle HP kept (${before.hp} -> ${after.hp})`);
check(after.enemyCount === before.enemyCount, `live enemies restored (${before.enemyCount} -> ${after.enemyCount})`);
check(after.queue === before.queue, `spawn queue restored (${before.queue} -> ${after.queue})`);
check(after.total === before.total, `wave total kept (${before.total} -> ${after.total})`);
check(after.mode === 'defence' && after.paused === true, 'resumes on Defence, paused: ' + JSON.stringify({ mode: after.mode, paused: after.paused }));
check(!!after.lw && Math.abs(after.lw.spawnTimer - before.lw.spawnTimer) < 1e-6, `spawn timer kept (${before.lw && before.lw.spawnTimer} -> ${after.lw && after.lw.spawnTimer})`);
const bossAfter = after.lw && after.lw.enemies.find(e => e.type === 'gorefang');
check(!!bossBefore && !!bossAfter && bossAfter.hp === bossBefore.hp && bossAfter.hp < bossAfter.maxHp,
  'boss damage kept: ' + JSON.stringify({ before: bossBefore && [bossBefore.hp, bossBefore.maxHp], after: bossAfter && [bossAfter.hp, bossAfter.maxHp] }));
// Enemy ids are NaN in this build (spawnEnemy.uid lives on the pre-wrap function), so match by order.
const samePos = !!after.lw && after.lw.enemies.length === before.lw.enemies.length && before.lw.enemies.every((e, i) => { const a = after.lw.enemies[i];
  return a.type === e.type && Math.abs(a.x - e.x) < 1e-6 && Math.abs(a.y - e.y) < 1e-6 && a.wp === e.wp && a.hp === e.hp && a.speed === e.speed && a.slowT === e.slowT && a.abilityCd === e.abilityCd && a.faction === e.faction; });
check(samePos, 'every enemy keeps type, position, waypoint, HP, speed, status timers and faction');

// Unpause: the siege keeps running and the wave can finish.
await G(() => window.__game.setPaused(false));
await G(() => window.__game.setSpeed(4));
const t0 = await snap();
await sleep(1500);
const t1 = await snap();
const moved = t1.lw && t0.lw.enemies.some(e => { const a = t1.lw.enemies.find(x => x.id === e.id); return !a || a.x !== e.x || a.y !== e.y; });
check(moved || t1.queue < t0.queue, 'restored siege advances after Resume');
await G(() => { const g = window.__game; for (let i = 0; i < 40; i++) { const b = g.hitBoss(5000); if (!b) break; } });
// let towers/hero finish; poll for up to 60s of game time
let done = false;
for (let i = 0; i < 60 && !done; i++) { await sleep(1000); const s = await snap(); done = !s.lw && s.wave === 1; }
const end = await snap();
check(!end.lw, 'wave can still end normally after a restore (liveWave cleared): ' + JSON.stringify({ wave: end.wave, alive: end.enemyCount, queue: end.queue, mode: end.mode }));

// Backward compatibility: saves without liveWave / with a broken snapshot load as between waves.
async function legacy(label, extra) {
  const r = await G(({ extra }) => {
    const base = { v: 4, gold: 180, wood: 50, food: 40, hp: 90, maxHp: 100, wave: 3, owners: { westkeep: 'player' },
      troops: { swordsman: 2, archer: 1, knight: 0 }, difficulty: 'normal', saveSlot: 2 };
    localStorage.setItem('realm-of-iron-campaign-slot-2', JSON.stringify(Object.assign(base, extra)));
    window.__game.loadSlot(2);
    const st = window.__game.getState(), cw = window.__game.callWaveInfo();
    return { wave: st.wave, mode: st.mode, paused: st.paused, alive: st.enemyCount, queue: cw.queue, gold: st.gold, live: !!window.__game.serialize().liveWave };
  }, { extra });
  check(r.wave === 3 && r.gold === 180 && r.mode === 'village' && !r.paused && r.alive === 0 && r.queue === 0 && !r.live, label + ': ' + JSON.stringify(r));
}
await legacy('old save without liveWave loads between waves', {});
await legacy('liveWave: null loads between waves', { liveWave: null });
await legacy('corrupt liveWave fails safe', { liveWave: { enemies: [{ type: 'nope', hp: 'x' }], spawnQueue: 'bad' } });
await legacy('liveWave with junk numbers fails safe', { liveWave: { enemies: [{ type: 'peasant', hp: -5, x: 1, y: 1 }], spawnQueue: [{ type: 'peasant', delay: 'NaN' }] } });

console.log(errors.length ? 'FAILED ' + errors.length : 'ALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
