export type Paint = (x: number, y: number, width: number, height: number, color: string) => void;
export type Plane = Paint & { slope: -1 | 1 };
export type Finish = readonly [top: string, face: string, end: string, edge: string];

export const slate: Finish = ['#9799c4', '#585782', '#373153', '#d2dbf4'];
export const oak: Finish = ['#f2b575', '#b5694e', '#763e47', '#ffecb3'];
export const brass: Finish = ['#ffda78', '#d98442', '#8e4340', '#fff8c4'];
export const outline = '#292238';

// Keep the phase of the 2:1 stairs even for ornaments anchored on odd columns.
export function wallPlane(c: CanvasRenderingContext2D, x: number, y: number, slope: -1 | 1): Plane {
  const origin = y - slope * Math.floor(x / 2);
  const paint: Paint = (dx, dy, width, height, color) => {
    c.fillStyle = color;
    for (let i = x + dx; i < x + dx + width; i++) {
      c.fillRect(i, origin + slope * Math.floor(i / 2) + dy, 1, height);
    }
  };
  return Object.assign(paint, { slope });
}

// x and y locate the front face. A step away from the viewer moves one
// column along the other floor axis and one row up in wall coordinates.
export function slab(p: Plane, x: number, y: number, w: number, h: number, depth: number,
  [top, face, end, edge]: Finish, line = outline) {
  const s = p.slope;
  const side = s > 0 ? x + w - 1 : x;
  p(x + s * depth, y - depth, w, 1, line);
  p(side + s * depth, y - depth, 1, h, line);
  for (let d = depth - 1; d > 0; d--) {
    const dx = s * d;
    p(x + dx, y - d, w, 1, d === 1 ? edge : top);
    p(side + dx, y - d + 1, 1, h - 2, end);
    p(side + dx, y - d + h - 1, 1, 1, line);
    p(x + dx + (s > 0 ? 0 : w - 1), y - d, 1, 1, line);
  }
  p(x, y, w, h, line);
  if (w > 2 && h > 2) p(x + 1, y + 1, w - 2, h - 2, face);
}
