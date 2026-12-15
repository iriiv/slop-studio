import { ROOMS, extension, stations, type OfficeId } from './map';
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
function rugRadius(id: OfficeId) {
  return id === 'orchestrator' ? 38 : id === 'audio' || id === 'art' ? 30 : 26;
}

function runner(id: OfficeId, active: boolean) {
  const { accent, rug } = ROOMS[id];
  const boss = id === 'orchestrator';
  const radius = rugRadius(id);
  const extra = extension(id);
  const canvas = document.createElement('canvas');
  canvas.width = 180 + extra * 2;
  canvas.height = 104;
  const c = canvas.getContext('2d')!;
  c.translate(90 + extra, 52);
  // Rasterize the rim and the rug together so the tips close on the same pixel
  // grid even at fractional camera zoom. Each band is one contour of the rug.
  const rim = active ? ['#fff9ce', '#fff9ce', accent, '#372841']
    : boss ? ['#fffac9', '#ffda67', '#bb6f34', '#ffbe536e'] : [];
  const outer = radius + rim.length;
  const width = extra ? extra + 47 + rim.length : outer * 2;
  for (let x = -width; x <= width; x++) {
    const half = extra ? 33 - Math.max(0, Math.floor((Math.abs(x) - extra - 30) / 2)) : radius - Math.floor(Math.abs(x) / 2);
    for (let y = -half - rim.length; y <= half + rim.length; y++) {
      const d = Math.min(half - Math.abs(y), width - rim.length - Math.abs(x));
      if (d < 0) {
        c.fillStyle = rim[-d - 1];
        c.fillRect(x, y, 1, 1);
        continue;
      }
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

export class Interior {
  private readonly rug: HTMLCanvasElement;
  private readonly highlighted: HTMLCanvasElement;

  constructor(readonly id: OfficeId) {
    this.rug = runner(id, false);
    this.highlighted = runner(id, true);
  }

  counter(c: Ctx) { drawFurniture(c, 'front-counter', 0); }

  paint(c: Ctx, t: number, active: boolean) {
    const boss = this.id === 'orchestrator';
    c.save();
    c.translate(0, boss ? 36 : 44);
    const extra = extension(this.id);
    c.drawImage(active ? this.highlighted : this.rug, -90 - extra, -52);
    if (active) {
      const r = rugRadius(this.id);
      for (const side of [-1, 1]) {
        const x = side * (extra ? extra + 51 : r * 2 + 5);
        const y = side * 8;
        const size = 2 + Math.round(Math.sin(t * 4 + side));
        c.fillStyle = '#ffd357';
        c.fillRect(x - size, y, size * 2 + 1, 1);
        c.fillRect(x, y - size, 1, size * 2 + 1);
        c.fillStyle = '#fffee8';
        c.fillRect(x, y, 1, 1);
      }
    }
    c.restore();
    if (this.id === 'dev' || this.id === 'qa') {
      for (const x of stations[this.id]) {
        c.save();
        c.translate(x, 0);
        drawFurniture(c, this.id === 'dev' && x !== 0 ? 'workbench' : this.id === 'qa' && x > 0 ? 'testbench' : this.id, t);
        c.restore();
      }
    } else drawFurniture(c, boss ? 'front-chair' : this.id, t);
  }
}
