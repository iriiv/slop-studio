// Outer edge, lower face, upper face and the catchlight on each leaf.
const greens = [
  ['#173942', '#175754', '#318662', '#61b06a'],
  ['#183c3e', '#23765a', '#58b54e', '#b6e45b'],
  ['#1e453d', '#429449', '#95d144', '#ecfa89'],
];

const leaf = ['..00..', '00330.', '032220', '.02120', '..0110', '....0.'];
const bud = ['.00.', '0320', '.0210', '...0.'];

/** A ceramic window box seen from either wall, with trailing ivy in front. */
export function drawIvy(ctx: CanvasRenderingContext2D, x: number, anchorY: number, length: number) {
  const side = x < 0 ? -1 : 1;
  const seed = Math.abs(x) + length;
  const paint = (u: number, v: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + (side < 0 ? 1 - u - w : u), anchorY + v, w, h);
  };
  const leaves: { u: number; v: number; facing: number; tone: number; small: boolean }[] = [];
  function trail(start: number, top: number, end: number, bright: boolean) {
    for (let v = end - 4, i = 0; v >= top; v -= 3, i++) {
      const swing = Math.round(Math.sin(v / 4 + start + seed));
      const u = bright && v < 11 ? -5 + Math.floor(v / 3) : start + swing;
      const facing = v < 10 ? Math.sign(start) : (i + seed) % 2 ? 1 : -1;
      const tone = Number(bright) + Number((i + seed) % 3 === 0);
      leaves.push({ u, v, facing, tone, small: i < 2 || v < 9 });
    }
  }
  trail(6, 3, length + 6 + seed % 4, false);
  trail(-6, 1, length + 6, false);
  trail(-2, 0, 2 * length + 4, true);
  for (const { u, v, facing, small } of leaves) {
    const dx = u + 2 + facing * 2;
    paint(dx, v + 4, 3, small ? 2 : 4, '#1b284942');
    paint(dx - 1, v + 3, 4, 2, '#1b284942');
  }

  // The trough projects five units from the frame. The two near faces
  // meet at u = 4, with a glazed rolled lip and a warm reflected lower edge.
  for (let u = -9; u <= 9; u++) {
    const near = 7 - Math.ceil(Math.abs(u - 4) / 2);
    const far = Math.floor(Math.abs(u + 4) / 2) - 2;
    const lit = u < 4 ? side > 0 : side < 0;
    paint(u + 3, far + 3, 1, near - far + 7, '#211c405e');
    paint(u, far, 1, near - far + 7, '#292238');
    if (Math.abs(u) === 9) continue;
    paint(u, far + 1, 1, near - far, '#ffdc89');
    if (near - far > 3) paint(u, far + 2, 1, near - far - 3, '#703942');
    paint(u, near, 1, 1, '#fff3bb');
    paint(u, near + 1, 1, 1, lit ? '#ffb661' : '#c16d49');
    if (u !== 4) {
      paint(u, near + 3, 1, 3, lit ? '#eb8148' : '#a44542');
      paint(u, near + 5, 1, 1, lit ? '#ffad64' : '#cf6244');
    }
  }

  for (let u = -6; u <= 6; u += 3) {
    leaves.push({ u, v: Math.floor(u / 2) - 2, facing: u >= 0 ? 1 : -1, tone: 1 + (seed + u) % 2, small: Math.abs(u) === 6 });
  }
  for (const { u, v, facing, tone, small } of leaves) {
    paint(u, v, 1, 4, greens[0][0]);
    (small ? bud : leaf).forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== '.') paint(u + facing * i, v + j, 1, 1, greens[tone][Number(row[i])]);
      }
    });
  }
}
