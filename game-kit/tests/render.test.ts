/**
 * Canvas renderer tests. Uses a fake 2D context — no browser needed.
 * Written first (red), then src/render/canvas.ts was filled in.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRenderer } from '../src/render/canvas.ts';
import type { GameState } from '../src/logic/types.ts';

function fakeCanvas() {
  const calls: Array<{ op: string; args: unknown[] }> = [];
  const ctx = {
    fillStyle: '',
    fillRect: (...args: number[]) => calls.push({ op: 'fillRect', args }),
    beginPath: () => calls.push({ op: 'beginPath', args: [] }),
    arc: (...args: number[]) => calls.push({ op: 'arc', args }),
    fill: () => calls.push({ op: 'fill', args: [ctx.fillStyle] }),
  };
  const canvas = {
    width: 360,
    height: 640,
    getContext: (id: string) => {
      calls.push({ op: 'getContext', args: [id] });
      if (id !== '2d') return null;
      return ctx;
    },
  };
  return { canvas, ctx, calls };
}

const state: GameState = {
  world: { width: 360, height: 640 },
  units: [
    { id: 'a', x: 20, y: 30, vx: 0, vy: 0, radius: 14, color: '#3d8bfd', team: 'blue' },
    { id: 'b', x: 80, y: 90, vx: 0, vy: 0, radius: 16, color: '#e05d4c', team: 'red' },
  ],
};

describe('createRenderer', () => {
  it('draws the background and one circle per unit', () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createRenderer(canvas);
    renderer.draw(state);

    const fills = calls.filter((c) => c.op === 'fillRect');
    assert.ok(fills.length >= 1, 'expected a background fillRect');

    const arcs = calls.filter((c) => c.op === 'arc');
    assert.equal(arcs.length, 2);
    assert.deepEqual(arcs[0].args.slice(0, 3), [20, 30, 14]);
    assert.deepEqual(arcs[1].args.slice(0, 3), [80, 90, 16]);

    const styleFills = calls.filter((c) => c.op === 'fill');
    assert.equal(styleFills[0].args[0], '#3d8bfd');
    assert.equal(styleFills[1].args[0], '#e05d4c');
  });

  it('throws when a 2D context is not available', () => {
    const canvas = { getContext: () => null };
    assert.throws(() => createRenderer(canvas), /2d/);
  });
});
