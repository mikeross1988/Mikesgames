import type { GameState } from '../logic/types.ts';

export type Renderer = {
  draw: (state: GameState) => void;
};

type Canvas2D = {
  fillStyle: string;
  fillRect: (x: number, y: number, w: number, h: number) => void;
  beginPath: () => void;
  arc: (x: number, y: number, r: number, start: number, end: number) => void;
  fill: () => void;
};

type CanvasLike = {
  width?: number;
  height?: number;
  getContext: (id: '2d') => unknown;
};

const BACKGROUND = '#0e1014';

/** Canvas 2D renderer. Reads game state; never ticks or mutates it. */
export function createRenderer(canvas: CanvasLike): Renderer {
  const ctx = canvas.getContext('2d') as Canvas2D | null;
  if (!ctx) throw new Error('Could not get a 2d canvas context');

  return {
    draw(state: GameState) {
      const w = canvas.width ?? state.world.width;
      const h = canvas.height ?? state.world.height;
      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(0, 0, w, h);
      for (const unit of state.units) {
        ctx.beginPath();
        ctx.arc(unit.x, unit.y, unit.radius, 0, Math.PI * 2);
        ctx.fillStyle = unit.color;
        ctx.fill();
      }
    },
  };
}
