import * as G from './logic/game.ts';
import { serialize, deserialize, SAVE_KEY } from './logic/save.ts';
import { fmt } from './logic/format.ts';
import * as UI from './render/ui.ts';
import { initMap, drawMap, spritesReady, mapRenderInfo, resizeMap } from './render/map.ts';

// Storage that never crashes: phones can block localStorage (content:// files, private mode). Falls back to memory.
const mem: Record<string, string> = {};
function ls(): Storage | null { try { return window.localStorage; } catch { return null; } }
const store = {
  get(k: string): string | null { try { const s = ls(); if (s) return s.getItem(k); } catch {} return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
  set(k: string, v: string) { mem[k] = v; try { const s = ls(); if (s) s.setItem(k, v); } catch {} },
  del(k: string) { delete mem[k]; try { const s = ls(); if (s) s.removeItem(k); } catch {} },
};

const now = () => Date.now();
const loaded = deserialize(store.get(SAVE_KEY), now());
let state = loaded.state;
let lastSave = 0;
function saveNow() { store.set(SAVE_KEY, serialize(state)); lastSave = now(); }

UI.build();
let knownClients = new Set(G.unlockedClients(state));
function announceUnlocks() {
  for (const id of G.unlockedClients(state)) if (!knownClients.has(id)) {
    const c = G.clientDef(id)!; const j = G.JOBS.find((x) => x.client === id);
    UI.toast(`⭐ New client: ${c.name}!` + (j ? ` New job: ${j.short}` : ''));
  }
  knownClients = new Set(G.unlockedClients(state));
}
initMap(document.getElementById('map') as HTMLCanvasElement);

function tick() {
  const t = now();
  const r = G.applyElapsed(state, t);
  const away = r.seconds >= G.BALANCE.offlinePopupMinSeconds && (r.earned > 0 || r.spent > 0);
  if (away) UI.showWelcome(G.awayLines(r));
  else if (r.seconds < 5) {
    G.tickRush(state, r.seconds); // rush calls only happen while you are playing
    const ev = G.tickMike(state, r.seconds, t);
    if (ev.rantStarted) UI.shake();
    if (ev.ended) UI.toast(`📻 Mike: ${ev.ended.callback}`);
  }
  if (!away) {
    const a = r.buys && r.buys[r.buys.length - 1];
    if (a) UI.toast('Service manager bought: ' + (state.buyLog[0]?.text || a.reason));
  }
  announceUnlocks();
  UI.render(state, t);
  if (t - lastSave > G.BALANCE.autosaveSeconds * 1000) saveNow();
}

document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null;
  if (!b || b.disabled) return;
  const id = b.dataset.id!, act = b.dataset.act!;
  const rc = b.getBoundingClientRect();
  const x = rc.left + rc.width / 2, y = rc.top;
  if (act === 'tap') {
    const r = G.tap(state, id);
    if (r.earned > 0) UI.floatText((r.emergency ? '⚡ RUSH JOB! +$' : '+$') + fmt(r.earned), x, y, r.emergency);
    try { navigator.vibrate?.(r.emergency ? 40 : 8); } catch {}
  } else if (act === 'hire') {
    if (G.hire(state, id)) UI.floatText('👷 +1 tech', x, y);
  } else if (act === 'send') {
    const n = G.dispatch(state, id, 1);
    if (n > 0) UI.floatText('🚐 Sent out', x, y);
  } else if (act === 'sendall') {
    const n = G.sendAll(state);
    if (n > 0) UI.floatText(`🚐 Sent ${n}`, x, y);
  } else if (act === 'rush') {
    const r = G.rushRespond(state);
    if (r.done) { UI.floatText('📞 +$' + fmt(r.bonus), x, y, true); UI.toast('Rush call done! Bonus $' + fmt(r.bonus)); }
  } else if (act === 'upgrade') {
    if (G.buyUpgrade(state, id)) UI.floatText('⬆ ' + (G.upgradeDef(id)?.name ?? ''), x, y);
  }
  UI.render(state, now());
  saveNow();
});
document.getElementById('buy-log-toggle')!.addEventListener('click', () => {
  document.getElementById('buy-log')!.classList.toggle('open');
});
document.getElementById('modal-ok')!.addEventListener('click', UI.hideModal);
// tap outside the popup box closes it
document.getElementById('modal')!.addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) UI.hideModal(); });

let resetArmed = 0;
document.getElementById('reset')!.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLButtonElement;
  if (!resetArmed) { resetArmed = 1; b.textContent = 'Tap again to erase everything'; setTimeout(() => { resetArmed = 0; b.textContent = 'Reset save'; }, 4000); return; }
  resetArmed = 0; b.textContent = 'Reset save';
  state = G.newGame(now(), now() >>> 0); saveNow(); UI.render(state, now());
});

document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); else tick(); });
window.addEventListener('pagehide', saveNow);

// Test / device-check hooks (harmless in play).
(window as any).__fci = {
  get state() { return state; },
  saveNow,
  spritesReady,
  mapRenderInfo,
  resizeMap,
  debugShowWelcome() { UI.showWelcome(G.awayLines({ seconds: 8 * 3600, capped: true, earned: 123456789, spent: 9999999, byJob: { extinguisher: 1e6, alarm: 5e6, annual: 2e7, sprinkler: 9e7 }, hires: { alarm: 4, annual: 3 }, repGained: 4.5e6, unlocked: ['office', 'factory', 'hospital'],
    buys: [{ kind: 'hire', id: 'nfpa25a', cost: 1, reason: 'Hire NFPA 25 Annual: best return' }, { kind: 'upgrade', id: 'sprinter', cost: 1, reason: 'Buy Sprinter Van: best return' }, { kind: 'upgrade', id: 'gauges', cost: 1, reason: 'Buy Calibrated Test Gauges: best return' }] })); },
  debugShowRush(title?: string) { state.rush = { job: 'sprinkler', left: 8, need: 6, taps: 2, title: title || G.rushTitle(state, 'sprinkler') }; UI.render(state, now()); },
  debugShowMike() {
    if (state.jobs.extinguisher.out < 1) { state.jobs.extinguisher.techs = Math.max(1, state.jobs.extinguisher.techs); state.jobs.extinguisher.out = 1; }
    state.daysRuined = Math.max(1, state.daysRuined);
    state.fridaysRuined = Math.max(1, state.fridaysRuined);
    const dur = G.MIKE.durationSeconds;
    state.mike = {
      tech: 'Mike', title: G.MIKE.titles[0], quip: G.MIKE.quips[0], callback: G.MIKE.callbacks[0],
      rant: G.MIKE.rants[0], left: dur * 0.6, duration: dur, pulledJob: 'extinguisher',
      stormed: false, rantAt: dur * G.MIKE.rantAtFraction, payout: G.MIKE.payout,
    };
    UI.render(state, now());
  },
  debugGiveCash(n: number) { state.cash = Math.min(G.BALANCE.maxCash, state.cash + n); UI.render(state, now()); },
  debugManagerBuy() {
    state.upgrades.manager = Math.max(1, state.upgrades.manager || 0);
    state.cash = Math.max(state.cash, 5000);
    const a = G.estimatorStep(state);
    if (a) UI.toast('Service manager bought: ' + (state.buyLog[0]?.text || a.reason));
    UI.render(state, now());
  },
  debugShowBuyLog() {
    state.upgrades.manager = Math.max(1, state.upgrades.manager || 0);
    const samples = ['Used Pickup, $1.5K', 'Extinguishers, $31', 'Van Maintenance, $3.1K', 'Tools & Test Gear, $2.5K', 'Alarm Verification, $150', 'Cargo Van, $125K', 'Pro Tool Kit, $5.0K', 'Annual Alarm, $1.5K', 'Calibrated Test Gauges, $400K', 'Sprinklers, $15K', 'extra that should be dropped, $1'];
    state.buyLog = samples.slice(0, 10).map((text, i) => ({ text, cost: 1000 + i }));
    document.getElementById('buy-log')!.classList.add('open');
    UI.render(state, now());
  },
  debugLateGame() {
    for (const j of G.JOBS) { state.jobs[j.id].unlocked = true; state.jobs[j.id].techs = G.BALANCE.maxTechsPerJob - 1; state.jobs[j.id].out = G.BALANCE.maxTechsPerJob - 2; }
    for (const c of G.CLIENTS) state.clients[c.id] = true;
    state.rep = 9.99e15; knownClients = new Set(G.unlockedClients(state));
    for (const u of G.UPGRADES) state.upgrades[u.id] = u.maxLevel - 1;
    state.cash = 999_999_999_999_999_999; UI.render(state, now());
  },
};

if (loaded.ok) tick(); else { saveNow(); UI.render(state, now()); }
setInterval(tick, 100);
let lastDraw = 0;
function frame(ts: number) { if (ts - lastDraw > 33) { lastDraw = ts; drawMap(state, now()); } requestAnimationFrame(frame); }
requestAnimationFrame(frame);
