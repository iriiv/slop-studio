import { ROOMS, extension, halfSide, office, project, stations, type OfficeId, type Room } from './map';
import { drawFurniture } from './isoFurniture';

type Ctx = CanvasRenderingContext2D;

export function plant(c: Ctx, x: number, y: number, big: boolean) {
  c.save();
  c.translate(x, y - 8);
  drawFurniture(c, big ? 'ficus' : 'jade', 0);
  c.restore();
}

// The desk and the stairs share one runner. Its hover outline is open on
// the entrance side, where the carpet continues past the counter.
const reception = office.rooms.find(room => room.id === 'orchestrator')!;
const runnerV = 174, halfWidth = 28, halfDepth = 36;
const carpetCenter = project(office.entrance.x + halfSide, runnerV);

function carpetInset(across: number, along: number) {
  return Math.min(halfWidth - Math.abs(across), halfDepth + along);
}

export function receptionCarpet(across: number, v: number, riser = false) {
  const d = carpetInset(across, v - runnerV);
  if (d < 0) return;
  if (!d) return '#683147';
  if (d <= 2) return ROOMS.orchestrator.accent;
  if (d === 4 && ((across + v) & 7) < 4) return '#fbb979';
  if (!riser && d > 6 && !(across % 8) && !(v % 8)) return '#ed9c73';
  return ROOMS.orchestrator.rug;
}

// Rugs sit directly on the shared floor. Each edge uses the same 2:1 steps
// as the planks. All coordinates here are local to the desk.
function runner(id: OfficeId, active: boolean) {
  const { accent, rug } = ROOMS[id];
  const boss = id === 'orchestrator';
  const extra = extension(id);
  const canvas = document.createElement('canvas');
  canvas.width = 182 + extra * 2;
  canvas.height = 104 + extra;
  const c = canvas.getContext('2d')!;
  c.translate(91 + extra, 52 + extra / 2);
  // Rasterize the rim and the rug together so the tips close on the same pixel
  // grid even at fractional camera zoom. Each band is one contour of the rug.
  const rim = active ? ['#fff9ce', '#fff9ce', accent, '#372841'] : [];
  const length = extra ? extra + 34 : boss ? halfWidth : 39;
  const depth = extra ? 32 : boss ? halfDepth : 39;
  const width = length + depth + rim.length * 2;
  for (let x = -width; x <= width; x++) {
    for (let y = -52 - extra / 2; y < 52 + extra / 2; y++) {
      const u = y + Math.floor(x / 2), v = y - Math.floor(x / 2);
      if (boss && v > depth) continue;
      const d = boss ? carpetInset(u, v) - rim.length : Math.min(length - Math.abs(u), depth - Math.abs(v));
      if (d < -rim.length) continue;
      if (d < 0) {
        c.fillStyle = rim[-d - 1];
        c.fillRect(x, y, 1, 1);
        continue;
      }
      if (active) continue;
      const along = u & 7;
      c.fillStyle = !d ? '#4d3247' : d === 2 || (d === 4 && along < 4) ? accent : rug;
      c.fillRect(x, y, 1, 1);
      if (d > 6 && !(x % 8) && !((y + x / 2) % 8)) {
        c.fillStyle = '#fff8d338';
        c.fillRect(x, y, 2, 1);
      }
    }
  }
  return canvas;
}

// Bake rugs under the static furniture and dividers. Only the illuminated
// edges need to be drawn on subsequent frames.
export function layRug(c: Ctx, room: Room) {
  if (room.id === 'orchestrator') return; // The entrance carpet is part of the floor.
  const extra = extension(room.id);
  c.drawImage(runner(room.id, false), room.x - 91 - extra, room.y + 40 - 52 - extra / 2);
}

export class Interior {
  private readonly highlighted: HTMLCanvasElement;
  private readonly rugOffset;

  constructor(readonly id: OfficeId) {
    this.highlighted = runner(id, true);
    this.rugOffset = id === 'orchestrator'
      ? { x: carpetCenter.x - reception.x, y: carpetCenter.y - reception.y }
      : { x: 0, y: 40 };
  }

  // Bake occlusion into the cached rim once, preserving partial visibility
  // through the panes without redrawing the glass on every animation frame.
  maskHighlight(foreground: HTMLCanvasElement, room: Room) {
    const c = this.highlighted.getContext('2d')!;
    const x = room.x + this.rugOffset.x + (foreground.width - this.highlighted.width) / 2;
    const y = room.y + this.rugOffset.y + (foreground.height - this.highlighted.height) / 2;
    c.save();
    c.resetTransform();
    c.globalCompositeOperation = 'destination-out';
    c.drawImage(foreground, -x, -y);
    c.restore();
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
      c.translate(this.rugOffset.x, this.rugOffset.y);
      const extra = extension(this.id);
      c.drawImage(this.highlighted, -this.highlighted.width / 2, -this.highlighted.height / 2);
      for (const side of [-1, 1]) {
        const x = side * (extra ? extra + 71 : boss ? halfWidth + halfDepth - 2 : 83);
        const y = side * (boss ? (halfWidth - halfDepth) / 2 : extra / 2 + 2);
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
