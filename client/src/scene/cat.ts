import { col, sprite } from '../pixel/pixel';
import type { Pt } from './map';

const ink = col('#342039'), ginger = col('#ffa541'), stripe = col('#cf5733');
const cream = col('#fff3d4'), pink = col('#ff9487');
const face = [
  'a.........a',
  'ad.......da',
  'apdaadaadpa',
  'aaadadadaaa',
  'aaaaadaaaaa',
  'aaaaawaaaaa',
  'aaawwwwwaaa',
  '.awwwpwwwa.',
  '..wwwwwww..',
];
const fur: Record<string, number> = { a: ginger, d: stripe, w: cream, p: pink };

function frame(step: number, nap: boolean, blink: boolean, swish: number) {
  return sprite(`cat:${step}:${nap}:${blink}:${swish}`, 28, 19, (b) => {
    const moving = step >= 0;
    const back = nap ? 10 : moving && step % 3 === 1 ? 6 : 7;

    // The white tip bends independently of the base of the tail.
    const tail = back + (nap ? 3 : 0);
    b.rect(19, tail + 2, 5, 2, stripe);
    b.rect(22, tail - 2, 2, 5, ginger);
    b.rect(22, tail - 2, 2, 1, stripe);
    b.rect(22 + swish, tail - 4, 2, 3, ginger);
    b.rect(22 + 2 * swish, tail - 5, 2, 2, cream);

    // Diagonal paws touch down together. Planted feet travel back as the body moves forward.
    if (!nap) {
      for (const [hip, offset] of [[7, 3], [16, 0], [9, 0], [18, 3]]) {
        const phase = moving ? (step + offset) % 6 : 1;
        const x = hip + [-2, 0, 2, 2, 0, -2][phase];
        const y = phase < 3 ? 16 : 14;
        b.rect(hip, 11, 2, 3, stripe);
        b.rect(x, 13, 2, y - 13, ginger);
        b.rect(x - 1, y - 1, 3, 2, cream);
      }
    }

    b.rect(7, back + 1, 14, 5, stripe);
    b.rect(8, back, 11, 5, ginger);
    b.rect(19, back + 1, 1, 3, ginger);
    b.rect(7, back + 5, 10, 2, cream);
    b.rect(17, back + 5, 3, 2, stripe);
    b.rect(13, back, 1, 3, stripe);
    b.rect(16, back, 2, 2, stripe);
    if (!nap) {
      b.rect(5, back + 4, 7, 1, col('#177d87'));
      b.rect(6, back + 5, 2, 2, col('#ffc23f'));
    }

    const top = nap ? 7 : back - 5;
    face.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== '.') b.set(x + 2, y + top, fur[row[x]]);
      }
    });
    b.rect(12, top + 4, 1, 3, stripe);
    b.rect(11, top + 7, 1, 1, stripe);
    for (const x of [4, 10]) {
      if (nap || blink) b.rect(x === 4 ? x : x - 1, top + 6, 2, 1, ink);
      else b.rect(x, top + 5, 1, 2, ink);
    }
    b.outline(ink);
    b.rect(0, top + 7, 3, 1, ink);
    b.rect(12, top + 7, 3, 1, ink);
  });
}

// Use distance along the entire path so turns don't reset the stride or speed.
export function drawCat(c: CanvasRenderingContext2D, t: number, route: readonly Pt[], cursor?: Pt) {
  if (!route.length) return;
  const length = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
  let total = 0;
  for (let i = 1; i < route.length; i++) total += length(route[i - 1], route[i]);
  const speed = 46, trip = total / speed, rest = 5, lookout = 2.5;
  const time = t % (rest + 2 * trip + lookout);
  const returning = time >= rest + trip + lookout;
  const moving = returning || (time >= rest && time < rest + trip);
  const elapsed = returning ? time - rest - trip - lookout : time - rest;
  const progress = Math.min(total, Math.max(0, elapsed * speed));
  const distance = returning ? total - progress : progress;
  let { x, y } = route[0];
  let right = false;
  let start = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], span = length(a, b);
    if (!span) continue;
    if (distance > start + span) { start += span; continue; }
    const fraction = (distance - start) / span;
    x = a.x + (b.x - a.x) * fraction;
    y = a.y + (b.y - a.y) * fraction;
    right = (b.x > a.x) !== returning;
    break;
  }
  const near = cursor && Math.hypot(cursor.x - x, cursor.y - y + 8) < 34;
  const nap = !near && time < rest - .55;
  const step = moving ? Math.floor(elapsed * speed / 3) % 6 : -1;
  const swish = Math.round(Math.sin(t * (near ? 7 : moving ? 5 : 2)));
  c.save();
  c.translate(Math.round(x), Math.round(y));
  if (right) c.scale(-1, 1);
  c.fillStyle = '#27163061';
  c.fillRect(-10, -1, 20, 3);
  c.drawImage(frame(step, nap, t % 3.2 < .15, swish), -13, -16);
  c.restore();
}
