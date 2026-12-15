import { project } from './map';
import { oak, outline, slab, wallPlane } from './wallPlane';

// The front face hangs on the glass between Reception and QA.
const wall = project(-134, 116);
const left = wall.x, top = wall.y - 42;
const width = 64, height = 38;
export const planSign = { x: left + width / 2, y: top - width / 2 - 13 };

export function insidePlanBoard(x: number, y: number) {
  const u = x - left;
  const v = y - top + Math.floor(u / 2);
  return u >= -4 && u < width + 2 && v >= -5 && v < height + 4;
}

// Project the columns at native resolution so fractional zoom can't open seams.
const sprites = new Map<string, HTMLCanvasElement>();
const padding = 6;

export function drawPlanBoard(c: CanvasRenderingContext2D, active: boolean, checks: boolean[]) {
  const key = (active ? 'hover' : 'idle') + checks.slice(0, 3).join();
  let sprite = sprites.get(key);
  if (!sprite) {
    sprite = document.createElement('canvas');
    sprite.width = width + padding * 2;
    sprite.height = height + width / 2 + padding * 2;
    paintBoard(sprite.getContext('2d')!, active, checks);
    sprites.set(key, sprite);
  }
  c.drawImage(sprite, left - padding, top - width / 2 - padding);
}

function paintBoard(c: CanvasRenderingContext2D, active: boolean, checks: boolean[]) {
  const p = wallPlane(c, padding, padding + width / 2, -1);
  const edge = active ? '#fff399' : outline;
  p(-3, 2, width + 3, height + 2, '#291b465c');
  slab(p, 0, 0, width, height, 4, oak, edge);
  p(2, 2, 60, 34, '#794451');
  p(3, 3, 58, 32, active ? '#ffcd82' : '#dc935e');
  p(3, 3, 58, 1, '#aa5b45');
  // Pinned checklist, with the first three checks from the current stage.
  p(6, 6, 34, 28, '#a35a49');
  p(5, 5, 34, 28, '#fff8da');
  p(5, 5, 34, 7, '#215969');
  p(8, 8, 15, 2, '#a4ffdc');
  p(25, 8, 6, 2, '#5dd6bc');
  p(34, 6, 3, 3, '#ff796d');
  p(34, 6, 2, 1, '#ffdbad');
  for (let i = 0; i < 3; i++) {
    const y = 14 + i * 6;
    p(8, y, 5, 5, '#574b65');
    p(9, y + 1, 3, 3, '#fff8da');
    p(16, y + 1, [17, 12, 19][i], 2, checks[i] ? '#46b795' : '#86758a');
    if (checks[i]) {
      p(8, y + 1, 2, 2, '#138367');
      p(10, y + 3, 2, 2, '#138367');
      for (let j = 0; j < 4; j++) p(11 + j, y + 2 - j, 2, 2, '#138367');
    }
  }
  // Folded notes and the marker tray.
  for (const [x, y, paper, fold] of [[43, 6, '#ffdc6b', '#e89442'], [47, 20, '#ffa5b4', '#d86484']] as const) {
    p(x + 1, y + 1, 12, 11, '#9d4e46');
    p(x, y, 12, 11, paper);
    p(x + 9, y + 8, 3, 3, fold);
    p(x + 2, y + 4, 8, 1, '#664068');
    p(x + 2, y + 6, 5, 1, '#664068');
    p(x + 5, y - 1, 3, 3, '#29517b');
    p(x + 5, y - 1, 2, 1, '#94eff5');
  }
  slab(p, 20, 36, 27, 3, 3, oak, edge);
  p(24, 34, 10, 2, '#fff8dc');
  p(32, 34, 3, 2, '#ea4669');
  p(36, 34, 7, 2, '#1d8b8b');
}
