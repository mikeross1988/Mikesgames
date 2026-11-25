import { chromium } from 'playwright-core';
import { pathToFileURL } from 'url';
import { mkdirSync } from 'fs';
const url = pathToFileURL(process.argv[2] || '/workspace/medieval-game/src/realm-of-iron.src.html').href;
const SHOT = process.argv[3] || '/workspace/medieval-game/screens';
mkdirSync(SHOT, { recursive: true });
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
function check(c, m) { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) errors.push(m); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'], headless: true });
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2.2, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('realm-of-iron-no-install-prompt', '1'); });
await page.goto(url); await page.waitForFunction(() => window.__game); await sleep(250);
const G = (fn, a) => page.evaluate(fn, a);

// Migration: an old v2 save lands in slot 1
await G(() => {
  const raw = JSON.stringify({
    v: 2, gold: 222, wood: 40, food: 30, hp: 100, maxHp: 100, wave: 4,
    owners: { westkeep: 'player' }, troops: { swordsman: 0, archer: 0, knight: 0 },
    buildings: { house: 1, farm: 1, mill: 1, mine: 0, barracks: 0, blacksmith: 0, walls: 0 }
  });
  localStorage.setItem('realm-of-iron-campaign-v2', raw);
  localStorage.setItem('westkeep-campaign-v2', raw);
});
// The title screen calls hasSave() -> migrateSaves() every frame (drawStart), so by the time this
// explicit call runs the game has usually already copied the legacy save into slot 1 and reports
// { already: true, slot: 1 }. Either outcome is correct; what matters is that slot 1 now holds the
// legacy campaign byte-for-byte and the legacy keys are left in place.
const mig = await G(() => window.__game.migrateSaves());
const slots0 = await G(() => window.__game.saveSlots());
const migRaw = await G(() => ({ slot1: localStorage.getItem('realm-of-iron-campaign-slot-1'), legacyNew: localStorage.getItem('realm-of-iron-campaign-v2'), legacyOld: localStorage.getItem('westkeep-campaign-v2') }));
check(mig && mig.slot === 1 && (mig.migrated || mig.already), 'legacy campaign is migrated into slot 1 (now or by the title screen): ' + JSON.stringify(mig));
check(migRaw.slot1 && migRaw.slot1 === migRaw.legacyNew && migRaw.legacyNew === migRaw.legacyOld, 'slot 1 is a byte-identical copy of the legacy save and the legacy keys are kept');
check(slots0 && slots0[0] && !slots0[0].empty && slots0[0].gold === 222 && slots0[0].wave === 4, 'slot 1 holds the old save: ' + JSON.stringify(slots0));
check(slots0[1].empty && slots0[2].empty, 'slots 2 and 3 start empty');

await G(() => window.__game.loadSlot(1));
await sleep(200);
const loaded = await G(() => { const s = window.__game.getState(); return { gold: s.gold, wave: s.wave, slot: window.__game.activeSlot(), diff: window.__game.difficulty() }; });
check(loaded.gold === 222 && loaded.wave === 4 && loaded.slot === 1 && loaded.diff === 'normal', 'Continue restores the migrated campaign as Normal in slot 1: ' + JSON.stringify(loaded));

// New games on Easy / Hard write their own slots and do not clobber slot 1's identity after we overwrite intentionally on slot 2/3
await G(() => window.__game.start({ difficulty: 'easy', slot: 2 }));
await sleep(200);
const easy = await G(() => ({ gold: window.__game.getState().gold, diff: window.__game.difficulty(), slot: window.__game.activeSlot(), hp: window.__game.getState().hp }));
check(easy.diff === 'easy' && easy.slot === 2 && easy.gold > 100, 'Easy starts with extra gold in slot 2: ' + JSON.stringify(easy));
await G(() => window.__game.saveNow());

await G(() => window.__game.start({ difficulty: 'hard', slot: 3 }));
await sleep(200);
const hard = await G(() => ({ gold: window.__game.getState().gold, diff: window.__game.difficulty(), slot: window.__game.activeSlot() }));
check(hard.diff === 'hard' && hard.slot === 3 && hard.gold < 100, 'Hard starts with less gold in slot 3: ' + JSON.stringify(hard));
await G(() => window.__game.saveNow());

const all = await G(() => window.__game.saveSlots());
check(all[0] && !all[0].empty && all[0].gold === 222, 'slot 1 still has the migrated campaign: ' + JSON.stringify(all[0]));
check(all[1] && !all[1].empty && all[1].difficulty === 'easy', 'slot 2 is the Easy run: ' + JSON.stringify(all[1]));
check(all[2] && !all[2].empty && all[2].difficulty === 'hard', 'slot 3 is the Hard run: ' + JSON.stringify(all[2]));

// Reloading slot 2 restores Easy
await G(() => window.__game.gotoTitle());
await G(() => window.__game.loadSlot(2));
const again = await G(() => ({ gold: window.__game.getState().gold, diff: window.__game.difficulty(), slot: window.__game.activeSlot() }));
check(again.diff === 'easy' && again.slot === 2 && again.gold === easy.gold, 'loadSlot(2) restores the Easy campaign: ' + JSON.stringify(again));

// Legacy keys still mirror the active slot (slot 2 now)
const legacy = await G(() => {
  const raw = localStorage.getItem('realm-of-iron-campaign-v2');
  const d = raw ? JSON.parse(raw) : null;
  return d && { gold: d.gold, difficulty: d.difficulty, saveSlot: d.saveSlot };
});
check(legacy && legacy.difficulty === 'easy' && legacy.saveSlot === 2, 'legacy campaign key mirrors the active slot: ' + JSON.stringify(legacy));

// Enemy HP is weaker on Easy than Hard (same wave peasant)
await G(() => window.__game.start({ difficulty: 'easy', slot: 2 }));
const easyHp = await G(() => { const e = window.__game.spawnEnemy('peasant', 4); return e.hp; });
await G(() => window.__game.start({ difficulty: 'hard', slot: 3 }));
const hardHp = await G(() => { const e = window.__game.spawnEnemy('peasant', 4); return e.hp; });
check(hardHp > easyHp, `Hard peasant has more HP than Easy (${hardHp} > ${easyHp})`);

// Castle HP is distinct per difficulty (Easy 125, Normal 100, Hard 80)
const castle = await G(async () => {
  const out = {};
  window.__game.start({ difficulty: 'easy', slot: 2 });
  out.easy = window.__game.getState().maxHp;
  window.__game.start({ difficulty: 'normal', slot: 2 });
  out.normal = window.__game.getState().maxHp;
  window.__game.start({ difficulty: 'hard', slot: 3 });
  out.hard = window.__game.getState().maxHp;
  return out;
});
check(castle.easy === 125, 'Easy castle HP is 125: ' + JSON.stringify(castle));
check(castle.normal === 100, 'Normal castle HP is 100: ' + JSON.stringify(castle));
check(castle.hard === 80, 'Hard castle HP is 80: ' + JSON.stringify(castle));

// Migration is safe when slot 1 is already occupied: unique legacy goes to the first empty slot
const migrateSafe = await G(() => {
  const mk = (gold, wave) => JSON.stringify({
    v: 2, gold, wood: 10, food: 10, hp: 100, maxHp: 100, wave,
    owners: { westkeep: 'player' }, troops: { swordsman: 0, archer: 0, knight: 0 },
    buildings: { house: 1, farm: 1, mill: 1, mine: 0, barracks: 0, blacksmith: 0, walls: 0 }
  });
  localStorage.removeItem('realm-of-iron-campaign-slot-1');
  localStorage.removeItem('realm-of-iron-campaign-slot-2');
  localStorage.removeItem('realm-of-iron-campaign-slot-3');
  localStorage.removeItem('realm-of-iron-campaign-v2');
  localStorage.removeItem('westkeep-campaign-v2');
  localStorage.setItem('realm-of-iron-campaign-slot-1', mk(111, 5));
  localStorage.setItem('realm-of-iron-campaign-v2', mk(333, 7));
  const mig = window.__game.migrateSaves();
  const slots = window.__game.saveSlots();
  // Saving the slot-1 campaign must not wipe the rescued slot-2 campaign
  window.__game.loadSlot(1);
  window.__game.saveNow();
  const after = window.__game.saveSlots();
  // All slots full + a new unique legacy must not overwrite anything
  localStorage.setItem('realm-of-iron-campaign-slot-3', mk(200, 2));
  localStorage.setItem('realm-of-iron-campaign-v2', mk(444, 9));
  const blocked = window.__game.migrateSaves();
  const full = window.__game.saveSlots();
  return {
    mig, blocked,
    slot1: slots[0] && slots[0].gold,
    slot2: slots[1] && slots[1].gold,
    after2: after[1] && after[1].gold,
    full: full.map(s => s.gold),
    slot1Full: full[0] && full[0].gold
  };
});
check(migrateSafe.mig && migrateSafe.mig.migrated && migrateSafe.mig.slot === 2, 'unique legacy migrates to empty slot 2: ' + JSON.stringify(migrateSafe.mig));
check(migrateSafe.slot1 === 111, 'occupied slot 1 is left alone: ' + JSON.stringify(migrateSafe));
check(migrateSafe.slot2 === 333, 'legacy campaign lands in slot 2: ' + JSON.stringify(migrateSafe));
check(migrateSafe.after2 === 333, 'saving slot 1 does not overwrite the rescued slot 2: ' + JSON.stringify(migrateSafe));
check(migrateSafe.blocked && migrateSafe.blocked.blocked, 'migration is blocked when every slot is full: ' + JSON.stringify(migrateSafe.blocked));
check(migrateSafe.slot1Full === 111 && migrateSafe.full[1] === 333 && migrateSafe.full[2] === 200, 'full slots are not overwritten by a leftover legacy: ' + JSON.stringify(migrateSafe.full));

await G(() => { window.__game.gotoTitle(); });
await sleep(200);
await page.screenshot({ path: `${SHOT}/v141-saves-title-portrait-360.png` });
console.log('SHOT v141-saves-title-portrait-360');

console.log('errors', JSON.stringify(errors));
await browser.close();
if (errors.length) process.exit(1);
