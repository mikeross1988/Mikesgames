// Isometric canvas rendering of the city. Reads state and the clock; never ticks the game.
// Crisp on phones: backing store = native iso size x an INTEGER scale in device pixels, smoothing off,
// every sprite at whole native pixels. Ground diamonds are drawn in code; buildings and vans are PixelLab art.
import * as G from '../logic/game.ts';
import * as M from '../logic/map.ts';
import * as I from '../logic/iso.ts';
import { fmt } from '../logic/format.ts';
import { ISO_ATLAS, ISO_RECTS } from './isoart.ts';

const W = I.ISO.w, H = I.ISO.h, T = M.MAP.tile;
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let atlas: HTMLImageElement | null = null;
let ready = false;
let scale = 1, dpr = 1;
let ground: HTMLCanvasElement | null = null;
const derived: Record<string, HTMLCanvasElement> = {};
let allInteger = true;
const lastCycle: Record<string, number> = {};
let pops: { x: number; y: number; t0: number; text: string }[] = [];
const VAN_COLORS = ['#d63a2f', '#345fa8', '#2f9d55', '#e08a1e', '#8a4fc0', '#1f9aa8'];

export function initMap(c: HTMLCanvasElement) {
  canvas = c; ctx = c.getContext('2d');
  atlas = new Image();
  atlas.onload = () => { try { buildDerived(); } catch {} ready = true; ground = null; };
  atlas.src = ISO_ATLAS;
  resizeMap();
  addEventListener('resize', resizeMap);
  addEventListener('orientationchange', resizeMap);
}
export const spritesReady = () => ready;

export function resizeMap() {
  if (!canvas) return;
  dpr = window.devicePixelRatio || 1;
  const parentW = (canvas.parentElement?.clientWidth || innerWidth) * dpr;
  const maxH = innerHeight * 0.62 * dpr;
  scale = Math.max(1, Math.floor(Math.min(parentW / W, maxH / H)));
  canvas.width = W * scale; canvas.height = H * scale;
  canvas.style.width = canvas.width / dpr + 'px';
  canvas.style.height = canvas.height / dpr + 'px';
}

function sub(name: string): HTMLCanvasElement {
  const r = ISO_RECTS[name];
  const c = document.createElement('canvas'); c.width = r[2]; c.height = r[3];
  const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  g.drawImage(atlas!, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
  return c;
}
/** Locked buildings (dark + ?) and per-job van stripe colours, made once from the atlas. */
function buildDerived() {
  for (const name of Object.keys(ISO_RECTS)) {
    if (name.startsWith('b_')) {
      const c = sub(name), g = c.getContext('2d')!;
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(16,20,28,0.62)'; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-over'; g.fillStyle = '#e6e8ef';
      const cx = Math.floor(c.width / 2), cy = Math.floor(c.height / 2);
      g.fillRect(cx - 1, cy - 6, 3, 7); g.fillRect(cx - 1, cy + 3, 3, 2);
      derived[name + ':locked'] = c;
    }
    if (name.startsWith('van_')) {
      VAN_COLORS.forEach((hex, i) => {
        const c = sub(name), g = c.getContext('2d')!;
        const d = g.getImageData(0, 0, c.width, c.height);
        const rr = parseInt(hex.slice(1, 3), 16), gg = parseInt(hex.slice(3, 5), 16), bb = parseInt(hex.slice(5, 7), 16);
        for (let k = 0; k < d.data.length; k += 4) {
          const R = d.data[k], Gc = d.data[k + 1], Bc = d.data[k + 2];
          if (d.data[k + 3] > 0 && R > 120 && R > Gc * 1.8 && R > Bc * 1.8) { const f = R / 220; d.data[k] = Math.min(255, rr * f); d.data[k + 1] = Math.min(255, gg * f); d.data[k + 2] = Math.min(255, bb * f); }
        }
        g.putImageData(d, 0, 0);
        derived[name + ':' + i] = c;
      });
    }
  }
}

function blit(g: CanvasRenderingContext2D, img: CanvasImageSource, w: number, h: number, x: number, y: number, flip = false) {
  const dx = Math.round(x), dy = Math.round(y);
  if (dx !== x || dy !== y) allInteger = false;
  if (!flip) g.drawImage(img, dx, dy);
  else { g.save(); g.translate(dx + w, dy); g.scale(-1, 1); g.drawImage(img, 0, 0); g.restore(); }
}
const isRoadTile = (x: number, y: number) => M.MAP.roads.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
const DIAMOND_ROWS = [2, 6, 10, 14, 18, 18, 14, 10, 6, 2]; // half-open widths per row of a 20x10 tile
function diamond(g: CanvasRenderingContext2D, x: number, y: number, col: string) {
  g.fillStyle = col;
  DIAMOND_ROWS.forEach((w, r) => g.fillRect(x + 10 - w / 2, y + r, w, 1));
}

function buildGround() {
  ground = ground || document.createElement('canvas');
  ground.width = W; ground.height = H;
  const g = ground.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#3f5a36'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < M.MAP.h; y += T) for (let x = 0; x < M.MAP.w; x += T) {
    const p = I.isoPt(x, y);
    let col: string;
    if (isRoadTile(x, y)) col = '#4a4d55';
    else {
      let near = false;
      for (const [dx, dy] of [[T, 0], [-T, 0], [0, T], [0, -T]]) if (isRoadTile(x + dx, y + dy)) near = true;
      col = near ? ((x / T + y / T) % 2 ? '#b9b4a6' : '#b1ac9e') : ((x / T + y / T) % 2 ? '#5d8f4a' : '#578845');
    }
    diamond(g, p.x - 10, p.y, col);
  }
  // lane dashes along road centre lines (skip intersections)
  g.fillStyle = '#e9e9e2';
  for (const r of M.MAP.roads) {
    if (r.dir === 'h') {
      const cy = r.y + r.h / 2;
      for (let x = r.x + 4; x < r.x + r.w; x += 12) if (!isRoadTile(x, r.y - 1)) { const p = I.isoPt(x, cy); g.fillRect(Math.round(p.x), Math.round(p.y), 3, 1); g.fillRect(Math.round(p.x) + 3, Math.round(p.y) + 1, 2, 1); }
    } else {
      const cx = r.x + r.w / 2;
      for (let y = r.y + 4; y < r.y + r.h; y += 12) if (!isRoadTile(r.x - 1, y)) { const p = I.isoPt(cx, y); g.fillRect(Math.round(p.x) - 3, Math.round(p.y), 3, 1); g.fillRect(Math.round(p.x) - 5, Math.round(p.y) + 1, 2, 1); }
    }
  }
  // small code-drawn trees on plain grass, deterministic
  for (let y = 0; y < M.MAP.h; y += T) for (let x = 0; x < M.MAP.w; x += T) {
    const free = !isRoadTile(x, y) && ![M.MAP.shop, ...M.MAP.buildings].some((b) => x + T > b.x - T && x < b.x + b.w + T && y + T > b.y - T && y < b.y + b.h + T);
    if (free && ((x / T) * 7 + (y / T) * 3) % 5 === 0) {
      const p = I.isoPt(x + T / 2, y + T / 2), tx = Math.round(p.x), ty = Math.round(p.y);
      g.fillStyle = '#5a3d22'; g.fillRect(tx, ty - 3, 2, 4);
      g.fillStyle = '#2f6b2a'; g.fillRect(tx - 3, ty - 9, 8, 6); g.fillRect(tx - 2, ty - 11, 6, 2);
      g.fillStyle = '#3f8a36'; g.fillRect(tx - 2, ty - 9, 3, 2);
    }
  }
}

export function drawMap(s: G.GameState, nowMs: number) {
  const g = ctx; if (!g || !canvas || !ready || !atlas) return;
  if (!ground) buildGround();
  allInteger = true;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(ground!, 0, 0, W * scale, H * scale);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.imageSmoothingEnabled = false;
  const t = nowMs / 1000;
  const val = G.valueMult(s);
  const shopP = I.isoPt(M.shopCurb().x, M.shopCurb().y);
  const bars: { x: number; y: number; w: number; p: number }[] = [];
  for (const it of I.drawList(s, t)) {
    if (it.kind === 'building') {
      const name = 'b_' + it.id, r = ISO_RECTS[name];
      const d = I.buildingDraw(it.b, r);
      const img = it.open ? null : derived[name + ':locked'];
      if (img) blit(g, img, r[2], r[3], d.x, d.y);
      else { if (d.x !== Math.round(d.x)) allInteger = false; g.drawImage(atlas, r[0], r[1], r[2], r[3], d.x, d.y, r[2], r[3]); }
      continue;
    }
    const v = it.v, p = v.pose;
    const key = v.job + ':' + v.slot.building;
    if (lastCycle[key] != null && p.cycle > lastCycle[key]) pops.push({ x: shopP.x, y: shopP.y - 14, t0: t, text: '+$' + fmt((G.jobDef(v.job)?.baseValue ?? 0) * val) });
    lastCycle[key] = p.cycle;
    const vs = I.vanSprite(p.facing);
    const r = ISO_RECTS[vs.name];
    const ci = Math.max(0, G.JOBS.findIndex((j) => j.id === v.job)) % VAN_COLORS.length;
    const c = I.isoPt(p.rect.x + p.rect.w / 2, p.rect.y + p.rect.h / 2);
    const x = Math.round(c.x - r[2] / 2), y = Math.round(c.y + 4 - r[3]);
    blit(g, derived[vs.name + ':' + ci] || derived[vs.name + ':0'], r[2], r[3], x, y, vs.flip);
    if (v.mike) { g.fillStyle = '#ffd24a'; g.fillRect(x + Math.floor(r[2] / 2) - 2, y - 3, 5, 3); g.fillStyle = '#1a1c24'; g.fillRect(x + Math.floor(r[2] / 2) - 1, y - 2, 3, 1); }
    if (p.phase === 'work') bars.push({ x, y: y - 5, w: r[2], p: p.progress });
  }
  for (const b of bars) {
    g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(b.x + 2, b.y, b.w - 4, 4);
    g.fillStyle = '#ffd24a'; g.fillRect(b.x + 3, b.y + 1, Math.round((b.w - 6) * b.p), 2);
  }
  // crisp text at device resolution
  g.setTransform(1, 0, 0, 1, 0, 0);
  const sb = I.buildingDraw(M.MAP.shop, ISO_RECTS.b_shop);
  g.font = `bold ${7 * scale}px monospace`; g.textAlign = 'center';
  const lx = sb.x + ISO_RECTS.b_shop[2] / 2, ly = sb.y - 2;
  g.fillStyle = 'rgba(20,24,30,0.8)'; g.fillRect((lx - 15) * scale, (ly - 8) * scale, 30 * scale, 10 * scale);
  g.fillStyle = '#ffd24a'; g.fillText('SHOP', lx * scale, ly * scale);
  pops = pops.filter((q) => t - q.t0 < 1.2).slice(-8);
  g.font = `bold ${8 * scale}px monospace`;
  for (const q of pops) { const a = 1 - (t - q.t0) / 1.2; g.fillStyle = `rgba(255,210,74,${a.toFixed(2)})`; g.fillText(q.text, q.x * scale, (q.y - (t - q.t0) * 14) * scale); }
}

export function mapRenderInfo() {
  const r = canvas!.getBoundingClientRect();
  return { scale, dpr, nativeW: W, nativeH: H, canvasW: canvas!.width, canvasH: canvas!.height, cssW: r.width, cssH: r.height, smoothing: ctx!.imageSmoothingEnabled, spritesInteger: allInteger, ready, iso: true };
}
