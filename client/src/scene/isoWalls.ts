const INK = '#292238';
const SHADE = '#46325446';
const PAPER = '#fff5d8';
const GOLD = '#f6b74e';
const BRASS = '#a25140';
const MINT = '#5defce';
const PINK = '#ff7095';
const BLUE = '#508aba';
const SLATE = '#514969';

// The long back wall meets two short diagonal returns.
export function wallRise(x: number) { return Math.max(0, Math.abs(x) - 548) >> 1; }
type Paint = (x: number, y: number, width: number, height: number, color: string) => void;

function panel(ctx: CanvasRenderingContext2D, left: number, top = 33): Paint {
  return (x, y, width, height, color) => {
    ctx.fillStyle = color;
    for (let u = left + x; u < left + x + width; u++) {
      ctx.fillRect(u, wallRise(u) - top + y, 1, height);
    }
  };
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

function frame(p: Paint, w: number, h: number, face: string, trim = SLATE) {
  p(1, 2, w, h, SHADE);
  p(0, 0, w, h, INK);
  p(1, 1, w - 2, h - 2, trim);
  p(2, 2, w - 4, h - 4, face);
  p(1, 1, w - 3, 1, '#fff9e858');
  p(1, h - 2, w - 2, 1, '#30153655');
}

function windowView(p: Paint, w: number, view: 'night' | 'sunset' | 'park', t: number) {
  const night = view === 'night';
  const park = view === 'park';
  const sky = park ? '#63beeb' : night ? '#393b82' : '#b277ad';
  const rim = view === 'sunset' ? '#bd7048' : '#585677';
  frame(p, w, 24, sky, rim);
  p(2, 7, w - 4, 5, park ? '#80dcf4' : night ? '#67579b' : '#fb8e91');
  p(2, 11, w - 4, 11, park ? '#c9efec' : night ? '#a05da1' : '#ffc687');
  const sun = Math.floor(w * 0.27);
  disc(p, sun, 8, 4, night ? '#c6dcff' : '#ffdc72');
  disc(p, sun, 8, 3, PAPER);
  if (night) {
    disc(p, sun + 2, 7, 3, sky);
    for (let i = 0; i < 8; i++) {
      const x = 3 + (i * 11) % (w - 7);
      const y = 3 + (i * 5) % 7;
      if (Math.abs(x - sun) > 5) p(x, y, 1, 1, '#e0e0ff');
    }
  } else {
    const cloud = w - 18;
    p(cloud, 7, 13, 2, PAPER);
    p(cloud + 3, 5, 6, 2, PAPER);
    p(cloud + 10, 6, 2, 1, PAPER);
    p(3, 10, 7, 1, PAPER);
  }
  if (park) {
    // Two mountain ridges, a strip of water and darker trees close to the glass.
    for (let x = 2; x < w - 2; x++) {
      const peak = Math.abs((x + 4) % 20 - 10);
      const y = 9 + Math.floor(peak * 0.7);
      p(x, y, 1, 19 - y, peak <= 2 ? '#f2f7ee' : '#6aa2c8');
      if (peak <= 2) p(x, y + 2, 1, 16 - y, '#6aa2c8');
      const hill = 14 + Math.floor(Math.abs(x % 16 - 8) / 2);
      p(x, hill, 1, 20 - hill, '#4ea690');
    }
    p(2, 18, w - 4, 4, '#77d3d5');
    p(sun - 3, 19, 5, 1, '#d2f7ef');
    p(sun + 1, 21, 6, 1, '#d2f7ef');
    for (const x of [5, 9, w - 12, w - 6]) {
      const y = x === 5 || x === w - 6 ? 12 : 15;
      for (let d = 0; d < 3; d++) {
        p(x - d, y + d * 2, 2 * d + 1, 22 - y - d * 2, '#266069');
        p(x - d, y + d * 2, 1, 2, '#85bd66');
      }
    }
  } else {
    const towers = [8, 11, 6, 8, 15, 10, 7, 12, 8, 6, 9];
    for (let x = 2, i = 0; x < w - 2; x += 6, i++) {
      const h = towers[i % towers.length];
      const width = Math.min(6, w - x - 2);
      const y = 22 - h;
      if (h > 11) {
        p(x + 2, y - 3, 1, 3, SLATE);
        p(x + 2, y - 3, 1, 1, Math.floor(t) % 2 ? PINK : PAPER);
      }
      p(x, y, width, h, i % 2 ? '#62548a' : '#42446e');
      p(x, y, 1, h, night ? '#7761af' : '#eb8983');
      for (let v = y + 2; v <= 20; v += 3) {
        for (let u = 1; u < width; u += 2) {
          p(x + u, v, 1, 1, (u + v + i) % 4 < 2 ? '#ffdb76' : '#a4baf1');
        }
      }
    }
  }
  // Reflections and the pair of recessed mullions sit in front of the landscape.
  for (let d = 0; d < 7; d++) p(w - 11 - d, 3 + d, 3, 1, '#ffffff38');
  for (const x of [Math.floor(w / 3), Math.floor(w * 2 / 3)]) {
    p(x, 2, 2, 20, INK);
    p(x + 1, 2, 1, 20, '#ccac92');
  }
  p(2, 2, w - 4, 1, '#28294266');
  p(-1, 22, w + 2, 3, INK);
  p(0, 22, w, 1, '#fff4c8');
  p(0, 23, w, 1, rim);
  p(1, 25, w, 1, SHADE);
}

function clock(p: Paint, trim: string, t: number) {
  disc(p, 9, 10, 8, SHADE);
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

function noticeboard(p: Paint, kind: 'story' | 'plan' | 'testing') {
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

function royalBanner(p: Paint) {
  for (let x = 0; x < 25; x++) {
    const h = 21 + Math.floor((12 - Math.abs(x - 12)) / 3);
    p(x + 1, 2, 1, h, SHADE);
    p(x, 0, 1, h, INK);
    if (x > 0 && x < 24) p(x, 1, 1, h - 2, x === 2 || x === 22 ? GOLD : '#9e3a57');
    if (x > 2 && x < 22) p(x, 3, 1, h - 6, '#612b54');
  }
  p(-2, 0, 29, 3, INK);
  p(-1, 1, 27, 1, GOLD);
  motif(p, 5, 5, [
    '.......1.......',
    '......121......',
    '1......2......1',
    '12....222....21',
    '.122.22122.221.',
    '.1222211122221.',
    '..22222222222..',
    '..21223232212..',
    '..33333333333..',
    '..11122222222..',
    '..22222222333..',
  ], [INK, PAPER, GOLD, BRASS]);
  p(11, 18, 3, 2, GOLD);
}

function bookshelf(p: Paint) {
  frame(p, 57, 25, '#473041', '#ad6448');
  const bindings = ['#789eba', '#c65c52', '#eed08b', '#609581', '#796390', '#ed9950'];
  for (const y of [11, 22]) {
    let i = y;
    for (let x = 3; x < 53; x += 4) {
      const h = 6 + (i * 7 + y) % 4;
      p(x, y - h, 3, h, bindings[i % 6]);
      p(x, y - h, 1, h, '#ffefbe40');
      p(x, y - h + 1, 3, 1, i % 3 ? '#ffe8b4' : '#533e57');
      if (i % 3 === 0) p(x + 1, y - 3, 1, 2, PAPER);
      i++;
    }
    p(2, y, 53, 1, '#edb574');
    p(2, y + 1, 53, 1, '#87443d');
  }
}

function chart(p: Paint) {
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

function certificate(p: Paint) {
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

function map(p: Paint) {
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

function interview(p: Paint) {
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

function poster(p: Paint, subject: 'rocket' | 'flower' | 'sail' | 'mountain' | 'quill') {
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

function lifeMeter(p: Paint, t: number) {
  frame(p, 51, 20, '#342952', '#696492');
  const heart = ['.00.00.', '0110110', '0211110', '0111110', '.01110.', '..010..', '...0...'];
  for (let i = 0; i < 3; i++) {
    const glow = i === 2 && t % 4 > 2;
    motif(p, 3 + 15 * i, 3, heart, [glow ? MINT : '#ff8ea0', glow ? '#23aa95' : '#ed396a', PAPER], 2);
  }
}

function neon(p: Paint, t: number) {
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

function record(p: Paint, foil: string) {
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

function equalizer(p: Paint, t: number) {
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

function welcome(p: Paint) {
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

function kanban(p: Paint) {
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

function gauges(p: Paint, t: number) {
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

function launchSign(ctx: CanvasRenderingContext2D) {
  const p: Paint = (x,y,w,h,color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x-615, y-74, w, h);
  };
  frame(p, 114, 68, '#302740', BRASS);
  for (let x=4; x<111; x+=5) p(x,3,1,62,'#39304b');
  p(3,3,108,1,GOLD);
  p(3,64,108,1,GOLD);
  motif(p,29,6,[
    '.................1',
    '..............1111',
    '...........111111.',
    '........111111111.',
    '......1111111111..',
    '.......111111111..',
    '.........111111...',
    '.....33.1111111...',
    '...333.111..11....',
    '.3332.111...11....',
    '...2.111.3..1.....',
    '..32111.33........',
    '.33222.33.........',
    '33212333..........',
    '.32233............',
    '3223..............',
    '33................',
  ],[INK,PAPER,'#ffb631','#ff604b'],3);
  for (const [x,y] of [[22,29],[37,13],[89,46],[75,55],[92,17]]) {
    p(x-3,y,7,1,GOLD); p(x,y-4,1,9,GOLD); p(x-1,y-1,3,3,PAPER);
  }
}
export function drawExterior(ctx: CanvasRenderingContext2D) {
  const at = (x: number, top = 44) => panel(ctx, x, top);
  windowView(at(-644), 37, 'park', 0);
  windowView(at(-493), 49, 'park', 0);
  launchSign(ctx);
  windowView(at(-406), 60, 'park', 0);
  poster(at(-335, 40), 'sail');
  poster(at(-307, 46), 'flower');
  poster(at(-279, 40), 'mountain');
  windowView(at(-247), 68, 'park', 0);
  noticeboard(at(-165, 42), 'plan');
  clock(at(-110, 40), GOLD, 0);
  windowView(at(-84), 72, 'park', 0);
  windowView(at(12), 70, 'park', 0);
  neon(at(96, 43), 0);
  gauges(at(157, 44), 0);
  windowView(at(226), 66, 'park', 0);
  lifeMeter(at(303, 42), 0);
  noticeboard(at(364), 'testing');
  windowView(at(440), 84, 'sunset', 0);
  record(at(540), GOLD);
  windowView(at(578), 63, 'sunset', 0);
  // Little brass wall lights between the frames and trails of hanging ivy.
  for (const x of [-342, -254, -91, 89, 219, 358]) {
    const p = at(x - 3, 39);
    p(-2, -2, 11, 14, '#ffce632e');
    p(2, 1, 3, 13, INK);
    p(0, 2, 7, 9, BRASS);
    p(1, 1, 5, 10, GOLD);
    p(1, 3, 5, 6, '#ffe88e');
    p(2, 3, 2, 5, PAPER);
    p(1, 11, 5, 1, INK);
  }
  for (const x of [-173, 1, 297]) {
    const p = at(x, 51);
    for (let i = 0; i < 13; i++) {
      const n = Math.round(1.5 * Math.sin(i / 2));
      const side = i % 2 ? 1 : -1;
      p(n, 2 * i, 1, 3, '#264b40');
      p(n + (side < 0 ? -4 : 1), 2 * i, 4, 3, '#28634b');
      p(n + (side < 0 ? -3 : 1), 2 * i, 3, 2, i % 3 ? '#61a34b' : '#a8ce58');
    }
  }
}
