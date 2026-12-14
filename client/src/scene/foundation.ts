import { plant } from './art';
import { drawFurniture } from './isoFurniture';
import { drawExterior } from './isoWalls';
import { office } from './map';

const back = -190;
const span = 420;
const maple = ['#d99f71', '#e7b17c', '#e8ad78', '#e1a170'];
const oak = ['#e8bf8e', '#edc491', '#eabc8c', '#e4b584'];
const birch = ['#ffd69e', '#f3c78f', '#f9d19b', '#f6c890'];

// The woven paths use floor coordinates. Their ends slip under the individual
// team rugs, so no seams appear when the camera moves or zooms.
function wovenRunner(u: number, v: number) {
  const stripe = (across: number, along: number) => {
    if (along >= 72 && along <= 372) {
      if (Math.abs(across - 192) <= 7) return across - 192;
      if (along >= 192 && along <= 304 && Math.abs(across - 72) <= 7) return across - 72;
    }
  };
  const vertical = stripe(u, v);
  const horizontal = stripe(v, u);
  const seam = vertical ?? horizontal ?? (v >= 192 && v <= 302 ? u - 372 : 100);
  const edge = Math.abs(seam);
  if (edge > 7) return;
  const along = vertical === undefined && horizontal !== undefined ? u : v;
  if (edge === 7) return '#664b57';
  if (edge === 6) return '#ad6f62';
  if (edge === 5) return '#fbd99d';
  if (edge === 4) return along % 4 < 2 ? '#cd936e' : '#8a5360';
  const diamond = Math.abs((along % 20) - 10) + edge;
  if (diamond === 2) return '#dca478';
  if (diamond === 0) return '#fff2bb';
  return (u + v) % 4 === 0 ? '#965962' : '#9d5f65';
}

// Both in-plane coordinates run from 0 to span. Material changes follow wing
// boundaries and continue uninterrupted beneath desks, furniture and walkways.
function flooring(u: number, v: number) {
  const edge = span - Math.max(u, v);
  if (edge < 3) return ['#85514c', '#ffdfa0', '#bb7556'][edge];
  if (v <= 112 && u > 105) {
    if (v >= 110 || u <= 108) return v === 111 || u === 107 ? '#f8dfa3' : '#516674';
    if (u % 12 === 0 || v % 12 === 0) return '#548a95';
    return ((u / 12 | 0) + (v / 12 | 0)) % 2 ? '#72a7ad' : '#7bb2b3';
  }
  const creative = u < 115 && v > 94;
  const publishing = u > 312 && v > 122;
  const wood = creative ? maple : publishing ? birch : oak;
  const row = Math.floor(v / 8);
  const end = (u + 17 * row) % 44;
  if (v % 8 === 0 || end === 0) return creative ? '#c48b63' : '#d0a176';
  if (v % 8 === 1 && end < 23) return creative ? '#f5c38b' : '#f9d8a5';
  return wood[(row * 5 + Math.floor((u + row * 17) / 44) * 3) % wood.length];
}

function shell(c: CanvasRenderingContext2D) {
  for (let x = -span; x <= span; x++) {
    const slope = Math.abs(x) >> 1;
    const offset = Math.trunc(x / 2);
    const top = back + slope;
    const bottom = back + span - slope;
    const strip = (y: number, height: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(x, y, 1, height);
    };
    strip(bottom, 22, '#120f275c');
    strip(bottom, 15, '#231b33');
    strip(bottom, 12, x < 0 ? '#86555a' : '#563a52');
    strip(bottom, 7, x < 0 ? '#b6765c' : '#885055');
    strip(bottom, 2, '#ffdc9b');
    strip(bottom + 9, 1, '#392b42');
    if (x % 16 === 0) strip(bottom + 3, 5, '#4d3244');
    if (Math.abs(x) % 48 < 5) strip(bottom + 4, 2, '#ffd887');

    for (let y = top; y < bottom; y++) {
      const u = y - back + offset;
      const v = y - back - offset;
      strip(y, 1, wovenRunner(u, v) ?? flooring(u, v));
    }
    // Continuous wainscot, skirting, plaster and rafters on the two exterior walls.
    const left = x < 0;
    strip(top - 57, 58, '#251d36');
    strip(top - 55, 52, left ? '#b47054' : '#93565a');
    strip(top - 54, 3, left ? '#f4b875' : '#d89664');
    strip(top - 51, 1, '#ffe3aa');
    strip(top - 48, 34, left ? '#ffdfb5' : '#a1caca');
    strip(top - 48, 2, '#55344529');
    strip(top - 15, 1, '#563749');
    strip(top - 14, 2, left ? '#ffc982' : '#e8a666');
    strip(top - 12, 8, left ? '#b26d52' : '#85505a');
    if (!(x % 5)) strip(top - 12, 8, '#6133485f');
    strip(top - 4, 1, '#ffda8d');
    strip(top - 3, 2, '#79404a');
    if (Math.abs(x) >= span - 5 || Math.abs(x) <= 3) {
      strip(top - 50, 50, '#4a2c3e');
      if (Math.abs(x) !== span && Math.abs(x) !== 3) strip(top - 49, 48, left ? '#bf704e' : '#8f4953');
    }
    if (bottom - top > 15) {
      strip(top + 1, 4, '#50314e32');
      strip(top + 5, 7, '#63384910');
    }
  }
  c.save();
  c.translate(0, back);
  drawExterior(c);
  c.restore();

  // The stairs cut into the front edge of the publishing wing.
  for (let step = 0; step < 4; step++) {
    for (let x = 0; x < 60; x++) {
      const sx = x + 17 + 4 * step;
      const sy = back + span - 9 - (x >> 1) + step * 5;
      c.fillStyle = '#291936';
      c.fillRect(sx, sy - 1, 1, 10);
      c.fillStyle = '#945c50';
      c.fillRect(sx, sy, 1, 8);
      c.fillStyle = x < 4 || x > 55 ? '#ffdc88' : '#f1b776';
      c.fillRect(sx, sy, 1, 4);
      c.fillStyle = '#ffe4a6';
      c.fillRect(sx, sy + 3, 1, 1);
    }
  }
}

// Low glass screens sit across selected desk backs, with aisles on both ends.
function divider(c: CanvasRenderingContext2D, x: number, y: number, width: number, slope: 1 | -1) {
  for (let i = 0; i <= width; i++) {
    const sy = y + slope * (i >> 1);
    const strip = (dy: number, h: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(x + i, sy + dy, 1, h);
    };
    strip(0, 3, '#35244736');
    strip(-16, 16, '#72d1da9e');
    strip(-16, 2, '#def6f2');
    strip(-1, 2, '#39516a');
    strip(-4, 3, '#68abb5');
    for (let j = 0; j < 10; j++) {
      if ((i + j) % 24 < 3) strip(j - 14, 1, '#fffde89e');
    }
    if (i % 24 === 0 || i === width) {
      strip(-17, 19, '#393451');
      strip(-16, 17, '#536988');
      strip(-17, 2, '#e5ecec');
    }
  }
}

export function foundation() {
  const canvas = document.createElement('canvas');
  canvas.width = office.width;
  canvas.height = office.height;
  const c = canvas.getContext('2d')!;
  c.translate(canvas.width / 2, canvas.height / 2);
  shell(c);
  const place = (id: Parameters<typeof drawFurniture>[1], x: number, y: number, flip = false) => {
    c.save();
    c.translate(x, y);
    if (flip) c.scale(-1, 1);
    drawFurniture(c, id, 0);
    c.restore();
  };
  place('book-trolley', -315, -25);
  place('games-table', -3, -104);
  place('paint-cart', -152, -22);
  place('cooler', 146, -17);
  divider(c, -173, 4, 72, 1);
  divider(c, 78, -26, 96, 1);
  divider(c, -79, 8, 72, -1);
  place('garden', -81, 45, true);
  place('bench', 269, 34);
  place('book-trolley', 136, 123);
  place('doormat', 7, 179);
  place('lounge', office.lounge.x, office.lounge.y);
  plant(c, 311, 52, true);
  plant(c, 90, 43, true);
  plant(c, -242, 73, true);
  plant(c, 257, 78, false);
  plant(c, 106, 166, false);
  plant(c, -39, 193, true);
  return canvas;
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
      const y = Math.round(-22 + i * 7 - progress * 29);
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
  // A pair of steam trails above the espresso machine.
  c.fillStyle = coffeeActive ? '#fff2a3' : '#fffdf3bd';
  for (const x of [-7, 0]) {
    for (let i = 0; i < 4; i++) {
      const y = (i * 3 + Math.floor(t * 8) + x + 12) % 12;
      c.fillRect(x + Math.round(Math.sin(y * .6)), -27 - y, 2, 2);
    }
  }
  c.restore();
  c.save();
  c.translate(-36, 76);
  drawFurniture(c, 'aquarium', t);
  c.restore();
  c.save();
  c.translate(352, -4);
  drawFurniture(c, 'arcade', t);
  c.restore();
}
