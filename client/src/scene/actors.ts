import type { EmployeeStatus } from '@shared/types';
import type { RoomId } from '@shared/roles';
import { framesFor, receptionistBlink, type Look } from '../pixel/characters';
import { departmentRoom, ROOMS, stations, type Pt } from './map';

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

type Motion = Pt & { direction: 'left' | 'right' | 'up' | 'down'; step: number; seated?: boolean };
export type Person = EmployeeView & Motion;

function position(person: EmployeeView, index: number, count: number, t: number): Motion {
  // Stagger breaks so a busy department stays legible. Moving sprites use the clear front aisle.
  const working = person.status === 'working';
  const room = departmentRoom(person.room);
  if (room === 'orchestrator') return { x: -18, y: 16, direction: 'down', step: 0 };
  if (room === 'dev' || room === 'qa') {
    const desks = stations[room];
    if (index < desks.length) {
      const desk = count === 1 && room === 'dev' ? 0 : desks[index];
      const phase = (t + index * 3) % 12;
      const walk = working ? 0 : Math.max(0, Math.min(1, phase - 6, 10 - phase));
      return { x: desk - 3 + Math.round(14 * walk), y: 37 + desk / 2 + Math.round(17 * walk), seated: walk === 0,
        direction: walk === 0 ? 'up' : 'down', step: walk > 0 && walk < 1 ? 1 + Math.floor(t * 7) % 2 : 0 };
    }
    const x = (index - desks.length) * 22 - 74;
    return { x, y: 73 + Math.floor(x / 2), direction: 'down', step: 0 };
  }
  if (count === 1) {
    // At a single desk, leave the chair for a short stretch between sessions.
    const phase = (t + person.look.hair) % 14;
    const walk = working ? 0 : Math.max(0, Math.min(1, phase - 8, 12 - phase));
    return {
      x: (room === 'art' ? 2 : -1) + Math.round(14 * walk),
      y: 37 + Math.round(21 * walk), seated: walk === 0,
      direction: walk === 0 ? 'up' : 'down',
      step: walk > 0 && walk < 1 ? 1 + Math.floor(t * 7) % 2 : 0,
    };
  }
  if (count > 5) {
    const back = index < 5;
    const x = back ? (index - 2) * 20 : (index - 5 - (count - 6) / 2) * 19;
    return { x: Math.round(x), y: (back ? 51 : 68) - Math.floor(Math.abs(x) / 5), direction: working ? 'up' : 'down', step: 0 };
  }
  const lane = index / (count - 1) - 0.5;
  const home = Math.round(lane * Math.min(80, (count - 1) * 32));
  const row = Math.round(61 - Math.abs(home) / 4);
  if (working) return { x: home, y: row - 3, direction: 'up', step: 0 };
  const distance = count < 4 ? 6 : count === 4 ? 3 : 1;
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
  const atDesk = p.id === 'orchestrator';
  const sprite = atDesk && t % 4.7 > 4.55 ? receptionistBlink(p.look) : framesFor(p.look)[p.direction][p.step]!;
  const working = p.status === 'working';
  const bob = Math.sin(t * (working ? 10 : 2.4) + p.x) > .5 ? 1 : 0;
  const x = atDesk ? -14 : -10;
  const top = atDesk ? -36 : -24;
  c.save();
  c.translate(p.x, p.y);
  if (!p.seated && !atDesk) {
    c.fillStyle = '#23173480';
    c.fillRect(-7, -1, 14, 3);
    c.fillRect(-4, -2, 8, 1);
    c.fillRect(-5, 2, 10, 1);
  }
  // Scale the character and its rim as one image at every camera zoom.
  const color = p.signal === 'review' ? '#ffda69' : p.signal === 'working' ? '#72efc7' : '#ffffe4';
  const frame = outlinedSprite(sprite, -2 * x, 2 - top, active || p.signal ? 2 : 0, active ? '#ffffe4' : color);
  if (p.seated) {
    // The cushion hides the lower legs. Keep the backrest still as the
    // occupant leans forward to work.
    c.drawImage(frame, 0, 0, frame.width, 22, x - 2, top + bob - 2, frame.width, 22);
    const colors = ROOMS[departmentRoom(p.room)];
    for (let i = 0; i <= 12; i++) {
      const y = -10 + (i >> 1);
      c.fillStyle = '#292238';
      c.fillRect(i - 8, y, 1, 8);
      if (i === 0 || i === 12) continue;
      c.fillStyle = colors.rug;
      c.fillRect(i - 8, y + 1, 1, 5);
      c.fillStyle = colors.accent;
      c.fillRect(i - 8, y + 1, 1, 1);
    }
  } else c.drawImage(frame, x - 2, top + bob - 2);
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
