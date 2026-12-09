// v0.5: on-screen text timing (Mike: "text goes away too fast"). Pure, clock passed in.
// Every toast stays up at least baseMs + perCharMs per character, waits its turn (FIFO), and a tap dismisses it.
import balance from '../data/balance.json' with { type: 'json' };

const RT = balance.readTime;
export const MAX = RT.maxQueue;
export interface Item { text: string; key: string; until: number } // until: set when it reaches the screen
export interface Queue { items: Item[]; shownAt: number }

/** Minimum on-screen time for a line. Counts characters (an emoji is one). */
export const readMs = (text: string) => RT.baseMs + RT.perCharMs * [...String(text ?? '')].length;
export const empty = (): Queue => ({ items: [], shownAt: 0 });

function show(q: Queue, now: number): Queue {
  if (!q.items.length) return q;
  const [h, ...rest] = q.items;
  return { items: [{ ...h, until: now + readMs(h.text) }, ...rest], shownAt: now };
}

export function push(q: Queue, text: string, now: number, key = text): Queue {
  if (q.items.some((i) => i.text === text)) return q;
  let items = q.items.slice();
  const same = items.findIndex((i, k) => k > 0 && i.key === key);
  if (same > 0) items[same] = { ...items[same], text };
  else items.push({ text, key, until: 0 });
  // bounded backlog: drop the oldest WAITING items, never the one on screen
  while (items.length > MAX) items.splice(1, 1);
  const out = { items, shownAt: q.shownAt };
  return q.items.length ? out : show(out, now);
}
/** Advance: retire the item on screen once its time is up. */
export function tick(q: Queue, now: number): Queue {
  let r = q;
  while (r.items.length && r.items[0].until > 0 && now >= r.items[0].until) r = show({ items: r.items.slice(1), shownAt: r.shownAt }, r.items[0].until);
  return r;
}
export const current = (q: Queue, now: number): Item | null => { const r = tick(q, now); return r.items[0] ?? null; };
export const dismiss = (q: Queue, now: number): Queue => show({ items: tick(q, now).items.slice(1), shownAt: now }, now);
