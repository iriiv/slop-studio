import { ROOMS, extension, stations, type OfficeId, type Room } from './map';
import { drawFurniture } from './isoFurniture';

type Ctx = CanvasRenderingContext2D;

export function plant(c: Ctx, x: number, y: number, big: boolean) {
  c.save();
  c.translate(x, y - 8);
  drawFurniture(c, big ? 'ficus' : 'jade', 0);
  c.restore();
}

// Rugs sit directly on the shared floor. Each edge uses the same 2:1 steps
// as the planks. All coordinates here are local to the desk.
function rugRadius(id: OfficeId) {
  return id === 'orchestrator' ? 41 : 39;
}

function runner(id: OfficeId, active: boolean) {
  const { accent, rug } = ROOMS[id];
  const boss = id === 'orchestrator';
  const radius = rugRadius(id);
  const extra = extension(id);
  const canvas = document.createElement('canvas');
  canvas.width = 182 + extra * 2;
  canvas.height = 104 + extra;
  const c = canvas.getContext('2d')!;
  c.translate(91 + extra, 52 + extra / 2);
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
      if (active) continue;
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

// Bake rugs under the static furniture and dividers. Only the illuminated
// edges need to be drawn on subsequent frames.
export function layRug(c: Ctx, room: Room) {
  const extra = extension(room.id);
  const y = room.id === 'orchestrator' ? 36 : 40;
  c.drawImage(runner(room.id, false), room.x - 91 - extra, room.y + y - 52 - extra / 2);
}

export class Interior {
  private readonly highlighted: HTMLCanvasElement;

  constructor(readonly id: OfficeId) {
    this.highlighted = runner(id, true);
  }

  counter(c: Ctx) {
    c.save();
    c.scale(-1, 1);
    drawFurniture(c, 'front-counter', 0);
    c.restore();
  }

  paint(c: Ctx, t: number, active: boolean) {
    const boss = this.id === 'orchestrator';
    if (active) {
      c.save();
      c.translate(0, boss ? 36 : 40);
      const extra = extension(this.id);
      c.drawImage(this.highlighted, -91 - extra, -52 - extra / 2);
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
      c.restore();
    }
    if (this.id === 'dev' || this.id === 'qa') {
      for (const x of stations[this.id]) {
        c.save();
        c.translate(x, x / 2);
        drawFurniture(c, this.id === 'dev' && x !== 0 ? 'workbench' : this.id === 'qa' && x > 0 ? 'testbench' : this.id, t);
        c.restore();
      }
    } else {
      c.save();
      if (boss) c.scale(-1, 1);
      drawFurniture(c, boss ? 'front-chair' : this.id, t);
      c.restore();
    }
  }
}
