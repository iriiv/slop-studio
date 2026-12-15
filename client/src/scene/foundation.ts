import { col, mix, PixelBuffer } from '../pixel/pixel';
import { layRug, plant, receptionCarpet, type Interior } from './art';
import { drawFurniture } from './isoFurniture';
import { drawExterior, wallDisplay } from './isoWalls';
import { slab, wallPlane, type Plane } from './wallPlane';
import { halfSide, office, project, section, type OfficeId } from './map';
import { planPanel } from './planBoard';

type Ctx = CanvasRenderingContext2D;

const oak = ['#eab77e', '#f4c38b', '#efbe83', '#e6ae78'];
const walnut = ['#c48767', '#ce926b', '#d39970', '#bf7c61'];

function flooring(u: number, v: number) {
  const carpet = receptionCarpet(u - (office.entrance.x + halfSide), v);
  if (carpet) return carpet;
  if (u < -134 && v < -10) {
    // Mint and ivory ceramic tiles in the coffee bar.
    if (!(u % 16) || !(v % 16)) return '#699491';
    return (Math.floor(u / 16) + Math.floor(v / 16)) & 1 ? '#9bd4c8' : '#e1e9c2';
  }
  if (u > 134 && v > -136 && v < 0) {
    if (!(u % 24) || !(v % 24)) return '#617198';
    return (Math.floor(u / 24) + Math.floor(v / 24)) & 1 ? '#7988b0' : '#8897ba';
  }
  // Brass inlay along the through aisle and the gallery.
  if (Math.abs(u) < 134 && (Math.abs(v) === 16 || v === -130 || v === 130)) return '#9c574c';
  if (Math.abs(u) < 134 && (Math.abs(v) === 15 || v === -131 || v === 131)) return '#ffdf8a';
  if (Math.abs(v) <= 6 && Math.abs(u) < 134 && Math.abs((u + 375) % 30 - 15) + Math.abs(v) === 4) return '#ba805b';
  const dark = u > 134 || (v > 136 && u > -134) || (v < -136 && u > -134);
  const row = Math.floor((v + 504) / 9);
  const plank = u + 1024 + row * 23;
  if (v % 9 === 0 || plank % 62 === 0) return dark ? '#a0695f' : '#d19669';
  if ((v + 504) % 9 === 1 && plank % 62 < 43) return dark ? '#e5ae80' : '#ffdaa7';
  return (dark ? walnut : oak)[(row * 5 + Math.floor(plank / 62) * 3) % 4];
}

// Light from each bank of windows falls across the floor in strips, with
// narrow gaps for the mullions. Use a small palette of tints for pixel edges.
function daylight(u: number, v: number) {
  const base = flooring(u, v);
  const distance = Math.min(u, v) + halfSide;
  if (distance < 10 || distance >= 100) return base;
  const along = Math.max(u, v) + halfSide + Math.floor(distance / 3);
  const bank = along >= 454 && along < 550 ? 454 : along >= 262 && along < 358 ? 262 : along >= 6 && along < 166 ? 6 : 0;
  if (!bank || (along - bank) % (bank === 6 ? 27 : 24) < 3) return base;
  const strength = distance < 56 ? .32 : distance < 80 ? .2 : .1;
  return mix(base, '#fffac6', strength);
}

function light(c: Ctx, x: number, y: number, radius: number, intensity: number) {
  const glow = c.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, 'rgba(255, 190, 62, ' + intensity + ')');
  glow.addColorStop(1, '#ff962000');
  c.save();
  c.globalCompositeOperation = 'screen';
  c.fillStyle = glow;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  c.restore();
}

function entranceStairs(c: Ctx) {
  const halfWidth = 44, depth = 6, rise = 4, count = 5;
  const { x, y } = office.entrance;
  for (let step = 0; step < count; step++) {
    const distance = step * depth;
    for (let i = -halfWidth - depth; i < halfWidth; i++) {
      // Scan a column of the tread until it reaches the nose or the exposed side.
      const offset = Math.floor(i / 2);
      const u = 2 * offset;
      const end = Math.min(depth, halfWidth - u);
      const strip = (d: number, h: number, color: string) => {
        c.fillStyle = color;
        c.fillRect(x - distance + i, y + offset + step * rise + distance / 2 + d, 1, h);
      };
      for (let d = Math.max(0, -halfWidth - u); d < end; d++) {
        const carpet = receptionCarpet(u + d, halfSide + distance + d);
        const edge = Math.abs(u + d);
        const wood = edge >= halfWidth - 1 ? '#572e45' : edge >= halfWidth - 3 ? '#ffdc9b' : '#e9ae6f';
        const color = carpet ?? wood;
        strip(d, 1, d === depth - 1 ? mix(color, '#fff1aa', .36) : color);
      }
      if (u + depth >= halfWidth) {
        // All five walnut cheeks finish on the same baseline as the floor.
        const height = (count - step) * rise;
        strip(end, height + 5, '#120f275c');
        strip(end, height, '#292238');
        strip(end, height - 2, '#79404a');
        strip(end, 2, '#542d43');
        strip(end, 1, '#a35b50');
        if (height >= 8 && i === halfWidth - 3) strip(end + 3, 1, '#eab77e');
      } else {
        const carpet = receptionCarpet(u + depth, halfSide + distance + depth, true);
        const color = carpet ?? '#c78052';
        if (step === count - 1) strip(end + rise, 5, '#120f275c');
        strip(end, rise, mix(color, '#3f1935', .72));
        strip(end + 1, rise - 2, mix(color, '#3f1935', .29));
      }
    }
  }
}

function shell(c: Ctx) {
  const ground = new PixelBuffer(office.width, office.height);
  const edge = halfSide * 2;
  const centre = project(0, 0).y;
  for (let x = -edge; x < edge; x++) {
    const { top, bottom } = section(x);
    const offset = Math.floor(x / 2);
    for (let y = top; y < bottom; y++) {
      const row = y - centre;
      ground.set(x + office.width / 2, y + office.height / 2, col(daylight(row + offset, row - offset)));
    }
  }
  c.drawImage(ground.toCanvas(), -office.width / 2, -office.height / 2);

  for (let x = -edge; x < edge; x++) {
    const { top, bottom } = section(x);
    const strip = (y: number, height: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(x, y, 1, height);
    };
    strip(bottom, 25, '#120f275c');
    strip(bottom, 19, '#211a34');
    strip(bottom, 16, x < 0 ? '#86555a' : '#563a52');
    strip(bottom, 9, x < 0 ? '#b6765c' : '#885055');
    strip(bottom, 2, '#ffdc9b');
    strip(bottom + 12, 1, '#392b42');
    if (x % 16 === 0) strip(bottom + 3, 5, '#4d3244');
    if (Math.abs(x) % 48 < 6) strip(bottom + 4, 2, '#ffd887');

    if (bottom - top > 16) {
      strip(top + 1, 4, '#50314e3d');
      strip(top + 5, 10, '#63384915');
    }
  }
  drawExterior(c);
  for (const x of [-443, -369, -254, -174, 174, 254, 366, 446]) {
    light(c, x, section(x).top - (x < -300 ? 38 : 43), 31, .56);
  }
  light(c, -407, section(-407).top - 39, 38, .23);

  entranceStairs(c);
}

const aluminum = ['#89bccf', '#566481', '#3c3b60', '#d2faff'] as const;

function glassPost(p: Plane, x: number, height: number, width: 3 | 5) {
  slab(p, x, 1 - height, width, height, width - 1, aluminum);
  p(x + 1, 2 - height, 1, height - 3, '#98c5d6');
  if (width === 5) {
    p(x + 1, 2 - height, 3, 2, '#ffe193');
    p(x + 1, -4, 3, 2, '#efac63');
  }
}

// Recessed glass in dark frames, with continuous reflections across the panes.
// Short runs leave doorways open on the same grid as the floor.
function partition(c: Ctx, u: number, v: number, length: number, axis: 1 | -1, height = 32, joined = false) {
  const panes = Math.ceil(length / 36);
  const { x, y } = project(u, axis === 1 ? v : v + length);
  const p = wallPlane(c, x, y, axis);
  p(0, 0, length, 5, '#35244742');
  p(0, -height, length, height, '#55bedb8c');
  p(0, 2 - height, length, 4, '#45779545');
  p(0, -12, length, 7, '#c6ffff4d');
  p(0, -14, length, 1, '#f4ffffdb');
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < height - 7; j++) {
      const glint = ((axis === 1 ? i : length - i) + j + 7) % 44;
      if (glint < 5 || glint === 8) p(i, j - height + 2, 1, 1, '#edffff79');
    }
  }
  slab(p, 0, -4, length + 1, 5, 3, aluminum);
  slab(p, 0, 1 - height, length + 1, 3, 3, aluminum);
  for (let i = 0; i <= panes; i++) {
    if (joined && i === (axis === 1 ? 0 : panes)) continue;
    const w = i === 0 || i === panes ? 5 : 3;
    const x = Math.round(i * (length + 1 - w) / panes);
    glassPost(p, x, height, w);
  }
}

function planPartition(c: Ctx) {
  const { u, v, width, railHeight } = planPanel;
  const { x, y } = project(u, v);
  const p = wallPlane(c, x, y, -1);
  // Bridge the glass runs with the same rails. The end post of the right
  // pane extends four columns towards the panel, leaving the face unobstructed.
  slab(p, 0, 1 - railHeight, width + 4, 3, 3, aluminum);
  slab(p, 0, -4, width + 4, 5, 3, aluminum);
  partition(c, u, v + 1, 122 - (v + 1), -1, railHeight);
  partition(c, u, 24, v - width - 4 - 24, -1, railHeight);
}

function frontRoomCorner(c: Ctx, u: number, v: number) {
  partition(c, u, v, 142, -1, 26, true);
  partition(c, u, v, 86, 1, 32, true);
  // The two rails meet behind a single square post, one pixel proud of the glass.
  const { x, y } = project(u, v);
  glassPost(wallPlane(c, x, y + 1, 1), -4, 32, 5);
}

function floorLayer() {
  const canvas = document.createElement('canvas');
  canvas.width = office.width;
  canvas.height = office.height;
  const c = canvas.getContext('2d')!;
  c.translate(canvas.width / 2, canvas.height / 2);
  return c;
}

export function foundation(interiors?: ReadonlyMap<OfficeId, Interior>) {
  const floor = floorLayer();
  shell(floor);
  for (const room of office.rooms) layRug(floor, room);

  // Keep the glass and furniture separate just long enough to mask the hover
  // outlines. Non-interactive previews can paint straight onto the floor.
  const c = interiors ? floorLayer() : floor;
  const display = (kind: Parameters<typeof wallDisplay>[3], u: number, v: number) => {
    const { x, y } = project(u, v);
    wallDisplay(c, x, y - 28, kind);
  };
  const lamps: { x: number; y: number }[] = [];
  const place = (id: Parameters<typeof drawFurniture>[1], u: number, v: number, flip = false) => {
    const { x, y } = project(u, v);
    if (id === 'floor-lamp') lamps.push({ x, y: y - 28 });
    c.save();
    c.translate(x, y);
    if (flip) c.scale(-1, 1);
    drawFurniture(c, id, 0);
    c.restore();
  };
  const pot = (u: number, v: number, tall = true) => {
    const { x, y } = project(u, v);
    plant(c, x, y, tall);
  };
  // Paint from the far side of each wall to the near side so furniture can
  // be seen through the glass. The doorway at v = 0 lines up with both rows.
  place('floor-lamp', -262, -274);
  drawAt(c, 'lounge', office.lounge, 0);
  place('bench', -178, -268);
  place('games-table', -220, -146);
  place('snacks', -271, -120, true);
  place('palm', -259, -154);
  place('floor-lamp', -182, -244);
  pot(-153, -205);
  place('fern', -256, -165, true);
  partition(c, -278, -10, 78, 1, 38);

  // The desk sits between a pair of tall palms on the window side.
  pot(-264, 21, false);
  place('book-trolley', -246, 17);
  place('bench', -270, 74, true);
  place('palm', -247, 112);
  place('reception', -219, 52);
  place('garden', -195, 120);
  place('bench', -269, 218, true);
  pot(-264, 264);
  place('palm', -255, 209);
  place('floor-lamp', -170, 223);
  place('fern', -178, 262);
  place('palm', -155, 44);
  partition(c, -134, -274, 114, -1, 38);
  partition(c, -134, -118, 94, -1, 23);
  planPartition(c);
  partition(c, -134, 162, 116, -1, 46);

  // Gallery storage, a review table and the long shared benches.
  place('archive', -115, -264);
  place('meeting', 40, -256);
  place('book-trolley', -114, -176);
  place('bench-inward', 70, -178);
  place('floor-lamp', -80, -203);
  pot(-38, -262, false);
  pot(111, -262);
  pot(113, -182, false);
  partition(c, -106, -136, 88, 1);
  partition(c, 18, -136, 88, 1);
  display('gauges', 37, -136);
  place('printer', -120, 39, true);
  place('cooler', 88, 43);
  place('fern', 62, 108);
  pot(-103, -47, false);
  pot(111, -40, false);
  pot(-98, 98);

  // Art supplies and the games corner on the right.
  partition(c, 134, -274, 102, -1);
  partition(c, 134, -118, 88, -1);
  partition(c, 134, 26, 78, -1, 26);
  place('paint-cart', 226, -260);
  place('fern', 209, -157);
  place('bench', 154, -198, true);
  pot(152, -255);
  place('palm', 263, -210);
  partition(c, 174, -136, 104, 1);
  display('neon', 193, -136);
  place('games-table', 224, -56);
  pot(250, -109, false);
  pot(159, -40, false);
  partition(c, 182, 0, 96, 1, 24);
  display('quill', 195, 0);
  place('book-trolley', 231, 18);
  place('bench-inward', 264, 62, true);
  place('fern', 151, 110);
  pot(148, 55, false);
  pot(254, 117, false);

  // Three square rooms along the front, each with a separate entrance.
  partition(c, -134, 136, 86, 1);
  display('chart', -121, 136);
  place('parcel', -63, 151);
  place('fern', -105, 259);
  place('palm', -117, 253);
  place('floor-lamp', -24, 174);
  frontRoomCorner(c, 4, 136);
  display('interview', 14, 136);
  place('paint-cart', 85, 151);
  place('book-trolley', 24, 243);
  place('palm', 19, 252);
  place('floor-lamp', 121, 218);
  frontRoomCorner(c, 140, 136);
  display('equalizer', 153, 136);
  place('bench-inward', 264, 172, true);
  place('fern', 224, 257);
  place('palm', 157, 253);
  place('floor-lamp', 256, 228);
  if (interiors) {
    for (const room of office.rooms) interiors.get(room.id)?.maskHighlight(c.canvas, room);
    floor.drawImage(c.canvas, -office.width / 2, -office.height / 2);
  }
  for (const { x, y } of lamps) {
    light(floor, x, y, 24, .6);
    light(floor, x, y + 24, 39, .24);
  }
  return floor.canvas;
}

function drawAt(c: Ctx, id: Parameters<typeof drawFurniture>[1], at: { x: number; y: number }, t: number) {
  c.save();
  c.translate(at.x, at.y);
  drawFurniture(c, id, t);
  c.restore();
}

function drawGallery(c: CanvasRenderingContext2D, t: number, active: boolean, pending: boolean) {
  c.save();
  c.translate(office.gallery.x, office.gallery.y);
  if (active || pending) {
    for (let x = -63; x <= 63; x++) {
      const half = 32 - (Math.abs(x) >> 1);
      c.fillStyle = active ? '#68448b' : '#ad4857';
      c.fillRect(x, 31 - half, 1, 2 * half + 1);
      c.fillStyle = active ? '#fff9ce' : '#ffce66';
      c.fillRect(x, 32 - half, 1, 2 * half - 1);
    }
  }
  drawFurniture(c, 'gallery', 0);
  if (pending || active) {
    for (const [x, y] of [[-51, 2], [47, -8], [-17, -11], [18, 7]]) {
      const r = 2 + Math.round(Math.sin(4 * t + x));
      c.fillStyle = '#ffd357';
      c.fillRect(x - r, y, 2 * r + 1, 1);
      c.fillRect(x, y - r, 1, 2 * r + 1);
      c.fillStyle = '#fffee8';
      c.fillRect(x - 1, y - 1, 3, 3);
    }
  }
  c.restore();
}

export function drawRadio(c: CanvasRenderingContext2D, t: number, active: boolean, playing: boolean) {
  c.save();
  c.translate(office.turntable.x, office.turntable.y);
  drawFurniture(c, active ? 'turntable-active' : 'turntable', t);
  if (playing) {
    for (let i = 0; i < 3; i++) {
      const progress = (t * .48 + i / 3) % 1;
      const x = Math.round([0, 17, 31][i] + 4 * Math.sin(progress * 6 + i));
      // Leave space for the tail and shadow of each note above the speakers.
      const y = Math.round(-36 + i * 8 - progress * 24);
      c.globalAlpha = Math.min(1, progress * 8, (1 - progress) * 5);
      for (const offset of [1, 0]) {
        c.fillStyle = offset ? '#241a3d' : ['#ffdf79', '#ffb1dc', '#8fffe6'][i];
        c.fillRect(x, y + offset, 2, 7);
        c.fillRect(x, y + offset, 5, 2);
        c.fillRect(x - 3, y + 5 + offset, 4, 3);
      }
    }
  }
  c.restore();
}

export function drawAmenities(c: CanvasRenderingContext2D, t: number, coffeeActive: boolean, galleryActive: boolean, pendingReviews: boolean) {
  drawGallery(c, t, galleryActive, pendingReviews);
  c.save();
  c.translate(office.cafe.x, office.cafe.y);
  c.save();
  c.scale(-1, 1);
  drawFurniture(c, coffeeActive ? 'cafe-active' : 'cafe', 0);
  c.restore();
  // Wisps rise from the fresh coffee and the machine's warming rack.
  c.fillStyle = coffeeActive ? '#fff2a3' : '#fffdf3';
  for (const [x, y] of [[-16, -1], [6, -23]]) {
    for (let i = 0; i < 6; i++) {
      const rise = (Math.floor(t * 8) + i * 2 + x + 24) % 12;
      c.globalAlpha = (1 - rise / 12) * .9;
      c.fillRect(x + Math.round(1.5 * Math.sin(rise * .57 + t * 2)), y - rise, 2, 2);
    }
  }
  c.restore();
  drawAt(c, 'aquarium', office.aquarium, t);
  drawAt(c, 'arcade', office.arcade, t);
}
