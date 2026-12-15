import type { EmployeeStatus } from '@shared/types';
import type { RoomId } from '@shared/roles';
import { framesFor, type Look } from '../pixel/characters';
import { departmentRoom, stations, type Pt } from './map';

export interface EmployeeView {
  signal?: 'review' | 'working';
  id: string;
  name: string;
  status: EmployeeStatus;
  look: Look;
  hiredAt: string;
  room: RoomId;
}

const outlines = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();

function outlinedSprite(sprite: HTMLCanvasElement, width: number, height: number, radius: number, color = '#ffffe4') {
  let variants = outlines.get(sprite);
  if (!variants) outlines.set(sprite, variants = new Map());
  const key = [width, height, radius, color].join(':');
  const cached = variants.get(key);
  if (cached) return cached;
  const out = document.createElement('canvas');
  out.width = width + 4;
  out.height = height + 4;
  const c = out.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  if (radius) {
    for (let x = -radius; x <= radius; x++) {
      for (let y = -radius; y <= radius; y++) {
        if (x*x + y*y <= radius * radius + 1) c.drawImage(sprite, x + 2, y + 2, width, height);
      }
    }
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, out.width, out.height);
    c.globalCompositeOperation = 'source-over';
  }
  c.drawImage(sprite, 2, 2, width, height);
  variants.set(key, out);
  return out;
}

type Motion = Pt & { direction: 'left' | 'right' | 'up' | 'down'; step: number };
export type Person = EmployeeView & Motion;

function position(person: EmployeeView, index: number, count: number, t: number): Motion {
  // Stagger breaks so a busy department stays legible. Moving sprites use the clear front aisle.
  const working = person.status === 'working';
  const room = departmentRoom(person.room);
  if (room === 'orchestrator') return { x: 18, y: 23, direction: 'down', step: 0 };
  if (room === 'dev' || room === 'qa') {
    const desks = stations[room];
    if (index < desks.length) {
      const desk = count === 1 && room === 'dev' ? 0 : desks[index];
      const phase = (t + index * 3) % 12;
      const walk = working ? 0 : Math.max(0, Math.min(1, phase - 6, 10 - phase));
      return { x: desk - 3 + Math.round(14 * walk), y: 40 + desk / 2 + Math.round(14 * walk),
        direction: walk === 0 ? 'up' : 'down', step: walk > 0 && walk < 1 ? 1 + Math.floor(t * 7) % 2 : 0 };
    }
    const x = (index - desks.length) * 22 - 74;
    return { x, y: 73 + Math.floor(x / 2), direction: 'down', step: 0 };
  }
  if (count > 5) {
    const back = index < 5;
    const x = back ? (index - 2) * 20 : (index - 5 - (count - 6) / 2) * 19;
    return { x: Math.round(x), y: (back ? 51 : 68) - Math.floor(Math.abs(x) / 5), direction: working ? 'up' : 'down', step: 0 };
  }
  const lane = count === 1 ? 0 : index / (count - 1) - 0.5;
  const home = Math.round(lane * Math.min(80, (count - 1) * 32));
  const row = Math.round(61 - Math.abs(home) / 4);
  if (working) return { x: home, y: row - 3, direction: 'up', step: 0 };
  const distance = count === 1 ? 20 : count < 4 ? 6 : count === 4 ? 3 : 1;
  const period = 9 + 4 * distance / 17;
  const phase = (t + index * 3.5 + person.look.hair) % period;
  const length = distance / 17;
  const walk = (start: number) => Math.min(1, Math.max(0, (phase - start) / length));
  const offset = walk(2) - walk(4 + length) - walk(6 + 2 * length) + walk(8 + 3 * length);
  const moving = offset !== 0 && Math.abs(offset) < 1;
  const x = home + Math.round(distance * offset);
  return {
    x, y: row + Math.round((Math.abs(home) - Math.abs(x)) / 2),
    direction: moving ? phase < 4 + length || phase >= 8 + 3 * length ? 'right' : 'left' : 'down',
    step: moving ? 1 + (Math.floor(t * 7) % 2) : 0,
  };
}

export function occupants(staff: EmployeeView[], t: number, selected: string | null): Person[] {
  // Very large teams can share a station. A selected off-screen member always gets a place.
  const priority = (p: EmployeeView) => p.signal === 'review' ? 2 : Number(p.status === 'working');
  const ordered = staff.length <= 9 ? staff : [...staff].sort((a, b) => priority(b) - priority(a));
  const visible = ordered.slice(0, 9);
  const extra = ordered.slice(9).find((p) => p.id === selected);
  if (extra) visible[8] = extra;
  return visible.map((p, i) => ({ ...p, ...position(p, i, visible.length, t) })).sort((a, b) => a.y - b.y);
}

export function drawPerson(c: CanvasRenderingContext2D, p: Person, t: number, active: boolean) {
  const sprite = framesFor(p.look)[p.direction][p.step]!;
  const boss = p.id === 'orchestrator';
  const working = p.status === 'working';
  const bob = Math.sin(t * (working ? 10 : 2.4) + p.x) > .5 ? 1 : 0;
  const x = boss ? -13 : -10;
  const top = boss ? -30 : -24;
  c.save();
  c.translate(p.x, p.y);
  c.fillStyle = '#23173480';
  c.fillRect(-7, -1, 14, 3);
  c.fillRect(-4, -2, 8, 1);
  c.fillRect(-5, 2, 10, 1);
  if (boss && !active) {
    for (const [dx, dy] of [[-14,-24], [12,-17], [9,-31]]) {
      const step = Math.floor((t * 4 + dx + 16) % 7);
      if (step > 4) continue;
      const radius = 2 - Math.abs(2 - step);
      c.fillStyle = '#ffcf47';
      c.fillRect(dx - radius, dy, 1 + radius * 2, 1);
      c.fillRect(dx, dy - radius, 1, 1 + radius * 2);
      c.fillStyle = '#fffad6';
      c.fillRect(dx, dy, 1, 1);
    }
  }
  // Scale the character and its rim as one image at every camera zoom.
  const color = p.signal === 'review' ? '#ffda69' : p.signal === 'working' ? '#72efc7' : '#ffffe4';
  const frame = outlinedSprite(sprite, -2 * x, 2 - top, active || p.signal ? 2 : boss ? 1 : 0, active ? '#ffffe4' : color);
  c.drawImage(frame, x - 2, top + bob - 2);
  if (!p.signal && (working || p.status === 'error')) {
    c.fillStyle = '#291c39';
    c.fillRect(-7, top - 7, 14, 6);
    c.fillStyle = working ? '#7affb7' : '#ff8a83';
    for (let i = 0; i < 3; i++) {
      if (!working || Math.floor(t * 5) % 4 >= i) c.fillRect(i * 4 - 5, top - 5, 2, 2);
    }
  }
  c.restore();
}

// The lounge cat naps beside the books and follows the mouse with its tail.
export function drawCat(c: CanvasRenderingContext2D, t: number, hover: boolean) {
  c.save();
  c.translate(5, 61);
  c.fillStyle = '#27163061';
  c.fillRect(-12, 1, 26, 3);
  const ink = '#342039';
  const tail = hover || Math.sin(t * 3) > 0;
  c.fillStyle = ink;
  c.fillRect(4, -2, 11, 4);
  c.fillRect(13, tail ? -6 : -3, 4, tail ? 7 : 4);
  c.fillStyle = '#ffe6a4';
  c.fillRect(14, tail ? -5 : -2, 2, 2);
  c.translate(0, Math.sin(t * 2) > 0 ? -1 : 0);
  const art = [
    '.o.....o..............',
    '.odo..odo....ooooo....',
    '.odoooooo..ooddddoo...',
    'oddaadaadoodaaadaado..',
    'odaaaaaaaoaaaadaaaado.',
    'oaaawawaaodaaadaaaaao.',
    'ooowwwwooodaaaaaaaaao.',
    '.owwpwwwoowwaaaaaaado.',
    '..oooooowwwwaaaaaaado.',
    '.owwwwwowwwwwwaadddo..',
    '..ooooooooooooooooo...',
  ];
  const colors: Record<string, string> = { o: ink, a: '#f5a547', d: '#d86631', w: '#fff2d4', p: '#f98883' };
  art.forEach((row,y) => row.split('').forEach((key,x) => {
    if (key !== '.') { c.fillStyle = colors[key]; c.fillRect(x - 12, y - 8, 1, 1); }
  }));
  if (hover) {
    c.fillStyle = ink;
    c.fillRect(-9, -3, 1, 2);
    c.fillRect(-5, -3, 1, 2);
  }
  c.restore();
}
