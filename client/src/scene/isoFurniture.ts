import type { RoomId } from '@shared/roles';
import { col, PixelBuffer, sprite } from '../pixel/pixel';

type Paint = readonly [highlight: string, top: string, left: string, right: string];
const ink = '#292238';
const wood: Paint = ['#ffe5a3', '#e9ae6f', '#bc754f', '#854751'];
const darkWood: Paint = ['#edb374', '#b76c4e', '#88434c', '#572e45'];
const birch: Paint = ['#fff5ca', '#f7d695', '#d59e69', '#986052'];
const ivory: Paint = ['#fffef0', '#f3e4cf', '#c7b9bf', '#887b9a'];
const steel: Paint = ['#ccdce9', '#989db9', '#6c6e92', '#454668'];
const coal: Paint = ['#8f8aa6', '#58516f', '#403957', '#332942'];
const brass: Paint = ['#fff9ae', '#ffcf58', '#e99137', '#b34c35'];
const teal: Paint = ['#adffe2', '#46c7ad', '#298f90', '#245972'];
const wine: Paint = ['#ffb385', '#d95b57', '#a63952', '#682444'];
const blue: Paint = ['#a1eafe', '#579aca', '#5263a3', '#3c3b72'];
const pink: Paint = ['#ffd5e9', '#f989ac', '#d94787', '#843a78'];
const violet: Paint = ['#ecc7ff', '#ad85eb', '#8056ae', '#593b83'];
const paper = '#fff9da';
const shadow = (col('#362042') & 0xffffff) | 0x56000000;

type Furnishing = RoomId | 'lounge' | 'cafe' | 'arcade' | 'garden' | 'aquarium' | 'turntable' | 'doormat'
  | 'palm' | 'floor-lamp' | 'ficus' | 'jade' | 'front-counter' | 'front-chair' | 'workbench' | 'testbench' | 'printer' | 'parcel' | 'fern' | 'snacks'
  | 'games-table' | 'paint-cart' | 'bench' | 'bench-inward' | 'cooler' | 'book-trolley' | 'cafe-active' | 'turntable-active';
function decorate(floor: PixelBuffer, id: Furnishing, phase: number) {
  const layer = new PixelBuffer(floor.w, floor.h);
  // a and b run along the two walls. One vertical unit is one screen pixel.
  let direction = 1;
  const X = (a: number, b: number) => 84 + (a - b) * direction;
  const Y = (a: number, b: number, z: number) => 40 + Math.floor((a + b) / 2) - z;
  const mirror = (paint: () => void) => {
    direction = -1;
    paint();
    direction = 1;
  };

  // Integer scanlines keep each diagonal on the same 2:1 staircase, even on tiny objects.
  function top(a: number, b: number, z: number, w: number, d: number, color: string, shade = false) {
    for (let i = -d; i <= w; i++) {
      const start = Y(a + Math.abs(i), b, z);
      const end = Y(a + Math.min(2 * w - i, 2 * d + i), b, z);
      const x = X(a + i, b) + (shade ? 3 : 0);
      (shade ? floor : layer).rect(x, start, 1, end - start + 1, shade ? shadow : col(color));
    }
  }
  function face(a: number, b: number, z: number, w: number, h: number, color: string) {
    for (let i = 0; i < w; i++) layer.rect(X(a + i, b), Y(a + i, b, z) - h + 1, 1, h, col(color));
  }
  function box(a: number, b: number, z: number, w: number, d: number, h: number, m: Paint, line = ink) {
    if (!z) top(a + 1, b + 1, 0, w, d, '', true);
    for (let i = -d; i <= w; i++) {
      const x = X(a + i, b);
      const peak = Y(a + Math.abs(i), b, z + h);
      const rim = Y(a + Math.min(2 * w - i, 2 * d + i), b, z + h);
      const left = i < w - d;
      const side = left === (direction === 1) ? m[2] : m[3];
      layer.rect(x, peak, 1, rim - peak + h + 1, col(line));
      if (i === -d || i === w) continue;
      layer.rect(x, peak + 1, 1, rim - peak - 1, col(m[1]));
      layer.set(x, rim, col(left ? m[0] : m[2]));
      if (i !== w - d) layer.rect(x, rim + 1, 1, h - 1, col(side));
      if (i < 0 && rim > peak + 1) layer.set(x, peak + 1, col(m[0]));
    }
  }
  // Small rounded objects, on a vertical plane through the anchor point.
  function motif(a: number, b: number, z: number, rows: string[], palette: Record<string, string>) {
    const left = Math.floor(rows[0].length / 2);
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) {
        const c = row[i];
        if (c !== '.') layer.set(X(a + i - left, b), Y(a, b, z) + y - rows.length + 1, col(c === '#' ? ink : palette[c]));
      }
    });
  }
  function stack(a: number, b: number, z: number, cover = paper, height = 2) {
    box(a, b, z, 7, 10, height, ivory, '#654660');
    top(a + 1, b + 1, z + height, 5, 8, cover);
    for (let i = 0; i < 3; i++) top(a + 2, b + 2 + i * 2, z + height, i === 2 ? 2 : 3, 0, '#a38991');
  }
  function cup(a: number, b: number, z: number, m = ivory) {
    motif(a, b, z, ['.####..', '#aooo#.', '#abbb##', '#abbc.#', '.#ccc#.', '..###..'],
      { a: m[0], b: m[1], c: m[2], o: '#773f3c' });
  }
  function lamp(a: number, b: number, z: number, m = teal) {
    motif(a, b, z, [
      '...######...', '..#abbccc#..', '.#abbccccd#.', '.##########.', '..#gggggg#..',
      '...#....#...', '.......#g#..', '.......#g#..', '.......#g#..', '.....###g##.',
      '....#aggggd#', '....#ccdddc#', '.....######.',
    ], { a: m[0], b: m[1], c: m[2], d: m[3], g: '#ffe686' });
  }
  function chair(a: number, b: number, m: Paint, front = false, boss = false) {
    const w = boss ? 15 : 12;
    const back = front ? b + 9 : b;
    top(a - 1, b, 0, w, 11, '', true);
    box(a + 2, b + 4, 1, w - 4, 3, 1, steel);
    box(a + 4, b + 1, 1, 3, 9, 1, steel);
    box(a + 5, b + 4, 2, 2, 2, 5, steel);
    if (!front) box(a, back, 7, w, 3, boss ? 16 : 10, m);
    box(a, b, 6, w, 11, 3, m);
    if (front) box(a, back, 8, w, 3, 9, m);
    face(a + 2, back + 3, boss ? 20 : 14, w - 3, 1, m[1]);
    if (boss) {
      for (let i = 0; i < 3; i++) face(a + 4 + 4 * i, back + 3, 17, 1, 1, brass[0]);
      for (const side of [a - 1, a + w - 1]) box(side, b + 2, 8, 2, 9, 4, darkWood);
    }
  }
  function cabinet(a: number, b: number, w: number, h: number, m = wood) {
    box(a, b, 0, w, 13, h, m);
    for (let j = 2; j < h - 5; j += 6) {
      face(a + 2, b + 13, j, w - 3, 5, m[3]);
      face(a + 3, b + 13, j + 1, w - 5, 4, m[2]);
      face(a + 3, b + 13, j + 4, w - 5, 1, m[1]);
      face(a + Math.floor(w / 2) - 2, b + 13, j + 2, 5, 2, ink);
      face(a + Math.floor(w / 2) - 2, b + 13, j + 3, 5, 1, m === steel ? ivory[1] : brass[1]);
    }
  }
  function table(a: number, b: number, w: number, d: number, m = wood, boss = false) {
    top(a + 1, b, 0, w, d, '', true);
    for (const y of [b + 2, b + d - 5]) {
      for (const x of [a + 2, a + w - 5]) box(x, y, 0, 3, 3, 10, m);
    }
    if (boss) {
      box(a + 2, b + 2, 2, w - 4, d - 4, 9, darkWood);
      face(a + 4, b + d - 2, 3, w - 8, 7, darkWood[3]);
      face(a + 5, b + d - 2, 4, w - 10, 5, darkWood[2]);
      face(a + 5, b + d - 2, 4, w - 10, 1, brass[2]);
      for (const x of [a + 6, a + w - 8]) face(x, b + d - 2, 4, 2, 5, brass[1]);
    }
    box(a, b, 10, w, d, 3, m);
    for (let i = 6; i < d; i += 6) top(a + 2, b + i, 13, w - 4, 0, m[2]);
    if (boss) face(a + 1, b + d, 11, w - 1, 1, brass[1]);
  }
  function shelves(a: number, b: number, w: number, count: number) {
    const h = count * 10 + 3;
    box(a, b, 0, w, 10, h, darkWood);
    face(a + 2, b + 10, 2, w - 3, h - 3, '#342138');
    const covers = [wine, teal, brass, ivory, blue, pink, darkWood];
    for (let row = 0; row < count; row++) {
      const bottom = 3 + row * 10;
      // Short projecting lips, with the books set back from the edge.
      box(a + 1, b + 8, bottom - 2, w - 2, 4, 2, wood, darkWood[3]);
      for (let i = 3; i < w - 3; i += 4) {
        const m = covers[(i + row + a) % covers.length];
        const size = 5 + ((i + row * 7) % 3);
        if (i + 10 < w && i === 11 + 8 * (row % 2)) {
          box(a + i, b + 8, bottom, 7, 3, 5, wood, darkWood[3]);
          face(a + i + 1, b + 11, bottom + 2, 4, 1, paper);
          i += 4;
        } else {
          const spine = b + ((i + row) % 3 === 1 ? 11 : 10);
          top(a + i, spine - 2, bottom + size - 1, 2, 2, m[0]);
          face(a + i, spine, bottom, 3, size, m[2]);
          face(a + i, spine, bottom, 1, size, m[1]);
          face(a + i, spine, bottom + size - 2, 3, 1, m[0]);
        }
      }
    }
    box(a, b + 9, 0, 2, 3, h, darkWood);
    box(a + w - 2, b + 9, 0, 2, 3, h, darkWood);
    box(a - 1, b - 1, h - 1, w + 2, 12, 2, wood);
  }

  function display(a: number, b: number, z: number, mode: 'code' | 'music' | 'game' | 'chart' | 'landscape', w: number, h: number) {
    const sh = (x: number, y: number, width: number, height: number, color: string) =>
      face(a + x, b, z + y, width, height, color);
    sh(0, 0, w, h, '#232340');
    if (mode === 'code') {
      sh(0, h - 1, w, 1, '#514575');
      for (let i = 0; i < 3; i++) sh(1 + i * 2, h - 1, 1, 1, [wine[1], brass[1], teal[1]][i]);
      for (let y = 1; y < h - 2; y += 2) {
        const start = 1 + (y % 3);
        sh(start, y, 3 + (y % 3), 1, y % 4 === 1 ? '#4af6e1' : pink[1]);
        sh(start + 6, y, 1 + ((y * 3) % 5), 1, y % 4 === 1 ? '#fff3a0' : '#a69aff');
      }
      if (phase < 2) sh(13, 1, 1, 1, '#ffffff');
    } else if (mode === 'chart') {
      sh(0, 0, w, h, '#dffaf3');
      sh(0, h - 2, w, 2, '#8073cb');
      for (let i = 0; i < 5; i++) sh(2 + i * 3, 1, 2, [3, 5, 4, 7, 9][i], i === 4 ? '#f15364' : teal[2]);
    } else if (mode === 'music') {
      for (let x = 1; x < w - 1; x += 2) {
        const size = 2 + Math.round(6 * Math.abs(Math.sin(x * 1.7 + phase)));
        sh(x, 1, 1, size, x < w / 2 ? '#38e6d6' : '#ff72ab');
        sh(x, size + 1, 1, 1, '#fdf691');
      }
    } else {
      sh(0, 0, w, h, mode === 'game' ? '#637af1' : '#83d6ff');
      sh(w - 7, h - 7, 4, 4, '#fff89a');
      sh(2, h - 5, 4, 1, '#ffffff');
      sh(4, h - 4, 2, 1, '#ffffff');
      for (let i = 0; i < w; i++) {
        const peak = Math.round(w * 0.38);
        sh(i, 0, 1, Math.max(1, Math.round(h * 0.6) - Math.abs(i - peak)), '#806dbc');
      }
      sh(0, 0, w, 2, '#2d6674');
      sh(0, 2, w, 1, '#b7ef59');
      if (mode === 'game') {
        const p = 4 + phase;
        sh(p, 3, 3, 3, '#ff6863');
        sh(p + 1, 5, 2, 2, paper);
      } else {
        for (const [x, ht] of [[2, 8], [w - 6, 6]]) {
          sh(x + 1, 3, 2, ht, '#2b6861');
          sh(x, 4, 4, ht - 3, '#4c9576');
        }
      }
    }
  }
  function monitor(a: number, b: number, mode: 'code' | 'chart' | 'music', w = 20) {
    const center = a + Math.floor(w / 2);
    box(center - 5, b - 1, 13, 10, 7, 1, steel);
    box(center - 2, b + 1, 14, 4, 2, 5, steel);
    box(a, b, 17, w, 3, 15, coal);
    display(a + 2, b + 3, 19, mode, w - 3, 12);
    face(a + w - 3, b + 3, 18, 2, 1, '#66ffb5');
  }
  function keys(a: number, b: number, z: number, w = 15) {
    box(a, b, z, w, 6, 1, steel);
    for (let i = 0; i < 2; i++) {
      for (let x = 2; x < w - 1; x += 2) top(a + x, b + 1 + i * 2, z + 1, 1, 0, '#e3eef7');
    }
    top(a + 4, b + 4, z + 1, 6, 0, '#d7e4ea');
  }
  function speaker(a: number, b: number) {
    box(a, b, 13, 10, 7, 16, coal);
    face(a + 1, b + 7, 14, 9, 14, '#31293f');
    for (const [z, r] of [[18, 3], [25, 1]]) {
      for (let dx = -r; dx <= r; dx++) {
        const dy = Math.round(Math.sqrt(r ** 2 - dx ** 2));
        face(a + 5 + dx, b + 7, z - dy, 1, 2 * dy + 1, dx < 0 ? steel[1] : steel[2]);
      }
      face(a + 4, b + 7, z - 1, 3, 3, ink);
      face(a + 4, b + 7, z, 1, 1, '#e9eaff');
    }
  }
  function brushPot(a: number, b: number) {
    motif(a, b, 13, [
      '.r...b...y.', '.#p..b..y#.', '..p..#..w..', '..w..w.w...', '...w.w.w...', '..#######..',
      '..#cddde#..', '..#cddde#..', '..#cddde#..', '...#dde#...', '....###....',
    ], { r: '#fa577e', p: '#ffac7b', b: '#54d8fd', y: '#fff58c', w: '#81434c', c: '#fff9e7', d: '#d77da0', e: '#864989' });
  }

  function settee(fabric: Paint) {
    box(24, 6, 0, 42, 16, 4, darkWood);
    for (const a of [27, 45]) {
      box(a, 6, 4, 18, 5, 14, fabric);
      face(a + 2, 11, 16, 15, 1, fabric[1]);
      for (const x of [a + 5, a + 13]) face(x, 11, 12, 1, 2, fabric[3]);
      box(a, 11, 4, 18, 12, 4, fabric);
    }
    for (const a of [23, 63]) box(a, 6, 3, 4, 17, 10, fabric);
    motif(56, 14, 8, [
      '.#######.', '#aabbcbb#', '#abbbcbb#', '#bcbccbc#', '#bbbbbcc#', '.#ccccd#.', '..#####..',
    ], { a: brass[0], b: brass[1], c: brass[2], d: brass[3] });
  }

  function carpet(radius: number, accent: Paint) {
    for (const [inset, color] of [ink, accent[3], ivory[1], accent[2]].entries()) {
      top(3 + inset, 3 + inset, 0, radius - 2 * inset, radius - 2 * inset, color);
    }
    for (let i = 9; i < radius; i += 6) {
      for (const rim of [8, radius - 3]) {
        top(i, rim, 0, 1, 1, accent[0]);
        top(rim, i, 0, 1, 1, accent[0]);
      }
    }
  }

  function palm(a: number, b: number) {
    const cx = X(a, b), base = Y(a, b, 0);
    for (let x = -12; x <= 12; x++) {
      const d = Math.round(Math.sqrt(144 - x * x) * .44);
      floor.rect(cx + x + 3, base + 2 - d, 1, 2 * d + 1, shadow);
    }
    // Stacked horizontal rings give the clay pot a tapered body and rolled lip.
    const clay = ['#71354a', '#a6443e', '#ce5b3e', '#ef804e', '#ffab65', '#ffdc90', '#fff4bd'];
    const pot = new PixelBuffer(19, 24);
    for (let z = 0; z <= 12; z++) {
      const r = z < 3 ? 5 : z < 7 ? 6 : z < 9 ? 7 : 8;
      for (let x = -r; x <= r; x++) {
        const d = Math.round(Math.sqrt(r * r - x * x) * .44);
        const light = x < -r + 3 ? 4 : x < 0 ? 3 : x < 3 ? 2 : x < r - 1 ? 1 : 0;
        const shade = z === 12 ? 2 : z === 0 || z === 7 ? -1 : 0;
        pot.rect(9 + x, 18 - z - d, 1, d * 2 + 1, col(z === 8 ? '#733345' : clay[Math.max(0, light + shade)]));
      }
    }
    pot.outline(col(ink));
    layer.blit(pot, cx - 9, base - 18);
    layer.rect(cx - 5, base - 4, 1, 2, col(clay[5]));
    layer.rect(cx - 4, base - 3, 2, 1, col(clay[4]));
    layer.rect(cx - 7, base - 8, 2, 1, col(clay[6]));
    for (let x = -6; x <= 6; x++) {
      const d = Math.round(Math.sqrt(36 - x * x) * .4);
      layer.rect(cx + x, base - 12 - d, 1, d * 2 + 1, col('#3d2439'));
      if (d >= 2) layer.rect(cx + x, base - 12, 1, d + 1, col('#653535'));
    }
    layer.rect(cx - 4, base - 11, 2, 1, col('#ce8356'));
    layer.set(cx + 2, base - 10, col('#a65d42'));
    layer.rect(cx - 2, base - 27, 5, 16, col(ink));
    layer.rect(cx - 1, base - 27, 2, 15, col('#67ad4b'));
    layer.rect(cx, base - 27, 2, 16, col('#235947'));

    // Fan out from back to front. Each blade arches along the stem, then
    // folds down on both sides of the raised central vein.
    const greens = ['#174549', '#197055', '#2b9556', '#68ba42', '#a3d746', '#f5ff95'].map(col);
    function leaf(da: number, db: number, z: number, tip: number, arch: number, width: number) {
      const blade = new PixelBuffer(41, 40);
      const length = Math.hypot(da, db);
      for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        const swell = Math.sin(t * Math.PI) ** .68;
        const ridge = z + (tip - z) * t + 4 * arch * t * (1 - t);
        for (let j = -16; j <= 16; j++) {
          const s = j / 16;
          const across = s * width * swell / length;
          const u = da * t - db * across, v = db * t + da * across;
          const h = ridge - Math.abs(s) * 3 * swell;
          const x = Math.round(u - v), y = Math.round((u + v) / 2 - h);
          const light = Math.abs(j) < 3 ? 5 : j * (da - db) < 0 ? 4 : 2;
          const shade = t < .2 || t > .8 ? 2 : t < .4 || t > .65 ? 1 : 0;
          blade.set(20 + x, 39 + y, greens[light - shade]);
        }
        if (i > 6 && i < 30) {
          const x = Math.round((da - db) * t), y = Math.round((da + db) * t / 2 - ridge);
          blade.set(20 + x, 39 + y, greens[i < 11 ? 2 : i > 24 ? 3 : 5]);
        }
      }
      blade.outline(col(ink));
      layer.blit(blade, cx - 20, base - 39);
    }
    leaf(-9, -6, 26, 28, 5, 3.5);
    leaf(-11, 4, 24, 21, 5.5, 4);
    leaf(4, -9, 25, 25, 6, 4);
    leaf(8, -8, 18, 15, 6, 4);
    leaf(-5, 10, 19, 19, 6, 4);
    leaf(9, 3, 24, 21, 7, 3.5);
    leaf(1, 7, 20, 20, 4, 2.5);
  }
  function arcade(m: Paint, mode: 'game' | 'music') {
    // A coin-op arcade cabinet with a lit marquee and control shelf.
    box(30, 6, 0, 23, 13, 36, m);
    face(32, 19, 2, 20, 31, ink);
    display(34, 19, 19, mode, 16, 12);
    box(29, 16, 32, 25, 6, 5, m);
    face(31, 22, 33, 22, 3, phase < 3 ? brass[1] : pink[1]);
    for (let i = 0; i < 3; i++) face(34 + i * 3, 22, 33, 1, 3, wine[1]);
    box(29, 17, 14, 25, 9, 3, m);
    face(36, 22, 17, 1, 4, ink);
    face(35, 22, 20, 3, 3, '#ff5c73');
    for (let i = 0; i < 3; i++) top(43 + i * 3, 21, 17, 1, 2, [brass[1], teal[1], pink[1]][i]);
    face(37, 19, 5, 9, 6, steel[3]);
    face(39, 19, 8, 4, 1, '#f86472');
  }

  function books(a: number, b: number, z: number) {
    for (const [i, fabric] of [teal, wine, brass].entries()) {
      const x = a + (i % 2);
      box(x, b, z + 3 * i, 9, 7, 3, fabric);
      face(x + 1, b + 7, z + 1 + 3 * i, 7, 1, paper);
    }
  }
  function blossom(a: number, b: number, z: number) {
    motif(a, b, z, [
      '..#p#..#p#.', '.#pyp##pyp#', '..#p#..#p#.', '#..g.g.g..#', '#hg#ggg#gh#',
      '.#gggdggg#.', '..#######..', '..#abbcd#..', '...#bcc#...', '...####....',
    ], { a: paper, b: ivory[1], c: ivory[2], d: '#245454', h: '#aad750', g: '#428b48', p: pink[1], y: brass[0] });
  }

  switch (id) {
    case 'palm':
      palm(0, 0);
      break;
    case 'floor-lamp':
      box(0, 0, 0, 10, 10, 2, coal);
      box(2, 2, 2, 6, 6, 2, brass);
      box(4, 4, 4, 2, 2, 29, darkWood);
      motif(5, 5, 26, [
        '.......###.......', '....###hha###....', '...#phhhgggaa#...', '...#phhhgggaa#...',
        '..#pphhhgggaaa#..', '..#pphhhgggaaa#..', '.#ppphhhgggaaaa#.', '.#ppphhhgggaaaa#.',
        '#gggggggggggaaaa#', '#aaaaaaaaaaaaaaa#', '.##ggpppppppgg##.', '...###########...',
      ], { p: paper, h: '#fff3a6', g: '#ffce54', a: '#e48b39' });
      break;
    case 'ficus':
    case 'jade': {
      const tall = id === 'ficus';
      const ceramic: Paint = ['#ffedb4','#ffc07c','#e7804c','#954354'];
      const foliage: Paint[] = [
        ['#caf071','#7aba47','#378454','#18514d'],
        ['#9de671','#52b85e','#28815d','#18474a'],
        ['#eeff96','#aad953','#58a644','#24654c'],
      ];
      const pot = tall ? 14 : 10;
      const a = 8 - pot / 2;
      top(a - 1,a,0,pot + 6,pot + 1,'',true);
      box(a+2,a+2,0,pot-4,pot-4,2,darkWood);
      box(a+1,a+1,2,pot-2,pot-2,7,ceramic);
      face(a+3,a+pot-1,4,2,4,ceramic[1]);
      box(a-1,a-1,9,pot+2,pot+2,3,birch);
      top(a+1,a+1,12,pot-2,pot-2,ink);
      top(a+2,a+2,12,pot-4,pot-4,darkWood[3]);
      top(a+3,a+4,12,2,1,wood[2]);
      box(7,7,12,3,3,tall ? 13 : 7,wood);
      function leaves(u: number,v: number,z: number,r: number,tone: number) {
        const m = foliage[tone];
        box(u,v,z,r,r,5,m,'#193d3e');
        box(u+1,v+1,z+5,r-2,r-2,2,m,m[2]);
        top(u+2,v+2,z+7,2,2,m[0]);
        face(u+1,v+r,z+3,2,2,m[1]);
      }
      if (tall) {
        leaves(0,0,20,9,1);
        leaves(10,1,21,9,0);
        leaves(-2,8,19,10,0);
        leaves(9,9,20,9,1);
        leaves(3,3,27,10,2);
        leaves(8,10,26,6,0);
      } else {
        leaves(2,2,16,7,0);
        leaves(8,4,16,7,1);
        leaves(3,9,15,7,2);
        leaves(6,5,21,6,0);
      }
      break;
    }
    case 'printer': {
      // Floor-standing copier, output tray, feeder and a tilted control panel.
      box(0, 0, 0, 26, 20, 18, steel);
      for (const z of [1, 8]) {
        box(1, 19, z, 24, 2, 6, ivory);
        face(9, 21, z + 4, 9, 2, coal[3]);
      }
      box(0, 0, 17, 26, 18, 8, coal);
      box(0, 12, 17, 22, 12, 1, steel);
      top(3, 14, 19, 16, 11, paper);
      for (let i = 0; i < 4; i++) top(5, 16 + i * 2, 19, 9, 0, blue[2]);
      box(20, 15, 17, 6, 5, 8, ivory);
      face(21, 20, 22, 4, 3, teal[1]);
      face(22, 20, 19, 2, 1, wine[1]);
      box(-1, -1, 25, 28, 21, 3, ivory);
      box(3, 2, 28, 19, 10, 4, steel);
      top(6, 4, 32, 13, 6, paper);
      break;
    }
    case 'parcel': {
      for (const [a,b,z] of [[0,0,0],[1,1,13],[20,3,0]]) {
        box(a,b,z,17,14,13,wood);
        top(a+7,b,z+13,4,14,birch[0]);
        face(a+7,b+14,z+8,5,5,birch[1]);
        face(a+2,b+14,z+3,7,4,paper);
        for (let i=0;i<3;i++) face(a+3+i*2,b+14,z+4,1,2,ink);
      }
      break;
    }
    case 'fern': {
      box(0,0,0,38,10,8,darkWood);
      box(-1,-1,8,40,12,2,birch);
      top(1,1,10,36,8,ink);
      for (let a=4;a<38;a+=6) blossom(a,5,10);
      break;
    }
    case 'snacks': {
      box(0,0,0,28,16,39,wine);
      face(2,16,30,25,7,brass[0]);
      face(2,16,9,18,20,ink);
      for (let row=0;row<3;row++) {
        for (let i=0;i<4;i++) {
          face(4+i*4,16,10+row*6,3,4,[blue,teal,pink,brass][(i+row)%4][1]);
          face(4+i*4,16,12+row*6,2,1,paper);
        }
        face(3,16,9+row*6,16,1,steel[1]);
      }
      face(22,16,21,5,7,coal[3]);
      face(23,16,25,3,2,teal[0]);
      face(4,16,3,19,4,ink);
      motif(14,16,30,['..rr..','.rrrr.','rrrrrr','rwwrrr','.rrrr.','..rr..'],{r:wine[1],w:paper});
      break;
    }
    case 'front-chair':
      chair(30, 12, wine, false, true);
      break;
    case 'games-table': {
      // A team board-game prototype with a checkerboard, pawns and dice.
      table(1, 1, 33, 23, birch);
      top(8, 4, 13, 19, 19, ink);
      for (let row = 0; row < 6; row++) for (let file = 0; file < 6; file++) {
        top(9 + 3 * file, 5 + 3 * row, 13, 2, 2, (row + file) % 2 ? '#f6dfac' : '#5d677d');
      }
      for (const [a, b, m] of [[10, 6, teal], [20, 9, teal], [13, 15, wine], [20, 18, wine]] as const) {
        motif(a, b, 13, ['.###.', '.#a#.', '.#b#.', '#abb#', '#bbb#', '.###.'], { a: m[0], b: m[1] });
      }
      box(29, 9, 13, 3, 3, 4, ivory);
      face(30, 12, 15, 1, 1, ink);
      cup(5, 16, 13, blue);
      for (const [a, b, m] of [[-12, 8, teal], [38, 8, wine]] as const) {
        box(a + 2, b + 2, 0, 6, 6, 5, darkWood);
        box(a, b, 5, 10, 10, 4, m);
      }
      break;
    }
    case 'paint-cart': {
      for (const a of [3, 20]) box(a, 9, 0, 3, 2, 3, coal);
      box(2, 1, 3, 23, 11, 2, steel);
      for (const a of [2, 23]) box(a, 2, 5, 2, 10, 6, steel);
      for (let i = 0; i < 5; i++) box(5 + i * 3, 4, 5, 3, 7, 4, [teal, wine, brass, blue, pink][i]);
      box(1, 0, 10, 25, 13, 3, birch);
      brushPot(6, 7);
      for (const [i, m] of [pink, teal, brass].entries()) {
        box(11 + 4 * i, 4, 13, 4, 5, 5, m);
        top(12 + 4 * i, 5, 18, 2, 3, m[3]);
      }
      break;
    }
    case 'bench':
    case 'bench-inward': {
      // On the near walls the seat faces away from the viewer, with the backrest in front.
      const inward = id === 'bench-inward';
      const seat = inward ? 1 : 3;
      for (const a of [1, 30]) box(a, 1, 0, 4, 11, 5, darkWood);
      box(0, 0, 4, 35, 14, 3, wood);
      if (!inward) box(1, 0, 7, 33, 3, 8, teal);
      for (const a of [1, 18]) box(a, seat, 7, 16, 10, 3, teal);
      stack(23, seat, 10, '#f5a2b5', 1);
      motif(7, seat + 3, 10, ['.######.', '#aabba#.', '#abbaab#', '#bbaabb#', '#baabbb#', '.######.'], { a: paper, b: brass[1] });
      if (inward) {
        box(1, 11, 7, 33, 3, 8, teal);
        face(2, 14, 13, 32, 1, teal[1]);
        face(17, 14, 8, 1, 6, teal[3]);
      }
      break;
    }
    case 'cooler': {
      box(1, 1, 0, 14, 12, 20, ivory);
      face(3, 13, 8, 11, 9, steel[3]);
      for (const [i, m] of [blue, wine].entries()) {
        face(4 + 5 * i, 13, 15, 3, 2, m[1]);
        face(5 + 5 * i, 13, 13, 1, 2, paper);
      }
      box(3, 11, 7, 10, 4, 2, steel);
      motif(8, 7, 20, [
        '..########..', '.#ahhhhhhb#.', '#haabbbbbbc#', '#habbbbbbbc#', '#hbbbbbbbbc#',
        '#hbbbbbbbbc#', '#hccccccccc#', '#habbbbbbbc#', '#habbbbbbbc#', '#hbbbbbbbbc#',
        '.#hbbbbbbc#.', '..#cccccc#..', '...#bbbb#...', '...######...',
      ], { a: paper, h: '#9fedf7', b: '#4da5dc', c: '#436cae' });
      break;
    }
    case 'book-trolley':
      shelves(2, 1, 28, 1);
      books(5, 2, 14);
      blossom(23, 6, 14);
      break;
    case 'gallery': {
      // A velvet display island. The frames face inwards over portfolio files.
      carpet(56, violet);
      function collection(sunset: boolean) {
        box(26, 4, 0, 27, 12, 12, darkWood);
        face(27, 16, 2, 26, 9, '#442943');
        for (const [i, m] of [wine, brass, teal, blue, pink, ivory].entries()) {
          const a = 28 + 4 * i;
          face(a, 16, 2, 3, i % 2 ? 7 : 8, m[2]);
          face(a, 16, 3, 1, 6, m[1]);
          face(a, 16, 6, 3, 2, paper);
        }
        box(25, 3, 11, 29, 14, 3, wood);
        box(24, 4, 14, 30, 4, 24, brass);
        face(26, 8, 16, 27, 21, paper);
        if (!sunset) display(27, 8, 17, 'landscape', 25, 19);
        else {
          // Sunset over a bay, with a sailboat and a trail of reflected light.
          face(27, 8, 17, 25, 19, '#db6482');
          face(27, 8, 23, 25, 8, '#ff965e');
          face(27, 8, 17, 25, 6, '#485799');
          for (let i = -4; i <= 4; i++) {
            const r = Math.round(Math.sqrt(16 - i * i));
            face(43 + i, 8, 27 - r, 1, 2 * r + 1, '#ffe891');
          }
          for (let i = 0; i < 4; i++) face(41 + i % 2, 8, 22 - i, 5 - i, 1, '#ffb47c');
          face(30, 8, 20, 9, 2, '#422847');
          face(34, 8, 22, 1, 9, '#422847');
          for (let i = 0; i < 4; i++) face(30 + i, 8, 22, 1, 2 + i * 2, paper);
          face(29, 8, 33, 6, 1, '#ffce9d');
          face(31, 8, 34, 3, 1, paper);
        }
      }
      mirror(() => collection(false));
      collection(true);
      // Gilded bird on a marble pedestal in the central aisle.
      box(25, 25, 0, 14, 14, 3, steel);
      box(26, 26, 3, 12, 12, 12, ivory);
      box(25, 25, 15, 14, 14, 3, ivory);
      face(28, 38, 8, 8, 4, brass[1]);
      face(30, 38, 10, 4, 1, brass[3]);
      box(27, 27, 18, 10, 10, 3, coal);
      motif(32, 32, 21, [
        '........##........', '.......#ab##......', '.......#a#bb#.....',
        '.##....#abc#...##.', '.#a##..#abc#.##a#.', '.#aaa##abbc##aab#.',
        '..#baaaabbbbaabc#.', '..#cbbaabbbbbcc#..', '...##cbaabbbc##...',
        '.....#cabbcc#.....', '......#bbcc#......', '......#bcc#.......',
        '......#bcc#.......', '.....#abbcc#......', '....#abbbccc#.....',
        '....#########.....',
      ], { a: paper, b: brass[1], c: brass[2] });
      break;
    }
    case 'doormat': {
      carpet(30, blue);
      for (let y = 0; y < 6; y++) {
        const inset = Math.min(5, y * 2);
        top(16 + inset, 16 + y, 0, 11 - inset * 2, 0, brass[0]);
        top(16 + inset, 26 - y, 0, 11 - inset * 2, 0, brass[0]);
      }
      break;
    }
    case 'aquarium': {
      cabinet(4, 4, 24, 12, darkWood);
      box(3, 3, 12, 26, 15, 20, teal);
      face(4, 18, 14, 24, 17, '#205687');
      face(4, 18, 20, 24, 11, '#207ca5');
      face(4, 18, 27, 24, 4, '#46bdbd');
      face(4, 18, 14, 24, 2, '#f7cb89');
      for (const a of [6, 9, 23, 26]) {
        const h = 4 + (a * 7) % 6;
        face(a, 18, 15, 2, h, '#35bd8e');
        face(a + 1, 18, 14 + h, 2, 2, '#bbe765');
      }
      for (const [a, z, color] of [[11 + phase, 24, brass[1]], [18 - phase, 18, wine[1]]] as const) {
        face(a, 18, z, 4, 3, color);
        face(a - 2, 18, z, 2, 2, color);
        face(a + 3, 18, z + 2, 1, 1, ink);
        face(a + 1, 18, z, 1, 3, paper);
      }
      for (let i = 0; i < 3; i++) face(20 + (i % 2), 18, 21 + 3 * i + phase, 1, 1, paper);
      box(2, 2, 31, 28, 17, 3, coal);
      top(4, 4, 34, 23, 12, teal[1]);
      top(6, 6, 34, 19, 1, teal[0]);
      break;
    }
    case 'turntable-active':
    case 'turntable': {
      // Record player over a small crate of vinyl with a pair of speakers.
      shelves(3, 2, 37, 1);
      function cabinetSpeaker(a: number) {
        box(a, 1, 14, 8, 9, 13, darkWood);
        face(a + 1, 10, 15, 7, 11, ink);
        face(a + 2, 10, 17, 5, 3, steel[2]);
        face(a + 3, 10, 16, 3, 5, steel[2]);
        face(a + 3, 10, 20, 3, 1, steel[1]);
        face(a + 3, 10, 17, 3, 3, coal[3]);
        face(a + 4, 10, 18, 1, 1, steel[1]);
        face(a + 3, 10, 22, 3, 2, brass[1]);
        face(a + 2, 10, 25, 5, 1, teal[1]);
      }
      cabinetSpeaker(2);
      box(12, 1, 14, 19, 11, 3, ivory);
      for (let i = -5; i <= 5; i++) {
        const d = Math.round(Math.sqrt(25 - i * i));
        top(19 + i, 6 - d, 17, 0, d * 2, ink);
      }
      top(16, 5, 17, 1, 2, steel[2]);
      top(18, 5, 17, 2, 2, pink[1]);
      top(19, 6, 17, 0, 0, ivory[0]);
      top(26, 3, 17, 1, 6, brass[2]);
      top(23, 8, 17, 3, 1, brass[2]);
      face(14, 12, 15, 8, 1, teal[2]);
      face(26, 12, 15, 3, 1, wine[1]);
      // The near speaker hides the corner of the deck and the end of the tonearm.
      cabinetSpeaker(33);
      break;
    }
    case 'garden': {
      palm(3, 15);
      box(9, 9, 0, 35, 11, 8, wood);
      for (let a = 11; a < 43; a += 4) face(a, 20, 1, 1, 7, darkWood[3]);
      box(8, 8, 7, 37, 13, 3, birch);
      top(10, 10, 10, 33, 9, '#4d3244');
      for (let i = 0; i < 5; i++) {
        motif(14 + i * 6, 15, 10, [
          '...#pp#...', '..#pwwp#..', '...#pp#...', '##..##..##', '#gh#gg#hg#', '.#gggggg#.', '..######..',
        ], { p: [wine, pink, brass, ivory, pink][i][1], w: '#fff7a8', h: '#c2ed58', g: '#39884b' });
      }
      break;
    }
    case 'cafe-active':
    case 'cafe': {
      carpet(48, wine);
      // A marble-topped coffee bar, with a little chalkboard menu and pastry tray.
      box(6, 6, 0, 40, 14, 14, darkWood);
      for (let i = 9; i < 45; i += 4) face(i, 20, 1, 2, 12, wood[2]);
      box(4, 4, 13, 44, 18, 3, ivory);
      box(28, 5, 16, 17, 2, 13, wood);
      face(30, 7, 18, 14, 10, '#234048');
      for (let j = 0; j < 3; j++) {
        face(31, 7, 19 + 3 * j, 5 + j, 1, paper);
        face(40, 7, 19 + 3 * j, 2, 1, brass[1]);
      }
      // Enamel espresso machine. Recess the brew bay between two upright rails.
      box(6, 6, 16, 20, 10, 14, wine);
      face(8, 16, 18, 17, 11, ink);
      face(9, 16, 19, 15, 8, coal[2]);
      for (const a of [6, 24]) box(a, 15, 16, 2, 3, 13, wine);
      for (let b = 8; b <= 13; b += 2) face(26, b, 20, 1, 6, ink);

      // Chrome drip grate, group head, brass steam wand and porcelain cup.
      box(6, 15, 16, 20, 6, 2, steel);
      for (let a = 9; a < 25; a += 3) top(a, 17, 18, 0, 2, steel[3]);
      face(21, 17, 22, 1, 6, brass[1]);
      face(22, 17, 21, 1, 2, brass[0]);
      function latte(a: number, b: number, z: number, m: Paint) {
        motif(a, b, z, [
          '..#####....', '.#boooo#...', '#aowwroo##.', '#baaaaabbc#',
          '.#aaabb#.#.', '.#bbbcc##..', '..#####....',
        ], { a: m[0], b: m[1], c: m[2], o: '#973e25', w: wood[0], r: wood[2] });
      }
      latte(14, 20, 18, ivory);

      // Projecting control panel with a pressure gauge and backlit switches.
      box(5, 5, 29, 22, 14, 5, wine);
      face(7, 19, 30, 19, 1, brass[1]);
      for (const a of [8, 20]) {
        face(a, 19, 31, 4, 3, ink);
        face(a + 1, 19, 32, 2, 1, a === 8 ? teal[0] : brass[0]);
      }
      motif(16, 19, 29, [
        '.###.', '#aab#', '#awa#', '#baa#', '.###.',
      ], { a: ivory[0], b: ivory[2], w: wine[1] });
      face(11, 19, 26, 6, 2, steel[1]);
      face(11, 19, 27, 3, 1, steel[0]);
      face(12, 19, 25, 2, 1, brass[1]);
      face(16, 19, 26, 4, 2, ink);
      face(16, 19, 27, 3, 1, darkWood[1]);
      top(6, 6, 34, 20, 12, steel[1]);
      for (let b = 8; b <= 16; b += 3) top(8, b, 34, 16, 0, steel[0]);
      for (const a of [14, 21]) {
        motif(a, 13, 34, ['..###..', '.#aba#.', '##abb#.', '#cbbc#.', '.#####.'],
          { a: ivory[0], b: ivory[1], c: ivory[2] });
      }
      latte(31, 15, 16, teal);
      box(35, 10, 16, 11, 9, 1, brass);
      for (const a of [39, 45]) {
        motif(a, 16, 17, ['..###..', '.#hbb#.', '#bb#hb#', '#ybbby#', '.#yyy#.', '..###..'],
          { h: paper, b: a === 39 ? darkWood[2] : pink[1], y: wood[1] });
      }
      for (const a of [10, 29]) {
        box(a + 1, 30, 0, 8, 8, 2, coal);
        box(a + 4, 33, 2, 2, 2, 5, steel);
        box(a, 29, 7, 10, 10, 3, teal);
      }
      break;
    }
    case 'arcade':
      carpet(54, violet);
      mirror(() => arcade(teal, 'music'));
      arcade(wine, 'game');
      break;
    case 'lounge': {
      // One shared rug and one table. The front third stays open for the animated cat.
      carpet(76, teal);
      palm(-2, 1);
      mirror(() => {
        shelves(27, 4, 39, 2);
        stack(31, 4, 24, '#9ae0cf');
        lamp(58, 9, 24, brass);
      });
      settee(blue);
      mirror(() => chair(68, 26, wine, true));
      box(30, 38, 0, 20, 10, 6, darkWood);
      box(28, 36, 6, 24, 14, 2, birch);
      stack(31, 38, 8, '#f7ab81');
      cup(46, 42, 8, teal);
      break;
    }
    case 'reception': {
      mirror(() => settee(teal));
      box(7, 49, 0, 12, 12, 6, darkWood);
      box(5, 47, 6, 16, 16, 2, birch);
      stack(10, 50, 8, '#ffac89');
      chair(34, 6, wine);
      break;
    }
    case 'front-counter': {
      // Walnut counter with a pale stone cap, open guest book and brass bell.
      // Return on the right, walnut slats and a continuous brass kickplate.
      const marble: Paint = ['#fff8cd', '#ffdfa2', '#db975a', '#b46448'];
      box(56, 1, 0, 15, 38, 17, darkWood);
      box(54, 0, 17, 19, 40, 3, marble);
      box(3, 21, 0, 68, 18, 16, darkWood);
      for (let a = 5; a < 70; a += 3) face(a, 39, 2, 1, 13, wood[2]);
      face(4, 39, 2, 67, 1, brass[1]);
      face(4, 39, 15, 67, 1, brass[0]);
      face(23, 39, 3, 30, 11, darkWood[3]);
      face(24, 39, 4, 28, 9, brass[2]);
      face(25, 39, 5, 26, 7, brass[1]);
      face(26, 39, 7, 24, 4, brass[0]);
      box(1, 19, 16, 72, 22, 3, marble);

      // Turned toward the assistant. The visitor sees the back of the monitor.
      box(15, 26, 19, 11, 6, 1, coal);
      box(19, 28, 20, 3, 3, 5, steel);
      box(11, 27, 24, 19, 3, 12, coal);
      face(13, 30, 26, 16, 8, coal[2]);
      face(19, 30, 29, 4, 2, steel[1]);
      face(13, 30, 25, 2, 1, teal[0]);
      cup(6, 25, 19, teal);
      motif(62, 11, 20, [
        '......###......', '...#.#hhh#...#.', '..#g#hpyp#..#g#', '..#dg#pph#.#gg#',
        '..###g###d###d#', '.#hhp#ggd#hpp#.', '#hpyp#dg#ppyp#.', '.#hpp#g#ghppp#.',
        '.g###gdgdg###g.', '#ggggdg#dgggg#.', '.#dddggggddd#..', '..##########...',
        '..#abbcccdd#...', '...#abccdd#....', '...#abccdd#....', '....######.....',
      ], { a: paper, b: ivory[1], c: ivory[2], d: '#265462', h: '#ffb8d2', g: '#6fbe54', p: pink[2], y: brass[0] });
      top(31, 22, 19, 17, 12, wine[3]);
      for (const a of [32, 40]) {
        top(a, 23, 19, 7, 10, paper);
        for (let i = 0; i < 4; i++) top(a + 1, 25 + i * 2, 19, i === 3 ? 3 : 5, 0, steel[1]);
      }
      motif(55, 28, 19, [
        '.....###.....', '.....#b#.....', '....#####....', '..##aabbc##..', '.#aabbbbbcc#.',
        '.#abbbbbbcc#.', '.#abbbbbccd#.', '#############', '#abbbbbbbbcc#', '.###########.',
      ], { a: brass[0], b: brass[1], c: brass[2], d: brass[3] });
      break;
    }
    case 'server': {
      // Patch panels in a pair of tall equipment bays. The lower leads hang in loops.
      mirror(() => {
        for (const a of [24, 48]) {
          box(a, 4, 0, 22, 16, 34, coal);
          face(a + 2, 20, 2, 19, 31, ink);
          for (let row = 0; row < 5; row++) {
            const z = 3 + 6 * row;
            face(a + 3, 20, z, 17, 5, steel[3]);
            face(a + 3, 20, z + 4, 17, 1, steel[1]);
            for (let x = 4; x <= 12; x += 2) face(a + x, 20, z + 1, 1, 3, ink);
            face(a + 15, 20, z + 1, 2, 2, (phase + row + a / 8) % 4 ? '#58ffd0' : teal[3]);
            face(a + 18, 20, z + 1, 1, 2, row === 3 ? pink[1] : brass[1]);
          }
          for (const [i, color] of [brass[1], '#55e9ff', wine[1]].entries()) {
            const x = a + 4 + i * 3;
            face(x, 20, 14, 2, 2, paper);
            face(x, 20, 8, 2, 2, paper);
            face(x, 20, 11, 1, 4, color);
            face(x + 1, 20, 9, 1, 3, color);
          }
          for (let i = 0; i < 4; i++) top(a + 4, 7 + 2 * i, 34, 14, 0, ink);
        }
      });
      // A mint-phosphor terminal with a glowing trace and a bank of switches.
      table(24, 12, 36, 21, steel);
      box(27, 13, 13, 22, 12, 17, coal);
      face(29, 25, 15, 19, 14, steel[2]);
      face(30, 25, 16, 17, 12, '#172f40');
      for (let i = 0; i < 16; i++) {
        const v = Math.round(3 * Math.sin((i + phase) * Math.PI / 4));
        face(31 + i, 25, 21 + v, 1, 2, '#6fffc3');
      }
      box(51, 14, 13, 7, 10, 10, coal);
      for (let i = 0; i < 3; i++) face(53, 24, 15 + 3 * i, 4, 1, i === phase ? brass[1] : teal[1]);
      keys(31, 26, 13);
      cup(54, 29, 13, brass);
      chair(33, 37, blue, true);
      break;
    }
    case 'review': {
      // Two small planning stations below the task board.
      mirror(() => {
        cabinet(46, 6, 21, 14, blue);
        stack(48, 7, 14, paper, 4);
        stack(56, 7, 14, '#ffca76');
      });
      for (const [i, accent] of [teal, violet].entries()) {
        const a = 11 + i * 26;
        table(a, 14, 24, 17, birch);
        box(a + 3, 17, 13, 15, 10, 2, steel);
        box(a + 3, 16, 15, 15, 2, 10, coal);
        face(a + 4, 18, 16, 14, 8, paper);
        face(a + 4, 18, 22, 14, 2, accent[2]);
        for (let row = 0; row < 3; row++) {
          face(a + 5, 18, 17 + row * 2, 2, 1, row === i ? wine[1] : teal[2]);
          face(a + 8, 18, 17 + row * 2, 6 + row, 1, steel[2]);
        }
        keys(a + 4, 19, 15, 13);
        cup(a + 21, 20, 13, accent);
        top(a + 18, 25, 13, 4, 4, brass[1]);
        chair(a + 6, 34, accent, true);
      }
      break;
    }
    case 'orchestrator': {
      // Walnut credenza, inlaid brass and an armillary globe.
      mirror(() => {
        cabinet(44, 5, 24, 15, darkWood);
        motif(57, 11, 15, [
          '..........g....', '.....#####g....', '...##attgg##...', '..#aatteegbb#..',
          '.#atteeeegbbb#.', '.#ttteeeeebbb#.', '.#ttttggbbeeeb#', '.#ttggbbbbeee#.',
          '.#ggbbbbeeeeb#.', 'g#tbbbbbeebb#..', '..##bbbeebb#...', '....#######....',
          '....#..g...#...', '.....##g###....', '.......g.......', '.....#ggg#.....', '....#######....',
        ], { a: '#fffbcc', t: '#5fd4d2', e: '#8cd57b', b: '#3378a5', g: brass[1] });
      });
      chair(22, 8, wine, false, true);
      table(6, 23, 49, 18, darkWood, true);
      top(18, 26, 13, 25, 12, '#653441');
      top(19, 27, 13, 23, 10, '#25776e');
      stack(27, 27, 13);
      lamp(12, 30, 13);
      box(36, 32, 13, 5, 4, 1, brass);
      face(38, 34, 14, 1, 6, ink);
      cup(48, 29, 13, ivory);
      break;
    }
    case 'meeting': {
      mirror(() => {
        cabinet(50, 5, 21, 15, teal);
        box(55, 7, 15, 12, 8, 12, ivory);
        face(57, 15, 16, 9, 8, ink);
        face(58, 15, 25, 2, 1, wine[1]);
        face(62, 15, 25, 2, 1, teal[1]);
        cup(61, 16, 16);
      });
      for (const x of [14, 35]) chair(x, 5, teal);
      table(9, 17, 47, 22, birch);
      stack(14, 21, 13);
      stack(38, 26, 13);
      cup(48, 23, 13, wine);
      cup(27, 34, 13, teal);
      // Conference speaker and its active microphone.
      box(27, 24, 13, 9, 7, 2, coal);
      top(29, 25, 15, 4, 3, '#29273b');
      face(31, 31, 14, 2, 1, phase < 3 ? '#69ffc7' : teal[2]);
      chair(16, 40, teal, true);
      chair(34, 40, teal, true);
      break;
    }
    case 'archive': {
      mirror(() => shelves(12, 5, 42, 2));
      shelves(19, 5, 34, 1);
      cabinet(54, 6, 17, 21, steel);
      stack(59, 7, 21, '#efbf69', 4);
      mirror(() => {
        box(54, 8, 0, 16, 15, 11, wood);
        face(59, 23, 4, 7, 4, paper);
        face(60, 23, 6, 5, 1, '#926561');
        box(53, 7, 10, 18, 17, 3, birch);
        box(55, 9, 13, 13, 12, 8, wood);
        face(58, 21, 16, 6, 3, paper);
      });
      table(18, 29, 27, 15, wood);
      stack(22, 31, 13, paper);
      stack(30, 31, 13, '#fcefc6');
      lamp(41, 33, 13, wine);
      break;
    }
    case 'design': {
      mirror(() => {
        cabinet(30, 5, 27, 15);
        // A tabletop level blockout with a tower, gate and pennant.
        box(35, 6, 15, 18, 10, 2, teal);
        box(37, 8, 17, 14, 6, 5, birch);
        face(42, 14, 17, 4, 4, darkWood[3]);
        for (const end of [36, 47]) {
          box(end, 8, 17, 5, 7, 9, ivory);
          face(end + 2, 15, 21, 2, 3, '#6c5071');
          box(end - 1, 7, 25, 7, 9, 2, wine);
        }
        face(39, 12, 27, 1, 11, ink);
        face(40, 12, 34, 6, 4, wine[1]);
        face(40, 12, 37, 6, 1, '#ff9370');
      });
      table(19, 11, 42, 21, birch);
      top(28, 14, 13, 26, 15, '#3973a4');
      for (let dx = 0; dx <= 22; dx += 4) top(29 + dx, 15, 13, 0, 13, '#66a4bb');
      for (let dy = 0; dy <= 13; dy += 4) top(29, 15 + dy, 13, 24, 0, '#66a4bb');
      for (const [a, b, w, d] of [[31, 18, 8, 7], [39, 22, 5, 0], [44, 19, 6, 5]]) {
        top(a, b, 13, w, d, paper);
        if (d) top(a + 1, b + 1, 13, w - 2, d - 2, teal[3]);
      }
      box(52, 14, 13, 3, 15, 3, ivory);
      box(25, 15, 13, 3, 14, 2, ivory);
      lamp(22, 16, 13, brass);
      cup(57, 22, 13, teal);
      chair(35, 36, brass, true);
      break;
    }
    case 'art': {
      mirror(() => {
        // The canvas rests on a wide lip between a splayed pair of legs.
        for (const x of [26, 47]) box(x, 17, 0, 3, 3, 16, wood);
        box(36, 7, 0, 3, 3, 23, darkWood);
        box(24, 15, 9, 29, 4, 25, birch);
        display(26, 19, 11, 'landscape', 26, 22);
        box(22, 18, 8, 33, 5, 2, wood);
        box(35, 16, 33, 7, 4, 3, darkWood);
      });
      table(31, 9, 31, 19, wood);
      stack(43, 12, 13, '#ffe29e', 4);
      brushPot(36, 15);
      for (const [i, paint] of [pink, brass, teal].entries()) {
        box(40 + i * 6, 22, 13, 4, 4, 4, paint);
        top(41 + i * 6, 23, 17, 2, 2, paint[3]);
      }
      lamp(56, 13, 13, pink);
      chair(35, 32, pink, true);
      break;
    }

    case 'workbench':
    case 'dev': {
      if (id === 'dev') mirror(() => {
        box(33, 5, 0, 21, 14, 30, coal);
        face(35, 19, 2, 18, 27, ink);
        for (let j = 0; j < 5; j++) {
          const z = 3 + j * 5;
          face(36, 19, z, 16, 4, steel[3]);
          face(36, 19, z + 3, 16, 1, steel[2]);
          for (let x = 0; x < 5; x++) face(37 + 2 * x, 19, z, 1, 3, ink);
          face(48, 19, z + 1, 1, 1, j === 2 ? '#fa7a72' : '#48faee');
          face(50, 19, z + 1, 1, 1, (j + phase) % 3 ? '#a2ee82' : '#505a8e');
        }
        box(35, 7, 30, 14, 7, 3, steel);
        face(37, 10, 33, 1, 5, '#292238');
        face(46, 10, 33, 1, 5, '#292238');
      });
      table(6, 11, 61, 22, birch);
      box(7,14,0,11,17,10,steel);
      face(9,31,2,7,7,ink);
      face(10,31,6,5,1,teal[1]);
      monitor(16, 16, 'code');
      monitor(38, 16, 'code');
      keys(28, 25, 13);
      box(46, 25, 13, 4, 5, 2, ivory);
      cup(56, 28, 13, blue);
      chair(32, 36, blue, true);
      break;
    }
    case 'audio': {
      mirror(() => {
        // An electric piano opposite the mixing desk.
        for (const x of [25, 57]) box(x, 9, 0, 3, 6, 11, coal);
        box(21, 6, 10, 43, 14, 5, coal);
        top(23, 10, 15, 39, 8, ivory[0]);
        for (let i = 0; i < 19; i++) {
          top(24 + 2 * i, 11, 15, 0, 7, steel[1]);
          if (![2, 6].includes(i % 7)) top(24 + 2 * i, 10, 15, 0, 4, ink);
        }
        top(41, 7, 15, 6, 2, '#58ead8');
      });
      table(16, 9, 50, 20, darkWood);
      speaker(18, 10);
      monitor(30, 11, 'music', 22);
      speaker(54, 10);
      box(26, 18, 13, 31, 10, 2, steel);
      for (let i = 0; i < 10; i++) {
        const x = 28 + 3 * i;
        top(x, 21, 15, 0, 5, ink);
        top(x, 21 + (i * 3) % 5, 15, 1, 1, paper);
        top(x, 19, 15, 1, 1, [pink[1], brass[1], teal[1]][i % 3]);
      }
      chair(34, 34, violet, true);
      break;
    }
    case 'copy': {
      mirror(() => {
        shelves(29, 4, 36, 2);
        stack(34, 4, 24, wine[1], 3);
        stack(35, 4, 27, teal[1], 2);
      });
      table(16, 12, 42, 20, wood);
      lamp(21, 18, 13, wine);
      // A steel typewriter, ink ribbon and a page feeding through the roller.
      box(28, 16, 13, 19, 13, 3, coal);
      box(29, 17, 16, 17, 6, 5, teal);
      box(27, 17, 21, 21, 3, 2, coal);
      face(31, 20, 22, 14, 10, '#675573');
      face(32, 20, 22, 12, 9, paper);
      for (let i = 0; i < 3; i++) face(33, 20, 29 - 2 * i, i === 2 ? 5 : 9, 1, steel[2]);
      keys(30, 23, 16);
      stack(49, 14, 13, paper, 6);
      cup(51, 27, 13, wine);
      chair(34, 36, wine, true);
      break;
    }
    case 'testbench':
    case 'qa': {
      if (id === 'qa') mirror(() => arcade(violet, 'game'));
      if (id === 'testbench') {
        table(12, 9, 56, 23, steel);
        box(14,11,13,31,3,18,coal);
        display(16,14,15,'landscape',28,14);
        box(49,12,13,10,11,16,ivory);
        face(51,23,15,2,11,ink);
        face(55,23,16,2,2,teal[1]);
        keys(24,23,13,17);
        cup(60,26,13,wine);
        chair(32,36,teal,true);
        break;
      }
      table(20, 9, 39, 21, birch);
      box(24, 10, 13, 23, 12, 18, ivory);
      face(25, 22, 14, 22, 16, steel[2]);
      display(27, 22, 16, 'game', 18, 13);
      box(48, 13, 13, 9, 12, 5, steel);
      top(50, 17, 18, 5, 1, ink);
      face(54, 25, 15, 2, 1, '#8fff9c');
      motif(37, 27, 14, ['..#########..', '.#aaabbbbbc#.', '#ab#bbbbbgbc#', '#b###bbbrbbc#', '#bb#b###bbbc#', '.###.....###.'],
        { a: ivory[0], b: ivory[1], c: ivory[2], g: teal[2], r: wine[1] });
      chair(34, 36, teal, true);
      break;
    }
    case 'marketing': {
      mirror(() => {
        // Product photoshoot: studio camera on a three-legged tripod.
        top(32, 11, 0, 21, 11, '', true);
        for (let i = 0; i < 18; i++) {
          const spread = Math.floor(i / 2);
          for (const x of [-spread, spread]) {
            layer.rect(X(42, 16) + x, Y(42, 16, 18) + i, 3, 1, col(ink));
            layer.rect(X(42, 16) + x + 1, Y(42, 16, 18) + i, 1, 1, col(steel[1]));
          }
        }
        box(41, 12, 0, 3, 3, 19, coal);
        box(34, 10, 17, 17, 9, 11, coal);
        box(39, 13, 28, 7, 4, 3, steel);
        box(39, 13, 31, 9, 3, 5, ivory);
        box(38, 18, 18, 10, 7, 8, steel);
        face(39, 25, 19, 9, 7, ink);
        face(41, 25, 20, 5, 5, '#326c98');
        face(41, 25, 23, 2, 2, '#91edf4');
        face(36, 19, 25, 2, 1, wine[1]);
      });
      table(18, 11, 43, 20, birch);
      monitor(21, 14, 'chart', 23);
      keys(26, 22, 13);
      box(46, 12, 13, 11, 11, 10, pink);
      box(45, 11, 22, 13, 13, 3, wine);
      face(50, 23, 13, 3, 9, brass[1]);
      top(50, 12, 25, 3, 11, brass[1]);
      cup(51, 28, 13, brass);
      chair(32, 36, pink, true);
      break;
    }
  }
  if (id === 'cafe-active' || id === 'turntable-active') {
    // Keep the rim on the same pixel grid as the counter and rug, excluding shadows.
    layer.outline(col('#fff9ce'));
    layer.outline(col('#fff9ce'));
    layer.outline(col('#ffbd70'));
    layer.outline(col('#482f50'));
  }
  floor.blit(layer, 0, 0);
}

/** Room-local coordinates. Cache each animation phase as a native-resolution pixel sprite. */
export function drawFurniture(ctx: CanvasRenderingContext2D, id: Furnishing, t: number): void {
  const phase = id === 'aquarium' ? 3 - Math.abs(3 - (Math.floor(t * 2) % 6))
    : ['meeting', 'dev', 'audio', 'qa', 'server', 'arcade'].includes(id) ? Math.floor(t * 3) % 4 : 0;
  const image = sprite('iso-furniture-' + id + '-' + phase, 169, id === 'lounge' ? 120 : 100, (pixels) => decorate(pixels, id, phase));
  ctx.drawImage(image, -84, -40);
}
