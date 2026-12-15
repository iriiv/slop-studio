import type { PropId } from '@shared/roles';
import { PixelBuffer, col, mix, shade } from './pixel';

export const SKIN = ['#ffdab3', '#ecaf7b', '#c38259', '#90563f'];
export const HAIR_COLORS = ['#493149', '#9b4f36', '#f2ac45', '#d34842', '#eee6d9', '#9054bd'];
export const INK = col('#291d36');

export interface Look {
  skin: number;
  hair: number;
  hairStyle: number;
  shirt: string;
  pants?: string;
  prop: PropId;
  accent: string;
}

export interface Frames {
  down: HTMLCanvasElement[];
  up: HTMLCanvasElement[];
  right: HTMLCanvasElement[];
  left: HTMLCanvasElement[];
  blink?: HTMLCanvasElement;
}

export const CHAR_W = 18;
export const CHAR_H = 24;
export const FEET_ROW = 22;

type Dir = 'down' | 'up' | 'side';
type Frame = 0 | 1 | 2;

function palette(look: Look): Record<string, number> {
  const skin = SKIN[look.skin % SKIN.length];
  const hair = look.prop === 'ribbon' ? '#774047' : HAIR_COLORS[look.hair % HAIR_COLORS.length];
  const coat = look.shirt;
  const pants = look.pants ?? '#4a4768';
  return {
    '#': INK, w: col('#fffbe7'), i: col('#18122a'), m: col('#723544'), b: col('#6c4051'),
    s: col(skin), S: col(mix(skin, '#6a263c', 0.32)), l: col(mix(skin, '#fff6d7', 0.33)),
    r: col(mix(skin, '#ff5e6b', 0.47)),
    h: col(hair), H: col(mix(hair, '#271632', 0.48)), j: col(mix(hair, '#ffdb9c', 0.4)),
    t: col(coat), u: col(mix(coat, '#351936', 0.45)), f: col(mix(coat, '#fff6d5', 0.42)),
    p: col(pants), P: col(mix(pants, '#251c39', 0.55)),
    a: col(look.accent), A: col(mix(look.accent, '#ffe2aa', 0.55)), d: col(mix(look.accent, '#2e163b', 0.52)),
    y: col('#ffda50'), g: col('#ce7435'), e: col('#48dfd6'), v: col('#a9cff3'), x: col('#ff4861'),
  };
}

// Front hair silhouettes: swept fringe, long bob, curls, and a tied-up bun.
const fringe = [
  [
    '....hhh...hh..',
    '..hhjjhhhhhh..',
    '.hhjhhhjjhhhh.',
    '.hjhhhhhhhHhH.',
    'hhhhhHHhhH.HHH',
    'hhhH...HH...HH',
    '.hH..........H',
  ],
  [
    '.....hhhh.....',
    '...hhjjjjhh...',
    '..hjjhhhhhhh..',
    '.hjhhhhhhhhhH.',
    '.hhhhhH.hhhHH.',
    '.hhHH....HHHH.',
    '.hh........HH.',
  ],
  [
    '...hhh..hhh...',
    '.hhjjhhhjjhh..',
    'hhjhhhjhhhhhh.',
    'hhhhhHhhhHhhHH',
    '.hhHH.HHH.HHH.',
    'hhH..........H',
    '.H...........H',
  ],
  [
    '.......hhh....',
    '....hhhhhhh...',
    '..hhjjjhhhhhh.',
    '.hhjjhhhhhhhH.',
    '.hjhhhhhhhHHH.',
    '.hhhhhHHH..HH.',
    '.hHH........H.',
  ],
];

function makeFrames(look: Look): Frames {
  const colors = palette(look);
  const style = look.hairStyle % fringe.length;
  const render = (dir: Dir, frame: Frame, mirror: boolean, blink = false): HTMLCanvasElement => {
    const buf = new PixelBuffer(CHAR_W, CHAR_H);
    const put = (x: number, y: number, ...rows: string[]) => {
      rows.forEach((row, dy) => {
        for (let dx = 0; dx < row.length; dx++) {
          if (row[dx] !== '.') buf.set(x + dx, y + dy, colors[row[dx]]);
        }
      });
    };
    const side = dir === 'side';
    const up = dir === 'up';
    const step = frame === 1 ? -1 : frame === 2 ? 1 : 0;
    const bob = frame === 1 ? 1 : 0;

    // Short trousers, contrasting cuffs and the turned-out toes of the sneakers.
    if (side) {
      if (frame === 1) {
        put(4, 17, '..PPPPpP..', '.PPP#pppP.', 'PPP..#ppP.', 'bbb...###.', '#vvb..bwwb');
      } else if (frame === 2) {
        put(4, 17, '..PPppP..', '.bPPppP..', '.bPPppP..', '..v.###..', '....bwwb.');
      } else {
        put(5, 17, '.PPppP..', '.PPppP..', '.PPppP..', '.##w##..', '.bbbwwb.');
      }
    } else {
      put(5, 17, 'pppPPppP', 'pppP#ppP');
      for (const right of [false, true]) {
        const raised = step === (right ? 1 : -1);
        const x = right ? 10 : 5;
        put(x, raised ? 18 : 19, 'ppP', '##P');
        put(x - (right ? 0 : 1), raised ? 20 : 21, up ? 'bPPb' : 'bwwb');
      }
    }
    const torsoY = 12 + bob;
    if (side) {
      put(5, torsoY, '.uuuuuu.', 'uftttftu', 'uftttttu', 'uttttftu', '.uuuuuu.', '.PPPPPP.');
      put(6 - 2 * step, torsoY + 1, '.fft.', 'ftttu', 'ttttu', 'uutu.', '.lsS.');
    } else {
      put(4, torsoY, '.uuuuuuuu.', 'uftttttttu', 'uftttttttu', 'utttttttuu', '.utttttuu.', '.PPPPPPP..');
      if (!up) {
        if (look.prop === 'tie') put(6, torsoY, 'wwwww', 'wavad', '.wadw', '.wadw', '..a..');
        else if (look.prop === 'ribbon') put(6, torsoY + 1, 'fwwwwf', 'twAdwt', '.fwwf.', '..ad..');
        else if (style % 2) put(6, torsoY + 1, 'fwwwf', 'wftfw', 'ftutu', '.ttt.');
        else put(7, torsoY + 1, 'wwww', '.ww.', '.u..', '.f..');
        if (look.prop === 'cap' || look.prop === 'headset') put(10, torsoY + 3, 'ff', 'wt');
      } else put(6, torsoY + 1, 'uffffu', '.tttt.');
      for (const sign of [-1, 1]) {
        const lift = sign * step;
        const x = sign < 0 ? 3 : 12;
        put(x, torsoY + 1, sign < 0 ? 'ftu' : 'ttu', 'ttu', 'ttu');
        put(x, 15 + lift, 'uuf', 'lsS', '.S.');
      }
      if (look.prop === 'clipboard' && !up) {
        put(9, 13, 'bg##gb', 'bwwwwb', 'bvvvwb', 'bwwwwb', 'bvvwwb', 'bggggb');
        put(13, 16 - step, 'sS', 'Ss');
      }
    }

    const y = 1 + bob;
    if (style === 3) put(side ? 2 : 4, y, '.jhh.', 'jhhhH', 'hhhhH', '.hHH.');
    if (up) {
      put(3, y + 1, '...hhhhh....', '.hjhhhhhhh..', 'hjjhhhhhhhhH', 'hhhhhhhhhhhH', 'hhhhhhhhhhhH',
        'hhhhhhhhhhhH', 'hhhhhHhhhhHH', 'HhhhhhHhhHHH', '.HhhHHHhhHH.', '..HHHhHHHH..', '....HSSS....');
      if (style === 1) put(3, y + 8, 'hhhhhhhhhHHH', 'hhhhhhhhHHHH', 'HhhHhhhHhhHH', 'HHhHHhHHhHHH', '.H.HH..HH.H.');
      if (style === 2) put(2, y + 4, '.hh.........h.', 'hh..........hH', '.HH........HH.', 'hh..........hH');
      if (style === 3) put(6, y + 3, '.jhh.', 'jhhhH', 'hhhhh', '.hhhH', '.HHH.', '.fff.', '.hhhH', 'hhhhh', 'HhhhH', '.HHH.');
    } else if (side) {
      put(3, y + 1, '...hhhhh....', '.hhjjhhhhh..', 'hhjhhhhhhhh.', 'hhhhhhhhhHHH', 'hhhhhhHssssS',
        'hhhhHsssllls', 'HhhHssSsswiS', 'HhhHsrSssiisS', '.HhHHssrsiis.', '..HHHSssssmS', '.....#SSSSS.');
      if (style === 1) put(2, y + 5, '.hhhhhH', '.hhhhH.', '.hhhhH.', 'hhhhhH.', 'hhhhhhH', 'HhhhhhH', '.HHhHH.');
      if (style === 2) put(2, y + 1, '...hh..hh...', '.hhjjhhjjhh.', 'hhjhhhhhhhhH', 'hhhhhHhhHhhH', '.hhHH.HH..H.');
      if (style === 3) put(2, y + 4, 'hhH', 'HHH', '.f.', 'hhH', 'hhh', 'HhH', '.H.');
    } else {
      put(3, y + 3, '..hhhhhhhhh.', '.hSSSSSSSSSH', 'hhsssssssssH', 'hHslssssslsH', 'hSswissswisH',
        'slsiisssiisS', 'SssiisssiisS', '.SrrssmssrrS', '..SSssssssS.', '....#SSSS#..');
      put(2, y, ...fringe[style]);
      if (style === 1) {
        put(2, y + 6, '.hh', '.hh', 'hhh', 'hhh', 'Hhh', 'HHH', '.H.');
        put(14, y + 6, 'h.', 'h.', 'hH', 'hH', 'hH', 'HH', 'H.');
      }
    }

    // Keep stray locks below the silhouettes of opaque hats.
    if (look.prop === 'beret' || look.prop === 'cap' || look.prop === 'hardhat') {
      buf.rect(1, y, 16, 2, 0);
    }
    switch (look.prop) {
      case 'headset':
        put(2, y, '....AAAAAA....', '..##aaaaaa##..', '.#a........a#.', '.a..........a.', '.a..........a.');
        for (const x of side ? [5] : [1, 14]) put(x, y + 5, '.a.', 'Aa#', 'Ae#', 'Aa#', '.#.');
        if (side) put(7, y + 9, '#.....', '.####a');
        break;
      case 'beret':
        put(2, y, '....d.........', '..aAAaaaaa....', '.aAAaaaaaaaad.', 'aAaaaaaaaaaaad', '.adddddddddd..');
        break;
      case 'cap':
      case 'hardhat': {
        const helmet = look.prop === 'hardhat';
        put(2, y, '.....aaaa.....', '...aAAAAaaa...', '..aAAaaaaaad..', '.aAAaaaaaaaad.', '.aAaaaaaaaadd.');
        if (helmet) put(6, y + 1, '.Ay.Ay', '.Ay.Ay', '.Aa.Aa', '.Aa.Aa');
        else if (!up) put(side ? 11 : 8, y + 2, 'ww', 'wA');
        if (side) put(9, y + 4, 'Aaaaaaaa', '.dddddd.');
        else put(2, y + 4, 'aAaaaaaaaaaaad', '.dddddddddddd.');
        break;
      }
      case 'glasses':
        if (dir === 'down') {
          for (const x of [5, 10]) put(x, y + 6, '####', '#ii#', '#wi#', '#iv#', '.##.');
          put(9, y + 7, '#');
        }
        if (side) put(8, y + 6, '...####', '####ii#', '...#wi#', '...#iv#', '....##.');
        break;
      case 'ribbon':
        if (up) put(7, y + 8, 'AaAd');
        else if (side) put(2, y + 6, 'Aad');
        else {
          // A high ponytail and a few loose locks frame the face.
          put(1, y + 1, '..hhH', '.jhH#', 'jhh#a', 'hh#Aa', 'hh#dH', 'hH#hH', 'jh#hH',
            'hh#H.', 'hHH#a', 'hH#..', 'hH#..', 'H#...', 'H....');
          put(14, y + 5, 'hH', 'hhH', 'hhH', 'hhH', 'HhH', 'aH.', '.H.');
          if (blink) put(6, y + 7, 'ss...ss', 'ii...ii', 'ss...ss');
        }
        break;
    }
    const final = mirror ? buf.mirror() : buf;
    final.outline(INK);
    return final.toCanvas();
  };
  const set = (dir: Dir, mirror = false) => [render(dir, 0, mirror), render(dir, 1, mirror), render(dir, 2, mirror)];
  const frames: Frames = { down: set('down'), up: set('up'), right: set('side'), left: set('side', true) };
  if (look.prop === 'ribbon') frames.blink = render('down', 0, false, true);
  return frames;
}

const cache = new Map<string, Frames>();

const lookKey = (look: Look) =>
  `${look.skin}|${look.hair}|${look.hairStyle}|${look.shirt}|${look.pants ?? ''}|${look.prop}|${look.accent}`;

export function framesFor(look: Look): Frames {
  const key = lookKey(look);
  let frames = cache.get(key);
  if (!frames) {
    frames = makeFrames(look);
    cache.set(key, frames);
  }
  return frames;
}

export function receptionistBlink(look: Look): HTMLCanvasElement {
  const frames = framesFor(look);
  return frames.blink ?? frames.down[0];
}

/** Портрет: голова и плечи на клетчатом фоне цвета отдела. */
export function portraitDataUrl(look: Look, background: string): string {
  const key = `${lookKey(look)}|${background}`;
  const hit = portraits.get(key);
  if (hit) return hit;
  const scale = 6;
  const rows = 15;
  const canvas = document.createElement('canvas');
  canvas.width = CHAR_W * scale;
  canvas.height = rows * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = shade(background, 0.88);
  for (let y = 0; y < rows; y += 3) {
    for (let x = (y / 3) % 2 ? 3 : 0; x < CHAR_W; x += 6) ctx.fillRect(x * scale, y * scale, 3 * scale, 3 * scale);
  }
  ctx.drawImage(framesFor(look).down[0]!, 0, 0, CHAR_W, rows, 0, 0, CHAR_W * scale, rows * scale);
  const url = canvas.toDataURL();
  portraits.set(key, url);
  return url;
}

const portraits = new Map<string, string>();
