import { ROOMS, extension, stations, type OfficeId } from './map';
import { drawFurniture } from './isoFurniture';

type Ctx = CanvasRenderingContext2D;

export function plant(c: Ctx, x: number, y: number, big: boolean) {
  c.save();
  c.translate(x, y - 8);
  drawFurniture(c, big ? 'ficus' : 'jade', 0);
  c.restore();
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
  canvas.height = 104 + extra;
  const c = canvas.getContext('2d')!;
  c.translate(90 + extra, 52 + extra / 2);
  // Rasterize the rim and the rug together so the tips close on the same pixel
  // grid even at fractional camera zoom. Each band is one contour of the rug.
  const rim = active ? ['#fff9ce', '#fff9ce', accent, '#372841']
    : boss ? ['#fffac9', '#ffda67', '#bb6f34', '#ffbe536e'] : [];
  const length = extra ? extra + 34 : radius;
  const depth = extra ? 32 : radius;
  const width = length + depth + rim.length * 2;
  for (let x = -width; x <= width; x++) {
    for (let y = -52 - extra / 2; y < 52 + extra / 2; y++) {
      const d = Math.min(length - Math.abs(y + Math.floor(x / 2)), depth - Math.abs(y - Math.floor(x / 2)));
      if (d < -rim.length) continue;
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
  private readonly rug?: HTMLCanvasElement;
  private readonly highlighted: HTMLCanvasElement;

  constructor(readonly id: OfficeId) {
    if (extension(id) || id === 'orchestrator') this.rug = runner(id, false);
    this.highlighted = runner(id, true);
  }

  counter(c: Ctx) { drawFurniture(c, 'front-counter', 0); }

  paint(c: Ctx, t: number, active: boolean) {
    const boss = this.id === 'orchestrator';
    c.save();
    c.translate(0, boss ? 36 : 44);
    const extra = extension(this.id);
    const carpet = active ? this.highlighted : this.rug;
    if (carpet) c.drawImage(carpet, -90 - extra, -52 - extra / 2);
    if (active) {
      const r = rugRadius(this.id);
      for (const side of [-1, 1]) {
        const x = side * (extra ? extra + 71 : r * 2 + 5);
        const y = side * (extra / 2 + 2);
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
        c.translate(x, x / 2);
        drawFurniture(c, this.id === 'dev' && x !== 0 ? 'workbench' : this.id === 'qa' && x > 0 ? 'testbench' : this.id, t);
        c.restore();
      }
    } else drawFurniture(c, boss ? 'front-chair' : this.id, t);
  }
}
