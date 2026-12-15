import { halfSide, section } from './map';
import { drawIvy } from './ivy';
import { brass, oak, outline as INK, slab, slate, wallPlane, type Paint, type Plane } from './wallPlane';

const SHADE = '#46325446';
const PAPER = '#fff5d8';
const GOLD = '#f6b74e';
const BRASS = '#a25140';
const MINT = '#5defce';
const PINK = '#ff7095';
const BLUE = '#508aba';
const SLATE = '#514969';

function panel(ctx: CanvasRenderingContext2D, left: number, top: number) {
  return wallPlane(ctx, left, section(left).top - top, left < 0 ? -1 : 1);
}

function disc(p: Paint, x: number, y: number, radius: number, color: string) {
  for (let i = -radius; i <= radius; i++) {
    const d = Math.floor(Math.sqrt(radius * radius + radius * 0.4 - i * i));
    p(x + i, y - d, 1, 2 * d + 1, color);
  }
}

// Dots in the hand-drawn motifs leave the layer below visible.
function motif(p: Paint, x: number, y: number, rows: string[], colors: string[], size = 1) {
  rows.forEach((row, v) => {
    for (let u = 0; u < row.length; u++) {
      if (row[u] !== '.') p(x + u * size, y + v * size, size, size, colors[Number(row[u])]);
    }
  });
}

function relief(p: Plane, w: number, h: number, depth: number) {
  const offset = p.slope * Math.ceil(depth / 2);
  p(offset, 3, w, h + 1, '#281e4042');
  p(0, h, w, 2, '#291b4059');
}

function frame(p: Plane, w: number, h: number, face: string, trim = SLATE, depth = 3) {
  relief(p, w, h, depth);
  const wood = trim === PAPER || trim === GOLD || trim === BRASS;
  const [top, , end, edge] = wood ? oak : slate;
  slab(p, 0, 0, w, h, depth, [top, trim, end, edge]);
  p(2, 2, w - 4, h - 4, face);
  p(2, 2, w - 4, 1, '#21162d44');
  p(p.slope === 1 ? 2 : w - 3, 3, 1, h - 5, '#25183329');
  p(1, 1, w - 3, 1, '#fff9e885');
  p(1, h - 2, w - 2, 1, '#30153655');
}

// Layers of blue glass, distant towers and leafy rooftops are shared across
// each bank of windows. The upper panes continue above the reception sign.
function windowView(p: Plane, width: number, panes: number, seed: number) {
  const edge = width - 2;
  p(0, 0, width, 63, INK);
  p(2, 1, width - 4, 60, '#4b83cf');
  for (const [y, color] of [[6, '#549ee3'], [12, '#64b9ef'], [20, '#83d7fe'],
    [27, '#acebff'], [34, '#d7f7ff']] as const) {
    p(2, y, width - 4, 60 - y, color);
  }

  for (let x = 5 + seed * 3; x + 33 <= edge; x += 53) {
    const y = 16 + (x + seed) % 10;
    p(x, y, 24, 2, '#fffdf0');
    p(x + 6, y - 3, 12, 4, '#fffdf0');
    p(x + 9, y - 5, 6, 3, '#fffdf0');
    p(x + 5, y + 2, 23, 1, '#c6f3ff');
    p(x + 28, y - 3, 5, 1, PAPER);
  }

  const skyline = [19, 13, 30, 25, 16, 21, 33, 17, 26, 13, 23];
  for (let x = 2, i = seed; x < edge; x += 8, i++) {
    const h = skyline[i % skyline.length];
    const y = 60 - h;
    p(x, y, Math.min(8, edge - x), h, i % 2 ? '#7ebae3' : '#9dcaef');
    if (h > 27 && x + 7 < edge) {
      p(x + 2, y - 3, 5, 3, '#7ebae3');
      p(x + 4, y - 7, 1, 5, '#649fd2');
    }
  }
  for (let x = 2, i = seed; x < edge; x += 13, i++) {
    const h = skyline[(i * 3) % skyline.length] - 6;
    const w = Math.min(13, edge - x);
    const y = 60 - h;
    p(x, y, w, h, i % 2 ? '#618dd1' : '#5788bb');
    p(x, y, Math.min(w, 4), h, '#77aedf');
    p(x, y, w, 1, '#b7e6ff');
    for (let u = 6; u < w - 1; u += 4) {
      for (let v = y + 3; v < 58; v += 5) p(x + u, v, 2, 2, (u + v + i) % 5 ? '#91d9f9' : '#ffe599');
    }
  }
  for (let x = 6; x < edge - 4; x += 7) {
    const y = 51 + (x + seed) % 5;
    disc(p, x, y + 2, 4, '#27678a');
    disc(p, x, y, 4, '#3c9898');
    disc(p, x - 1, y - 2, 2, '#80c990');
  }

  // Reflected strips of light behind the mullions.
  for (let i = 0; i < panes; i++) {
    const x = Math.round(i * width / panes);
    const y = i % 2 ? 11 : 29;
    for (let j = 0; j < 17; j++) {
      p(x + 19 - j, y + j, 4, 1, '#ffffff40');
      p(x + 22 - j, y + j + 4, 1, 1, '#ffffff5a');
    }
  }
  // The glass sits behind the frames. A shadow under the transom and
  // a narrow return at each post leave the skyline visible between them.
  p(1, 0, width - 2, 5, '#1a264c61');
  p(1, 12, width - 2, 7, '#32467b4a');
  const steel = ['#a1bfdd', '#5a6c97', '#313556', '#e1faff'] as const;
  slab(p, 0, 12, width, 3, 3, steel);
  for (let i = 0; i <= panes; i++) {
    const end = !i || i === panes;
    const w = end ? 5 : 3;
    const x = Math.round(i * (width - w) / panes);
    p(x + p.slope, 2, w, 58, '#28376453');
    slab(p, x, 0, w, 62, end ? 5 : 3, steel);
    p(x + 1, 1, 1, 59, end ? '#b1cee3' : '#829ccc');
    p(x + 1, 15, 1, 8, '#d7f6ff');
    if (end) p(x + 1, 55, 3, 3, '#ecac59');
  }

  p(0, 61, width, 7, '#39203861');
  slab(p, -1, 63, width + 2, 4, 7, oak);
  p(0, 64, width, 1, '#ffdc94');
  p(1, 65, width - 2, 1, '#994145');
}

function clock(p: Plane, trim: string, t: number) {
  disc(p, 7, 12, 9, SHADE);
  disc(p, 4, 4, 8, INK);
  for (let i = 4; i > 0; i--) {
    disc(p, 8 - i, 8 - i, 7, i === 1 ? '#ffdd83' : '#ba6450');
  }
  p(1, -2, 6, 1, '#ffefab');
  disc(p, 8, 8, 8, INK);
  disc(p, 8, 8, 7, trim);
  disc(p, 8, 8, 6, PAPER);
  for (let hour = 0; hour < 12; hour++) {
    const angle = hour * Math.PI / 6;
    p(8 + Math.round(5 * Math.cos(angle)), 8 + Math.round(5 * Math.sin(angle)), 1, 1, SLATE);
  }
  for (let i = 0; i < 4; i++) {
    p(8 + i, 8 - i, 1, 1, INK);
    p(8 - i, 8 - (i >> 1), 1, 1, INK);
    const second = t * Math.PI / 2;
    p(8 + Math.round(i * Math.sin(second)), 8 - Math.round(i * Math.cos(second)), 1, 1, '#d73458');
  }
}

function noticeboard(p: Plane, kind: 'story' | 'plan' | 'testing') {
  const story = kind === 'story';
  frame(p, 47, 23, story ? '#b77452' : '#fff3cf', story ? GOLD : SLATE);
  if (story) {
    for (let i = 0; i < 4; i++) {
      const x = 4 + i * 10;
      const y = i % 2 ? 6 : 4;
      p(x + 1, y + 1, 9, 13, SHADE);
      p(x, y, 9, 13, i === 2 ? '#b4e2eb' : PAPER);
      p(x + 3, y - 1, 3, 2, i % 2 ? GOLD : '#cb3556');
      p(x + 1, y + 3, 5, 1, SLATE);
      for (let j = 0; j < 3; j++) p(x + 1, y + 6 + j * 2, 4 + (j + i) % 4, 1, '#ae9985');
      p(x + 7, y + 11, 2, 2, '#e9b076');
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const x = 4 + i * 14;
      p(x, 4, 11, 2, [BLUE, '#ea8548', '#409464'][i]);
      if (i) p(x - 2, 4, 1, 15, '#d0bbab');
      if (kind === 'testing') {
        for (let j = 0; j < 3; j++) {
          const y = 8 + j * 4;
          p(x + 1, y, 3, 3, '#c6b9ac');
          p(x + 5, y + 1, 5 - (j % 2), 1, '#786982');
          if (i + j < 3) motif(p, x, y - 1, ['...0', '0.0.', '.0..'], ['#218969']);
          else if (i === j) motif(p, x + 1, y, ['0.0', '.0.', '0.0'], ['#cf4a59']);
        }
      } else {
        for (let j = 0; j < 4 - i; j++) {
          const ax = x + (j % 2) * 6;
          const ay = 8 + Math.floor(j / 2) * 6;
          p(ax, ay + 1, 5, 5, SHADE);
          p(ax, ay, 5, 5, [GOLD, '#91d8b7', '#ff99a3', '#9eb9ff'][(j + i) % 4]);
          p(ax + 1, ay + 1, 3, 1, '#67555c88');
        }
      }
    }
  }
  p(29, 20, 5, 1, '#d3435f');
  p(36, 20, 6, 1, BLUE);
}

function bookshelf(p: Plane) {
  // A deep walnut case with a recessed back. Keep the two rows behind
  // their shelf lips, including where the books are stacked horizontally.
  const bindings = ['#449d99', '#d6574e', '#e8b44d', '#6592c6', '#9d71aa', '#ee8568'];
  relief(p, 58, 26, 9);
  slab(p, 0, 0, 58, 26, 9, oak);
  p(2, 1, 54, 23, '#47263f');
  p(2, 2, 3, 21, '#73344a');
  p(56, 1, 1, 23, '#e78f56');
  p(60, -3, 1, 21, '#9d5548');
  for (const [row, y] of [12, 24].entries()) {
    p(3, y - 3, 53, 3, '#ae6449');
    for (let i = 0; i < 13; i++) {
      const x = 4 + 4 * i;
      const color = bindings[(i * 5 + row * 3) % bindings.length];
      if (i === (row ? 2 : 8)) {
        for (let j = 0; j < 3; j++) {
          const left = x + j % 2;
          p(left, y - 3 - j * 2, 10, 2, bindings[(j + row) % bindings.length]);
          p(left + 1, y - 3 - j * 2, 8, 1, PAPER);
        }
        i += 2;
        continue;
      }
      const h = 5 + (i * 3 + row) % 4;
      const top = y - 1 - h;
      p(x + 1, top - 1, 3, h + 1, INK);
      p(x + 1, top - 1, 2, 1, '#ffde9b');
      p(x, top, 3, h, color);
      p(x, top, 1, h, '#ffefbe55');
      p(x, top + 1, 3, 1, i % 3 ? '#ffe8b4' : '#533e57');
      if (h > 6) p(x + 1, y - 4, 1, 2, PAPER);
    }
    p(1, y - 1, 56, 1, '#ffdc91');
    p(1, y, 56, 1, '#af5b41');
    p(2, y + 1, 54, 1, INK);
  }
  slab(p, -1, -1, 60, 3, 9, oak);
  p(0, 0, 58, 1, '#ce7a4d');
  p(7, -6, 18, 1, '#e19a63');
  p(32, -4, 16, 1, '#ffcc80');
}

function chart(p: Plane) {
  frame(p, 34, 22, PAPER);
  p(4, 4, 7, 2, '#b14f55');
  for (let i = 0; i < 4; i++) {
    p(4, 8 + i * 3, 26, 1, '#e6c8b0');
    const h = 4 + i * 2;
    p(6 + i * 6, 18 - h, 4, h, i % 2 ? '#dc6447' : GOLD);
  }
  for (let i = 0; i < 22; i++) {
    const y = 13 - Math.floor(i / 2) + (i > 10 ? 2 : 0);
    p(6 + i, y, 1, 2, '#248479');
  }
  p(24, 4, 5, 1, '#248479');
  p(28, 4, 1, 4, '#248479');
  p(4, 18, 26, 1, INK);
}

function certificate(p: Plane) {
  frame(p, 16, 19, PAPER, '#ad634a');
  p(5, 4, 6, 2, INK);
  p(4, 8, 8, 1, '#bf987d');
  p(4, 10, 5, 1, '#bf987d');
  p(4, 13, 4, 1, '#49436c');
  p(9, 14, 1, 3, '#c53948');
  p(11, 14, 1, 3, '#c53948');
  disc(p, 10, 13, 2, BRASS);
  disc(p, 10, 13, 1, GOLD);
}

function map(p: Plane) {
  frame(p, 41, 22, '#8ec7bc', '#985441');
  motif(p, 3, 3, [
    '...22222.......11.',
    '..2111122....2112.',
    '.21100112...21112.',
    '.2100111222..212..',
    '..211121112...2...',
    '...222210112......',
    '.......21112...22.',
    '........222....2..',
  ], ['#6d985b', '#acc367', '#ffe1a0'], 2);
  for (const [x, y] of [[10, 9], [12, 11], [15, 12], [18, 13], [21, 12], [23, 10], [26, 9]]) {
    p(x, y, 2, 1, '#754251');
  }
  motif(p, 28, 5, ['00..0', '.000.', '..0..', '.000.', '0..00'], ['#c83149']);
  p(6, 14, 1, 5, INK);
  p(4, 16, 5, 1, INK);
  p(6, 16, 1, 1, PAPER);
}

function interview(p: Plane) {
  frame(p, 49, 23, '#fff9e8', '#65677a');
  p(5, 4, 12, 2, '#5387a5');
  p(5, 7, 9, 1, '#93b8bc');
  p(10, 13, 18, 1, SLATE);
  p(28, 7, 1, 11, SLATE);
  for (const y of [7, 17]) {
    p(28, y, 10, 1, SLATE);
    p(34, y - 1, 1, 3, SLATE);
    p(35, y, 1, 1, PAPER);
  }
  for (const [x, y, c] of [[8, 13, '#6ac1cc'], [21, 13, GOLD], [40, 7, '#75bd83'], [40, 17, PINK]] as const) {
    p(x - 3, y - 2, 7, 5, SLATE);
    p(x - 2, y - 1, 5, 3, c);
    p(x - 2, y - 1, 3, 1, PAPER);
  }
  p(13, 21, 6, 1, '#f85c58');
  p(20, 21, 5, 1, BLUE);
  p(32, 20, 7, 2, INK);
}

function poster(p: Plane, subject: 'rocket' | 'flower' | 'sail' | 'mountain' | 'quill') {
  const paper = { rocket: '#514282', flower: '#ffaca7', sail: '#75bad7', mountain: '#ee8769', quill: '#3a385b' };
  frame(p, 19, 23, paper[subject], PAPER);
  if (subject === 'rocket') {
    motif(p, 3, 4, [
      '..........000', '.........0110', '.......011210', '......0112210',
      '.....0111110.', '..000011110..', '.000001110...', '....011100...',
      '...4011000...', '..44000.00...', '..34....00...', '.333....0....',
      '33...........',
    ], ['#f55365', PAPER, '#60c6c2', GOLD, '#ff913c']);
    p(5, 6, 3, 1, PAPER);
    p(6, 5, 1, 3, PAPER);
    p(14, 17, 1, 1, PAPER);
    p(4, 19, 6, 1, '#fb847b');
  } else if (subject === 'flower') {
    p(9, 11, 1, 9, '#21475a');
    motif(p, 4, 14, ['00.......11', '.00.....11.', '..000.111..', '....001....'], ['#18545d', '#478b70']);
    for (const [x, y] of [[6, 7], [12, 7], [6, 11], [12, 11], [9, 5], [9, 12]]) {
      disc(p, x, y, 2, '#d33f65');
    }
    disc(p, 9, 9, 3, '#f45763');
    disc(p, 9, 9, 2, GOLD);
    p(8, 8, 2, 1, PAPER);
  } else if (subject === 'quill') {
    motif(p, 4, 4, [
      '........111', '......11111', '.....111101', '....1110011',
      '...1110011.', '...110011..', '..110011...', '..1001.....',
      '..001......', '.00........', '.0.........', '0..........',
    ], [GOLD, PAPER]);
    p(4, 17, 10, 1, PINK);
    p(4, 19, 6, 1, PAPER);
  } else {
    const sail = subject === 'sail';
    disc(p, 12, 7, 3, '#ffdf87');
    p(2, 14, 15, 7, sail ? '#217399' : '#524272');
    for (let d = 0; d < 8; d++) {
      if (sail) p(9 - (d >> 1), 6 + d, 1 + (d >> 1), 1, PAPER);
      else p(8 - (d >> 1) * 2, 7 + d, 1 + (d >> 1) * 4, 1, d < 3 ? PAPER : '#703960');
    }
    if (sail) {
      p(5, 14, 8, 1, '#a53955');
      p(6, 15, 6, 1, '#792d54');
      p(10, 6, 1, 8, INK);
      p(11, 6, 3, 2, '#ed4751');
    }
    p(4, 17, 6, 1, '#efa48e');
    p(9, 19, 5, 1, '#84c4dc');
  }
}

function lifeMeter(p: Plane, t: number) {
  frame(p, 51, 20, '#342952', '#696492');
  const heart = ['.00.00.', '0110110', '0211110', '0111110', '.01110.', '..010..', '...0...'];
  for (let i = 0; i < 3; i++) {
    const glow = i === 2 && t % 4 > 2;
    motif(p, 3 + 15 * i, 3, heart, [glow ? MINT : '#ff8ea0', glow ? '#23aa95' : '#ed396a', PAPER], 2);
  }
}

function neon(p: Plane, t: number) {
  frame(p, 49, 21, '#352956', '#684898');
  // Controller and a pair of luminous angle brackets.
  motif(p, 13, 4, [
    '..000..000..',
    '.0111001110.',
    '.0121111410.',
    '.0222113110.',
    '011211111110',
    '011000000110',
    '000......000',
  ], [MINT, '#286577', PAPER, PINK, GOLD], 2);
  for (let i = 0; i < 9; i++) {
    const shift = Math.abs(i - 4);
    p(4 + shift, i + 6, 2, 2, PINK);
    p(43 - shift, i + 6, 2, 2, PINK);
  }
  p(23, 10, 3, 1, Math.floor(t) % 2 ? PAPER : GOLD);
}

function record(p: Plane, foil: string) {
  frame(p, 21, 23, '#443654', '#9a715b');
  disc(p, 10, 10, 7, foil);
  disc(p, 10, 10, 6, INK);
  disc(p, 10, 10, 5, SLATE);
  disc(p, 10, 10, 4, INK);
  disc(p, 10, 10, 2, foil);
  p(10, 10, 1, 1, INK);
  p(6, 6, 3, 1, PAPER);
  p(6, 7, 2, 1, PAPER);
  p(13, 13, 2, 1, foil);
  p(6, 19, 9, 1, foil);
}

function equalizer(p: Plane, t: number) {
  frame(p, 45, 20, '#272741', '#584a71');
  for (let i = 0; i < 13; i++) {
    const x = 4 + 3 * i;
    const n = 4 + Math.round(Math.sin(t * Math.PI * 2 + i) + 2 * Math.sin(t * Math.PI + i * 0.63));
    for (let bar = 0; bar < 7; bar++) {
      const color = bar < 3 ? MINT : bar < 5 ? GOLD : PINK;
      p(x, 16 - bar * 2, 2, 1, bar < n ? color : '#463355');
    }
  }
}

function welcome(p: Plane) {
  frame(p, 70, 21, '#66324c', GOLD);
  motif(p, 5, 5, [
    '0...0.000.0...00..0..0...0.000',
    '0...0.0...0..0...0.0.00.00.0..',
    '0.0.0.00..0..0...0.0.0.0.0.00.',
    '0.0.0.0...0..0...0.0.0...0.0..',
    '.0.0..000.00..00..0..0...0.000',
  ], [PAPER], 2);
  p(5, 17, 60, 1, GOLD);
  p(5, 3, 60, 1, '#aa5060');
}

function kanban(p: Plane) {
  frame(p, 64, 26, '#463e60', '#ac704f');
  for (const [i, color] of [GOLD, '#a998ff', MINT].entries()) {
    const x = 4 + 19 * i;
    p(x, 3, 17, 3, color);
    p(x + 2, 4, 7 + i, 1, SLATE);
    if (i) p(x - 2, 3, 1, 20, '#746987');
    for (let j = 0; j < [3, 2, 3][i]; j++) {
      const y = 8 + 5 * j;
      p(x, y, 17, 4, PAPER);
      p(x, y, 2, 4, color);
      p(x + 4, y + 1, 5 + (j + i) % 4, 1, '#9e8185');
      if (i < 2) p(x + 13, y + 1, 2, 2, j === 1 ? BLUE : PINK);
      else motif(p, x + 12, y, ['...0', '0.0.', '.0..'], ['#1f8a72']);
    }
  }
}

function gauges(p: Plane, t: number) {
  frame(p, 55, 22, '#31314c', '#7e81a4');
  for (const [i, color] of [MINT, GOLD, PINK].entries()) {
    const x = 11 + i * 16;
    disc(p, x, 10, 7, INK);
    disc(p, x, 10, 6, color);
    disc(p, x, 10, 5, '#323651');
    const angle = i - 1 + Math.sin(t * Math.PI + i) / 4;
    for (let d = 1; d < 5; d++) {
      p(x + Math.round(Math.sin(angle) * d), 10 - Math.round(Math.cos(angle) * d), 1, 1, PAPER);
    }
    disc(p, x, 10, 1, color);
    p(x - 3, 18, 6, 1, color);
  }
}

// A brass tube light with stepped bands of warm spill against the wall.
function sconce(p: Plane) {
  for (let d = 10; d > 0; d -= 3) {
    p(-d, -d - 4, d * 2 + 1, d * 2 + 9, '#ffc24a19');
  }
  p(-4, -8, 10, 22, '#48153e66');
  slab(p, -4, -10, 9, 21, 4, brass);
  p(-3, -9, 7, 19, BRASS);
  p(-3, -7, 7, 15, GOLD);
  p(-2, -7, 5, 15, '#ffeb8a');
  p(-1, -6, 3, 12, '#ffffe6');
  for (const y of [-9, 8]) {
    p(-2, y, 4, 1, GOLD);
    p(-2, y, 2, 1, PAPER);
  }
}

function launchSign(ctx: CanvasRenderingContext2D) {
  const centre = -406;
  const p = panel(ctx, centre - 48, 62);
  relief(p, 96, 50, 5);
  slab(p, 0, 0, 96, 50, 5, slate);
  p(2, 2, 92, 46, '#2b2549');
  p(4, 4, 88, 42, '#352b50');
  p(5, 5, 86, 40, '#302747');
  p(1, 0, 94, 3, '#555482');
  p(1, 0, 94, 1, '#a7b3e4');
  p(1, 47, 94, 2, '#554261');
  for (const x of [3, 91]) p(x, 3, 2, 44, '#4c4167');

  // The mark stands proud of the wall, keeping its crisp silhouette.
  const top = section(centre).top - 39;
  const emblem: Paint = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(centre + x, top + y, w, h);
  };
  const arrow = [
    '...................11',
    '................11111',
    '..............1111112',
    '............11111112.',
    '..........1111111112.',
    '.........2111111112..',
    '............1111112..',
    '...........1111112...',
    '.......3..11112112...',
    '......43.11112.12....',
    '.....43.11112..12....',
    '....43.11112.........',
    '...43.11112..3.......',
    '.....31112..34.......',
    '....33222..34........',
    '...43323..34.........',
    '..43333..34..........',
    '..4333..34...........',
    '.4333..4.............',
    '.43..................',
    '4....................',
  ];
  motif(emblem, -20, -17, arrow, Array(5).fill('#191630'), 2);
  motif(emblem, -21, -20, arrow, [INK, PAPER, '#ffce88', '#ffb231', '#fe5b46'], 2);
  for (const [x, y, r] of [[-13, -9, 4], [-21, 1, 2], [15, 5, 3], [7, 14, 2]]) {
    emblem(x - r, y, r * 2 + 1, 1, GOLD);
    emblem(x, y - r, 1, r * 2 + 1, GOLD);
    emblem(x - 1, y - 1, 3, 3, '#ffdf59');
    emblem(x, y, 1, 1, PAPER);
  }
  for (const dx of [-37, 37]) sconce(panel(ctx, centre + dx, 38));
}

function cafeSign(p: Plane) {
  frame(p, 64, 24, '#392942', BRASS, 6);
  p(2, 2, 60, 1, GOLD);
  p(2, 21, 60, 1, '#b36243');
  for (const x of [3, 59]) {
    for (const y of [4, 18]) p(x, y, 2, 2, GOLD);
  }
  motif(p, 5, 5, [
    '...1...1.......', '..1...1........', '...1...1.......', '...............',
    '00000000000000.', '02222222220..00', '00000000000..00', '00000000000000.',
    '.000000000.....', '..0000000......', '...............', '111111111111...',
  ], [PAPER, GOLD, BRASS]);
  motif(p, 23, 7, [
    '.000..00..000.000', '0....0..0.0...0..', '0....0000.00..00.',
    '0....0..0.0...0..', '.000.0..0.0...000',
  ], [GOLD], 2);
}

// Small displays clipped to the glass, in the same 2:1 projection as the rails.
export function wallDisplay(c: CanvasRenderingContext2D, x: number, y: number,
  kind: 'chart' | 'interview' | 'equalizer' | 'neon' | 'gauges' | 'quill') {
  const p = wallPlane(c, x, y, 1);
  switch (kind) {
    case 'chart': chart(p); break;
    case 'interview': interview(p); break;
    case 'equalizer': equalizer(p, 0); break;
    case 'quill': poster(p, 'quill'); break;
    case 'neon': neon(p, 0); break;
    case 'gauges': gauges(p, 0); break;
  }
}

// Two thick cutaway walls. The end caps are visible at the open corners,
// while the crown and the wainscot run continuously behind the window bays.
function structure(c: CanvasRenderingContext2D) {
  const edge = 2 * halfSide;
  const corner = section(0).top;
  for (const slope of [-1, 1] as const) {
    const p = wallPlane(c, 0, corner, slope);
    const left = slope === -1;
    const start = left ? -edge : 0;
    const end = left ? -edge : edge - 1;
    slab(p, start, -81, edge, 82, 8, slate);
    p(start + 1, -77, edge - 2, 63, left ? '#efbc87' : '#cea07c');
    p(start + 1, -16, edge - 2, 13, left ? '#ab6351' : '#85505a');
    for (let x = start + 3; x < start + edge - 4; x += 8) {
      p(x, -14, 1, 10, '#4823448c');
      p(x + 1, -14, 1, 10, '#ffc68688');
    }
    slab(p, start, -15, edge, 4, 3, oak);
    slab(p, start, -3, edge, 4, 3, oak);
    p(start, -80, edge, 1, '#a3a6cd');
    p(start, -77, edge, 4, '#36223956');
    p(start, -77, edge, 1, INK);
    // Miter at the back corner of the cap.
    for (let i = 0; i < 8; i++) {
      p(slope * i, -89, 1, 1, INK);
      p(slope * i, -88, 1, 7 - i, slate[0]);
    }
    // A band around each exposed end and small seams along the stone cap.
    for (let d = 1; d < 8; d++) {
      const x = end + slope * d;
      p(x, -80 - d, 1, 80, left ? '#554d7a' : '#393452');
      if (d === 1) p(x, -80 - d, 1, 80, '#696390');
      p(x, -78 - d, 1, 2, '#c98559');
      p(x, -5 - d, 1, 2, '#c98559');
      for (let i = 0; i < edge; i += 48) {
        p(slope * (i + d), -81 - d, 1, 1, '#52547d');
        p(slope * (i + d + 1), -81 - d, 1, 1, '#ced8f7');
      }
    }
  }
}

function pier(p: Plane) {
  p(-1, 0, 10, 78, '#281e4047');
  slab(p, 0, 0, 8, 77, 5, slate);
  p(1, 3, 1, 72, '#9d9bc7');
  p(5, 3, 2, 72, '#3c3557');
  for (const y of [2, 68]) {
    slab(p, -1, y, 10, 6, 5, brass);
    p(0, y + 1, 8, 1, '#ffe192');
  }
}

// The solid wall bays are framed in timber. Their narrow battens sit
// behind the lamps and give the raised signs a surface to cast shadows on.
function woodBay(p: Plane) {
  p(0, 0, 96, 62, '#75434c');
  for (let x = 1; x < 96; x += 8) {
    p(x, 0, 7, 62, p.slope < 0 ? '#d88a5b' : '#be7658');
    p(x, 0, 1, 62, '#ffbe74');
    p(x + 6, 0, 1, 62, '#a4584f');
  }
  slab(p, 13, 1, 70, 61, 3, oak);
  p(15, 2, 66, 58, p.slope < 0 ? '#f5bc7e' : '#dba078');
  p(15, 2, 66, 4, '#73384248');
  p(15, 2, 1, 58, '#ffe097');
  slab(p, 0, 61, 96, 4, 5, oak);
}

export function drawExterior(ctx: CanvasRenderingContext2D) {
  const at = (x: number, top: number) => panel(ctx, x, top);
  structure(ctx);
  for (const [left, width, panes] of [[6, 160, 6], [262, 96, 4], [454, 96, 4]]) {
    windowView(at(-left - width, 76), width, panes, left % 7);
    windowView(at(left, 76), width, panes, left % 5);
  }
  windowView(at(-454, 76), 96, 4, 0);
  for (const x of [-262, 166, 358]) woodBay(at(x, 76));
  for (const x of [-560, -8, 0, 552]) pier(at(x, 77));
  launchSign(ctx);

  cafeSign(at(-246, 68));
  record(at(-239, 39), GOLD);
  clock(at(-208, 36), GOLD, 0);
  kanban(at(182, 70));
  noticeboard(at(182, 39), 'plan');
  certificate(at(231, 37));
  for (const [i, subject] of (['sail', 'flower', 'mountain'] as const).entries()) {
    poster(at(373 + 23 * i, 71), subject);
  }
  bookshelf(at(373, 36));

  for (const x of [-254, -174, 174, 254, 366, 446]) sconce(at(x, 43));
  for (const x of [-537, -468, -338, -148, -19, 20, 149, 281, 474, 533]) {
    drawIvy(ctx, x, section(x).top - 78, 9 + Math.abs(x) % 8);
  }
}
