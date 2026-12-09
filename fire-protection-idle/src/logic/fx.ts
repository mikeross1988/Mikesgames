// Floating "+$" text: rapid taps on the same button merge into one float, and only a few live at once.
// This is what keeps a tap flood from piling up hundreds of DOM nodes (the v0.3 freeze). Pure.
import { fmt } from './format.ts';
export interface Float { key: string; amount: number; prefix: string; x: number; y: number; t0: number; count: number; hot?: boolean }
export const MAX_FLOATS = 6;
export const MERGE_MS = 450;
export const LIFE_MS = 900;
export function addFloat(list: Float[], f: { key: string; amount: number; prefix: string; x: number; y: number; hot?: boolean }, now: number): Float[] {
  const live = list.filter((q) => now - q.t0 < LIFE_MS);
  const last = live.length ? live[live.length - 1] : null;
  const same = live.find((q) => q.key === f.key && now - q.t0 < MERGE_MS);
  if (same && Number.isFinite(f.amount)) { same.amount += f.amount; same.count++; same.t0 = now; same.hot = same.hot || f.hot; void last; return live; }
  live.push({ ...f, t0: now, count: 1 });
  return live.slice(-MAX_FLOATS);
}
export const liveFloats = (list: Float[], now: number) => list.filter((q) => now - q.t0 < LIFE_MS);
export const floatText = (f: Float) => (f.amount > 0 ? f.prefix + fmt(f.amount) : f.prefix) + (f.count > 1 ? ` ×${f.count}` : '');
