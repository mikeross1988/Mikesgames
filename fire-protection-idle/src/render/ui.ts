// DOM rendering. Reads game state; never ticks it. Cards are built once, then only text is updated.
import * as G from '../logic/game.ts';
import { fmt } from '../logic/format.ts';

const $ = (id: string) => document.getElementById(id)!;
const el = (tag: string, cls?: string, text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
function btn(act: string, id: string, main: string) {
  const b = el('button') as HTMLButtonElement;
  b.type = 'button'; b.dataset.act = act; b.dataset.id = id;
  b.append(el('span', 'btn-main', main), el('span', 'btn-sub', ''));
  return b;
}

export function build() {
  const jobs = $('jobs'), ups = $('upgrades'), cl = $('clients');
  jobs.textContent = ''; ups.textContent = ''; cl.textContent = '';
  for (const j of G.JOBS) {
    const c = el('div', 'card'); c.dataset.id = j.id;
    const top = el('div', 'card-top');
    const tx = el('div', 'card-text');
    tx.append(el('div', 'card-name', j.name), el('div', 'card-tag', j.tag));
    top.append(el('div', 'icon', j.icon), tx);
    const info = el('div', 'card-info techs', '');
    const bar = el('div', 'bar'); bar.append(el('i'));
    const row = el('div', 'btns');
    row.append(btn('tap', j.id, 'Inspect'), btn('hire', j.id, 'Hire tech'), btn('send', j.id, 'Send out'));
    c.append(top, info, bar, row);
    jobs.append(c);
  }
  for (const cdef of G.CLIENTS) {
    const c = el('div', 'card'); c.dataset.id = cdef.id;
    const top = el('div', 'card-top');
    const tx = el('div', 'card-text');
    tx.append(el('div', 'card-name', cdef.name), el('div', 'card-tag', cdef.bonusText));
    top.append(el('div', 'icon', cdef.icon), tx);
    c.append(top, el('div', 'card-info cstatus', ''));
    cl.append(c);
  }
  for (const u of G.UPGRADES) {
    const c = el('div', 'card'); c.dataset.id = u.id;
    const top = el('div', 'card-top');
    const tx = el('div', 'card-text');
    tx.append(el('div', 'card-name', u.name), el('div', 'card-tag', u.desc));
    top.append(el('div', 'icon', u.icon), tx);
    const row = el('div', 'btns');
    row.append(btn('upgrade', u.id, u.kind === 'auto' ? 'Hire staff' : 'Upgrade'));
    c.append(top, el('div', 'card-info lvl', ''), row);
    if (u.id === 'manager') { const st = el('div', 'mgr-status', 'Not hired yet'); st.id = 'mgr-status'; c.append(st); }
    ups.append(c);
  }
}

function setSub(b: Element | null, text: string, disabled: boolean) {
  if (!b) return;
  (b as HTMLButtonElement).disabled = disabled;
  const sub = b.querySelector('.btn-sub')!;
  if (sub.textContent !== text) sub.textContent = text;
}
function setText(e: Element | null, t: string) { if (e && e.textContent !== t) e.textContent = t; }

export function render(s: G.GameState, nowMs: number) {
  setText($('cash'), '$' + fmt(s.cash));
  setText($('rate'), '$' + fmt(G.incomeRate(s)) + '/s');
  const nx = G.nextClient(s);
  setText($('rep'), `⭐ ${fmt(s.rep)} rep` + (nx ? ` · next: ${nx.name} at ${fmt(nx.rep)}` : ' · every client won'));
  const speed = G.speedMult(s);
  let waiting = 0;
  for (const j of G.JOBS) {
    const c = document.querySelector(`#jobs .card[data-id="${j.id}"]`)!;
    const st = s.jobs[j.id];
    c.classList.toggle('locked', !st.unlocked);
    const q = (a: string) => c.querySelector(`[data-act="${a}"]`) as HTMLElement;
    (c.querySelector('.btns') as HTMLElement).style.display = st.unlocked ? '' : 'none';
    (c.querySelector('.bar') as HTMLElement).style.display = st.unlocked ? '' : 'none';
    if (st.unlocked) {
      const idle = G.idleTechs(s, j.id);
      waiting += idle;
      setText(c.querySelector('.techs'), `Techs: ${st.techs} · out ${st.out} · $${fmt(G.jobRate(s, j.id))}/s`);
      setSub(q('tap'), '+$' + fmt(G.tapValue(s, j.id)), false);
      const hc = G.hireCost(s, j.id);
      setSub(q('hire'), hc === Infinity ? 'Max crew' : '$' + fmt(hc), !(hc <= s.cash));
      setSub(q('send'), idle > 0 ? idle + ' waiting' : 'none waiting', idle <= 0);
      const cycle = Math.max(3, j.baseSeconds / speed);
      const frac = st.out > 0 ? ((nowMs / 1000) % cycle) / cycle : 0;
      ((c.querySelector('.bar i')) as HTMLElement).style.width = (frac * 100).toFixed(0) + '%';
    } else {
      setText(c.querySelector('.techs'), `🔒 Win ${G.clientDef(j.client)!.name} (⭐ ${fmt(G.clientRepNeeded(j.client))} rep)`);
      const cl = G.clientDef(j.client)!;
    }
  }
  const sa = $('sendall') as HTMLButtonElement;
  sa.disabled = waiting <= 0;
  setText(sa.querySelector('.btn-sub'), waiting > 0 ? `${waiting} waiting` : 'all out');
  for (const cdef of G.CLIENTS) {
    const c = document.querySelector(`#clients .card[data-id="${cdef.id}"]`)!;
    const open = s.clients[cdef.id];
    c.classList.toggle('locked', !open);
    setText(c.querySelector('.cstatus'), open ? '✅ Client · ' + (G.JOBS.find((j) => j.client === cdef.id)?.short ?? '') : `🔒 Needs ⭐ ${fmt(cdef.rep)} rep (${Math.min(99, Math.floor((s.rep / Math.max(1, cdef.rep)) * 100))}%)`);
  }
  for (const u of G.UPGRADES) {
    const c = document.querySelector(`#upgrades .card[data-id="${u.id}"]`)!;
    const lv = s.upgrades[u.id] || 0;
    const req = u.requires && !G.upgradeAvailable(s, u.id) && lv < u.maxLevel ? G.upgradeDef(u.requires)! : null;
    setText(c.querySelector('.lvl'), u.maxLevel === 1 ? (lv ? 'Owned' : req ? `Needs ${req.name} first` : 'Not owned') : `Level ${lv}/${u.maxLevel}`);
    const cost = G.upgradeCost(s, u.id);
    setSub(c.querySelector('button'), cost === Infinity ? (u.maxLevel === 1 ? 'Owned' : 'Maxed') : req ? 'Locked' : '$' + fmt(cost), !(cost <= s.cash) || !!req);
  }
  // rush row (always present so the page never jumps)
  const rb = document.querySelector('#rush [data-act="rush"]') as HTMLButtonElement;
  const r = s.rush;
  if (r) {
    const jd = G.jobDef(r.job)!;
    setText($('rush-text'), `📞 ${r.title || jd.name}! +$${fmt(G.rushBonus(s, r.job))}`);
    rb.disabled = false;
    setSub(rb, `Respond ${r.taps}/${r.need}`, false);
    ($('rush-bar') as HTMLElement).style.width = Math.max(0, (r.left / G.BALANCE.rush.timeLimit) * 100).toFixed(0) + '%';
    $('rush').classList.add('active');
  } else {
    setText($('rush-text'), '📞 Phone is quiet. Rush calls pay a bonus.');
    rb.disabled = true;
    setSub(rb, 'Respond', true);
    ($('rush-bar') as HTMLElement).style.width = '0%';
    $('rush').classList.remove('active');
  }
  setText($('mike-stat'), `Days ruined: ${s.daysRuined} (Fridays: ${s.fridaysRuined})`);
  const box = $('mike-call');
  const m = s.mike;
  if (m) {
    const elapsed = m.duration - m.left;
    const ranting = !!(m.rant && elapsed >= m.rantAt);
    box.classList.add('active');
    box.classList.toggle('ranting', ranting);
    setText($('mike-title'), `📞 ${m.title} — Mike is on it`);
    setText($('mike-line'), m.quip);
    setText($('mike-rant'), ranting && m.rant ? `📻 ${m.rant}` : '');
    setText($('mike-morale'), ranting ? `Office morale −${G.MIKE.moraleHit}` : '');
    ($('mike-bar') as HTMLElement).style.width = Math.max(0, (m.left / Math.max(0.01, m.duration)) * 100).toFixed(0) + '%';
  } else {
    box.classList.remove('active', 'ranting');
    setText($('mike-title'), '');
    setText($('mike-line'), '');
    setText($('mike-rant'), '');
    setText($('mike-morale'), '');
    ($('mike-bar') as HTMLElement).style.width = '0%';
  }
  const mgr = document.querySelector('#upgrades .card[data-id="manager"] .mgr-status');
  setText(mgr, G.managerStatus(s));
  const list = $('buy-log-list');
  if (list) {
    const items = s.buyLog || [];
    if (list.childElementCount !== items.length || (items[0] && list.firstElementChild?.textContent !== items[0].text)) {
      list.textContent = '';
      for (const b of items) list.append(el('li', '', b.text));
    }
  }
}

export function floatText(text: string, x: number, y: number, emergency = false) {
  const f = el('div', 'float' + (emergency ? ' emerg' : ''), text);
  f.style.left = Math.max(40, Math.min(innerWidth - 40, x)) + 'px'; f.style.top = y + 'px';
  document.body.append(f);
  setTimeout(() => f.remove(), 950);
}
let toastTimer: any = 0;
export function toast(text: string) {
  const t = $('toast'); t.textContent = text; t.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.display = 'none'; }, 2500);
}
export function showWelcome(lines: string[]) {
  setText($('modal-title'), 'Welcome back to the shop');
  setText($('modal-body'), lines.join('\n'));
  $('modal').style.display = 'flex';
}
export function hideModal() { $('modal').style.display = 'none'; }

export function shake() {
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch {}
  document.body.classList.remove('mike-shake');
  void document.body.offsetWidth;
  document.body.classList.add('mike-shake');
  setTimeout(() => document.body.classList.remove('mike-shake'), 450);
}
