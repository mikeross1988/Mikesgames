import { createGame, tick } from './logic/game.ts';
import { createRenderer } from './render/canvas.ts';
import world from './data/world.json' with { type: 'json' };
import unitsFile from './data/units.json' with { type: 'json' };
import type { GameData, GameState } from './logic/types.ts';

const data: GameData = { world, units: unitsFile.units };

const canvas = document.getElementById('game') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLElement;
const reset = document.getElementById('reset') as HTMLButtonElement;

let state: GameState = createGame(data);
const renderer = createRenderer(canvas);

function fitCanvas(): void {
  const rect = stage.getBoundingClientRect();
  const aspect = state.world.width / state.world.height;
  let width = rect.width;
  let height = width / aspect;
  if (height > rect.height) {
    height = rect.height;
    width = height * aspect;
  }
  canvas.width = state.world.width;
  canvas.height = state.world.height;
  canvas.style.width = `${Math.max(0, width)}px`;
  canvas.style.height = `${Math.max(0, height)}px`;
}

reset.addEventListener('click', () => {
  state = createGame(data);
  renderer.draw(state);
});

window.addEventListener('resize', fitCanvas);
window.addEventListener('orientationchange', fitCanvas);

let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tick(state, dt);
  renderer.draw(state);
  requestAnimationFrame(loop);
}

fitCanvas();
renderer.draw(state);
requestAnimationFrame(loop);
