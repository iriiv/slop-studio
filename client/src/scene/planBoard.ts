import { project } from './map';
import { outline, wallPlane } from './wallPlane';

// A solid cork insert in the partition. Glass and posts end at the edges of
// the insert. Its visible face sits between the upper and lower rails.
export const planPanel = { u: -134, v: 102, width: 44, height: 38, railHeight: 46 };
const { width, height } = planPanel;
const { x: left, y: floor } = project(planPanel.u, planPanel.v);
const top = floor - planPanel.railHeight + 4;
export const planSign = { x: left + width / 2, y: top - width / 2 - 13 };

export function insidePlanBoard(x: number, y: number) {
  const u = x - left;
  const v = y - top + Math.floor(u / 2);
  return u >= 0 && u < width && v >= 0 && v < height;
}

// Project the columns at native resolution so fractional zoom can't open seams.
const sprites = new Map<string, HTMLCanvasElement>();
export function drawPlanBoard(c: CanvasRenderingContext2D, active: boolean, checks: boolean[]) {
  const key = (active ? 'hover' : 'idle') + checks.slice(0, 3).join();
  let sprite = sprites.get(key);
  if (!sprite) {
    sprite = document.createElement('canvas');
    sprite.width = width;
    sprite.height = height + width / 2;
    paintBoard(sprite.getContext('2d')!, active, checks);
    sprites.set(key, sprite);
  }
  c.drawImage(sprite, left, top - width / 2);
}

function paintBoard(c: CanvasRenderingContext2D, active: boolean, checks: boolean[]) {
  const p = wallPlane(c, 0, width / 2, -1);
  p(0, 0, width, height, active ? '#fff399' : outline);
  p(1, 1, width - 2, height - 2, '#794451');
  p(1, 1, width - 2, 1, '#ffdc9b');
  p(2, 2, width - 4, height - 5, active ? '#ffcd82' : '#dc935e');
  p(2, 2, width - 4, 1, '#aa5b45');
  p(2, height - 3, width - 4, 1, '#f2b575');

  // Pinned checklist, with the first three checks from the current stage.
  p(5, 6, 23, 26, '#a35a49');
  p(4, 5, 23, 26, '#fff8da');
  p(4, 5, 23, 6, '#215969');
  p(6, 7, 9, 2, '#a4ffdc');
  p(16, 7, 5, 2, '#5dd6bc');
  p(23, 6, 3, 3, '#ff796d');
  p(23, 6, 2, 1, '#ffdbad');
  for (let i = 0; i < 3; i++) {
    const y = 12 + i * 6;
    p(6, y, 5, 5, '#574b65');
    p(7, y + 1, 3, 3, '#fff8da');
    p(14, y + 1, [10, 7, 11][i], 2, checks[i] ? '#46b795' : '#86758a');
    if (checks[i]) {
      p(6, y + 1, 2, 2, '#138367');
      p(8, y + 3, 2, 2, '#138367');
      for (let j = 0; j < 4; j++) p(9 + j, y + 2 - j, 2, 2, '#138367');
    }
  }
  for (const [x, y, paper, fold] of [[29, 6, '#ffdc6b', '#e89442'], [31, 19, '#ffa5b4', '#d86484']] as const) {
    p(x + 1, y + 1, 9, 10, '#9d4e46');
    p(x, y, 9, 10, paper);
    p(x + 6, y + 7, 3, 3, fold);
    p(x + 2, y + 4, 6, 1, '#664068');
    p(x + 2, y + 6, 4, 1, '#664068');
    p(x + 4, y - 1, 3, 3, '#29517b');
    p(x + 4, y - 1, 2, 1, '#94eff5');
  }
  p(11, 34, 24, 2, '#763e47');
  p(11, 34, 24, 1, '#ffecb3');
  p(14, 32, 10, 2, '#fff8dc');
  p(22, 32, 3, 2, '#ea4669');
  p(26, 32, 7, 2, '#1d8b8b');
}
