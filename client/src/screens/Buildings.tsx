import { useEffect, useRef } from 'react';
import { noise } from '../pixel/pixel';

const ink = '#29284f';
const plum = '#504577';
const lavender = '#a48bee';
const gold = '#ffc750';
const cream = '#fff3cd';

function brushes(ctx: CanvasRenderingContext2D) {
  function box(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function frame(x: number, y: number, w: number, h: number, color: string, border = ink) {
    box(x, y, w, h, border);
    box(x + 1, y + 1, w - 2, h - 2, color);
  }

  function oval(x: number, y: number, rx: number, ry: number, color: string) {
    for (let j = -ry; j <= ry; j++) {
      const r = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.35)) ** 2));
      box(x - r, y + j, 2 * r + 1, 1, color);
    }
  }

  function cloud(x: number, y: number, size: number) {
    for (const offset of [2, 0]) {
      const color = offset ? '#b5e2f8' : '#fffef1';
      oval(x, y + offset - size, size + 2, size, color);
      oval(x - size - 2, y + offset - 3, 7, 3, color);
      oval(x + size + 3, y + offset - 4, 7, 4, color);
      box(x - size - 14, y + offset - 1, size * 2 + 30, 2, color);
    }
    box(x + size + 18, y, 4, 1, '#fffef1');
  }

  function foliage(x: number, y: number, r: number) {
    oval(x, y, r + 1, r + 1, '#264863');
    oval(x, y, r, r, '#277471');
    oval(x - 1, y - 2, r - 1, r - 2, '#51ae68');
    oval(x - 1, y - Math.floor(r / 2), r - 2, Math.max(1, Math.floor(r / 2) - 1), '#91d45e');
    for (let j = 0; j < r * 2; j++) {
      const a = Math.floor(noise(x, y, j) * r * 1.6 - r * 0.8);
      const b = Math.floor(noise(x + 3, y, j) * r - r / 2);
      box(x + a, y + b, 2, 1, b > 0 ? '#277c64' : '#cdea6c');
    }
  }

  function tree(x: number, y: number, h: number) {
    oval(x, y, 11, 2, '#50875e');
    frame(x - 3, y - h + 7, 7, h - 6, '#aa6352');
    box(x - 1, y - 15, 2, 14, '#e99d62');
    for (let j = 0; j < 8; j++) {
      box(x - j - 1, y - 9 - j, 3, 2, ink);
      box(x + j - 1, y - 6 - j, 3, 2, ink);
    }
    foliage(x + 1, y - h + 8, 13);
    foliage(x + 9, y - h + 7, 9);
    foliage(x - 8, y - h + 6, 10);
    foliage(x, y - h - 3, 11);
  }
  return { box, frame, oval, cloud, tree, foliage };
}

// The skyline stays low on the left to keep the HTML title and controls legible.
function drawStreet(ctx: CanvasRenderingContext2D) {
  const { box, frame, oval, cloud, tree, foliage } = brushes(ctx);
  for (let y = 0; y < 100; y++) {
    const k = Math.floor(y / 5);
    box(0, y, 400, 1, `rgb(${132 + 6 * k} ${208 + 2 * k} 255)`);
  }
  cloud(5, 17, 7);
  cloud(122, 10, 7);
  cloud(174, 51, 9);
  cloud(204, 32, 12);
  cloud(363, 24, 8);
  cloud(392, 45, 14);
  for (const [x, y] of [[165, 20], [172, 17], [211, 11], [378, 33]] as const) {
    box(x, y, 2, 1, '#4774a8'); box(x + 2, y + 1, 1, 1, '#4774a8'); box(x + 3, y, 2, 1, '#4774a8');
  }
  for (let x = 0; x < 400; x += 7) {
    const h = 6 + Math.floor(noise(x, 3, 7) * (x < 145 ? 8 : 36));
    box(x, 91 - h, 10, h, '#91c7e3');
    box(x + 6, 91 - h, 4, h, '#7ab3db');
    box(x + 2, 89 - h, 5, 2, '#91c7e3');
    for (let y = 94 - h; y < 89; y += 4) box(x + 2, y, 3, 2, '#b2dff0');
  }
  for (let x = 0; x < 410; x += 16) {
    oval(x, 90, 18, 5 + Math.floor(noise(x, 6, 5) * 7), '#61b7ac');
  }

  box(0, 90, 400, 26, '#aad964');
  box(0, 99, 400, 17, '#77bc64');
  box(0, 108, 400, 8, '#e2997d');
  box(0, 108, 400, 1, '#8d5962');
  box(0, 109, 400, 4, '#ffdfab');
  box(0, 113, 400, 1, '#fff1cb');
  box(0, 115, 400, 1, plum);
  for (let x = 0; x < 400; x += 18) box(x, 109, 1, 6, '#b67971');
  for (let x = 0; x < 410; x += 6) foliage(x, 92, 4 + Math.floor(noise(x, 2, 1) * 4));
  for (let x = 98; x < 401; x += 6) {
    frame(x, 87, 5, 13, '#f9ba82', '#994f54');
    box(x + 1, 88, 1, 11, cream);
  }
  frame(98, 91, 302, 4, '#e5956c', '#994f54');
  tree(387, 101, 33); tree(352, 98, 44); tree(202, 99, 37);
  for (const x of [190, 209, 362, 373, 393, 400]) foliage(x, 99, 6);
  for (let x = 0; x < 400; x += 3) {
    const y = 99 + Math.floor(noise(x, 82, 2) * 7);
    box(x, y, 2, 1, '#559a5e');
    if (noise(x, 2, 8) > 0.65) {
      box(x + 1, y - 3, 1, 3, '#3c9161');
      box(x, y - 4, 3, 2, x % 2 ? '#fff' : '#ff805d');
      box(x + 1, y - 4, 1, 1, '#ffcc45');
    }
  }
  for (const x of [0, 8, 14, 22, 31, 42, 52, 159, 168, 176]) {
    foliage(x, 105, 4 + Math.floor(noise(x, 4, 6) * 6));
  }
  tree(176, 104, 28);
  drawOffice(ctx);
}

function drawOffice(ctx: CanvasRenderingContext2D) {
  const { box, frame, oval, foliage } = brushes(ctx);
  // Antenna, pennant, roof tanks and parapet.
  frame(318, 6, 3, 39, cream);
  box(317, 4, 5, 4, ink); box(318, 4, 3, 3, gold);
  for (let i = 0; i < 18; i++) {
    const y = 9 + Math.round(Math.sin(i / 3));
    box(321 + i, y, 1, 11, ink);
    box(321 + i, y + 1, 1, 9, i > 11 ? '#de475b' : '#ff6c56');
    if (i < 10) box(321 + i, y + 2, 1, 1, '#ffb97c');
  }
  frame(235, 26, 3, 20, '#afaed5');
  for (let i = 0; i < 3; i++) box(228 + i, 24 + 4 * i, 17 - 2 * i, 1, ink);
  frame(225, 36, 24, 9, '#8981b0');
  frame(307, 32, 20, 12, '#bcb2dc');
  for (let i = 0; i < 4; i++) box(310, 35 + 2 * i, 11, 1, plum);
  box(215, 101, 131, 4, '#428768');
  frame(218, 44, 122, 60, '#fcba84');
  box(219, 45, 120, 29, '#ffdd9f');
  box(316, 44, 23, 59, '#d98075');
  for (let j = 0; j < 125; j++) {
    const x = Math.floor(noise(j, 2, 9) * 115) + 219;
    const y = Math.floor(noise(j, 4, 1) * 54) + 47;
    box(x, y, 4, 1, x < 316 ? '#ed976d' : '#bd676c');
  }
  for (const y of [42, 70, 99]) {
    frame(215, y, 128, 6, plum);
    box(216, y + 1, 126, 2, lavender);
    box(216, y + 1, 101, 1, '#ede2ff');
    box(318, y + 1, 24, 2, '#7957bb');
    if (y < 99) box(219, y + 6, 120, 2, '#c8756b');
  }
  for (const x of [219, 313, 336]) {
    box(x, 50, 3, 20, x === 219 ? cream : '#f6af76');
    box(x, 78, 3, 21, x === 219 ? cream : '#f6af76');
  }

  function windows(x: number, y: number, n: number, w: number) {
    frame(x - 1, y - 1, n * w + 3, 16, plum);
    box(x, y + 14, n * w + 1, 1, '#fff0b9');
    for (let i = 0; i < n; i++) {
      const left = x + w * i;
      frame(left, y, w + 1, 13, '#4b73ad');
      box(left + 1, y + 1, w - 1, 7, '#69bce5');
      box(left + 1, y + 1, w - 1, 2, '#b0e9f9');
      for (let j = 1; j <= 6; j++) box(left + w - j - 1, y + j, 2, 1, '#cff7fc');
      box(left + 1, y + 7, w - 1, 1, plum);
      box(left + 2, y + 10, 4, 2, ink);
    }
  }

  for (const x of [225, 255, 285]) windows(x, 53, 3, 8);
  windows(322, 53, 1, 9); windows(322, 83, 1, 9);
  for (const x of [225, 285]) windows(x, 83, 3, 8);
  frame(255, 78, 25, 26, '#693e62');
  frame(257, 81, 21, 22, '#4e79ad');
  box(258, 82, 19, 8, '#8fd4ef');
  box(266, 82, 3, 21, plum);
  for (const x of [264, 270]) box(x, 92, 1, 4, gold);
  for (let j = 0; j < 3; j++) frame(252 - j * 2, 102 + j * 2, 31 + j * 4, 3, j === 2 ? '#c0827d' : '#ffd8a6');

  for (let i = 0; i < 15; i++) {
    const x = 223 + 6 * i;
    frame(x, 72, 7, 9, i % 2 ? cream : '#fc7454');
    box(x + 1, 74, 5, 2, i % 2 ? '#fff' : '#ffad74');
    box(x + 1, 78, 5, 2, i % 2 ? '#ffcb8a' : '#d94255');
  }
  // Marquee with hand-lettered pixels.
  frame(246, 30, 62, 18, '#7754bb');
  frame(248, 32, 58, 14, plum);
  const letters = ['f888f111f', 'f66666666', '99999999f', 'e9999999e', 'f6666666f', '699999996'];
  letters.forEach((bits, i) => {
    for (let y = 0; y < 9; y++) for (let x = 0; x < 4; x++) {
      if (parseInt(bits[y]!, 16) & (8 >> x)) box(251 + i * 9 + x * 2, 34 + y, 2, 1, y > 6 ? gold : cream);
    }
  });
  for (const x of [247, 306]) for (const y of [31, 46]) box(x, y, 1, 1, '#fff');
  // Oversized controller on the roof.
  for (let j = 0; j < 2; j++) {
    const fill = j ? lavender : ink;
    oval(265, 20, 11 - j, 9 - j, fill);
    oval(289, 20, 11 - j, 9 - j, fill);
    oval(261, 26, 8 - j, 7 - j, fill);
    oval(293, 26, 8 - j, 7 - j, fill);
    box(265, 11 + j, 25, 16 - j * 2, fill);
  }
  box(262, 13, 30, 2, '#e8defe');
  box(258, 15, 4, 2, '#e8defe'); box(256, 17, 2, 4, '#e8defe');
  box(263, 16, 3, 11, ink); box(259, 20, 11, 3, ink);
  box(264, 17, 1, 8, plum); box(260, 21, 8, 1, plum);
  for (const [x, y, color] of [[288, 23, gold], [294, 19, '#ff6f74']] as const) {
    oval(x, y, 3, 3, ink); oval(x, y, 2, 2, color); box(x - 1, y - 1, 2, 1, cream);
  }
  for (const x of [274, 279]) box(x, 22, 3, 2, ink);
  for (const x of [226, 289, 330]) {
    foliage(x + 4, 99, 5); foliage(x + 12, 98, 6); foliage(x + 17, 100, 4);
    frame(x, 101, 22, 6, '#d77956'); box(x + 1, 102, 20, 1, cream);
  }
  // Mailbox and lamp at the curb.
  frame(208, 94, 3, 13, '#ede0ad'); frame(203, 88, 13, 9, '#ee5355');
  box(204, 89, 11, 2, '#ff9d6a'); box(205, 92, 6, 1, ink);
  frame(362, 71, 3, 36, plum); frame(360, 101, 7, 6, plum);
  frame(359, 64, 9, 11, gold); box(360, 65, 5, 7, cream);
  box(357, 63, 13, 2, ink); box(360, 61, 7, 2, ink); box(363, 59, 1, 2, ink);
}

export function HeroBanner() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { drawStreet(ref.current!.getContext('2d')!); }, []);
  return <canvas ref={ref} width={400} height={116} className="hero-banner" aria-hidden="true" />;
}
