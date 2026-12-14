import { ROOMS, type OfficeId } from './map';
import { drawFurniture } from './isoFurniture';

type Ctx = CanvasRenderingContext2D;
const edge = '#221b35';

export function plant(c: Ctx, x: number, y: number, big: boolean) {
  const draw = (dx: number, dy: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x + dx, y + dy, w, h);
  };
  draw(-6, -2, 16, 3, '#341c444f');
  draw(-4, 1, 11, 1, '#341c443d');
  draw(-5, -7, 10, 7, edge);
  draw(-4, -6, 8, 5, '#c05638');
  draw(-4, -6, 5, 5, '#eb864f');
  draw(-6, -9, 12, 4, edge);
  draw(-5, -8, 10, 2, '#e58a5f');
  draw(-5, -8, 7, 2, '#ffe4a4');
  const leaves = big ? [[-5,-12],[3,-13],[0,-21],[-4,-18],[5,-18],[0,-12]] : [[2,-12],[-3,-12],[0,-15]];
  for (const [a,b] of leaves) {
    draw(a - 2, b - 3, 5, 6, '#1c4140');
    draw(a - 3, b - 2, 7, 4, '#1c4140');
    draw(a - 2, b - 2, 5, 4, '#3d9258');
    draw(a - 2, b - 2, 3, 2, '#8dc855');
    draw(a - 1, b - 2, 2, 1, '#dfed75');
  }
}

// Rugs sit directly on the shared floor. Each edge uses the same 2:1 steps
// as the planks. Wider panels belong to the manager and the audio workstation.
function runner(id: OfficeId) {
  const { accent, rug } = ROOMS[id];
  const boss = id === 'orchestrator';
  const radius = boss ? 38 : id === 'audio' || id === 'art' ? 30 : 26;
  const canvas = document.createElement('canvas');
  canvas.width = 180;
  canvas.height = 104;
  const c = canvas.getContext('2d')!;
  c.translate(90, 52);
  for (let x = -radius * 2; x <= radius * 2; x++) {
    const half = radius - Math.floor(Math.abs(x) / 2);
    for (let y = -half; y <= half; y++) {
      const d = half - Math.abs(y);
      const along = (Math.floor(x / 2) + y) & 7;
      c.fillStyle = !d ? '#4d3247' : d === 2 || (d === 4 && along < 4) ? accent : rug;
      c.fillRect(x, y, 1, 1);
      if (d > 6 && !(x % 8) && !((y + x / 2) % 8)) {
        c.fillStyle = boss ? '#ffd49099' : '#fff8d338';
        c.fillRect(x, y, 2, 1);
      }
    }
  }
  return canvas;
}

function ring(c: Ctx, color: string, radius: number, thickness: number) {
  c.fillStyle = color;
  for (let x = -2 * radius; x <= 2 * radius; x++) {
    const half = radius - Math.floor(Math.abs(x) / 2);
    c.fillRect(x, -half, 1, thickness);
    c.fillRect(x, half - thickness + 1, 1, thickness);
  }
}

export class Interior {
  private readonly rug: HTMLCanvasElement;

  constructor(readonly id: OfficeId) {
    this.rug = runner(id);
  }

  paint(c: Ctx, t: number, active: boolean) {
    const boss = this.id === 'orchestrator';
    c.save();
    c.translate(0, boss ? 36 : 44);
    if (boss) {
      c.globalAlpha = .9 + .1 * Math.cos(t * 3);
      ring(c, '#ffbe536e', 46, 9);
      ring(c, '#bb6f34', 42, 4);
      ring(c, '#ffda67', 41, 2);
      ring(c, '#fffac9', 40, 1);
      c.globalAlpha = 1;
    }
    c.drawImage(this.rug, -90, -52);
    if (active) {
      const r = boss ? 45 : 39;
      ring(c, '#372841', r + 2, 6);
      ring(c, ROOMS[this.id].accent, r + 1, 4);
      ring(c, '#fffdf0', r, 2);
    }
    c.restore();
    drawFurniture(c, this.id, t);
  }
}
