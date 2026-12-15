import type { RoomId } from '@shared/roles';
import type { ModelGroup } from '@shared/models';

export type Pt = { x: number; y: number };

export const ROOMS = {
  orchestrator: { title: 'Reception', accent: '#ffdc7b', rug: '#b44950' },
  art:          { title: 'Art',          accent: '#ffa9ce', rug: '#c06189' },
  design:       { title: 'Design',       accent: '#ffce90', rug: '#b35538' },
  dev:          { title: 'Dev',          accent: '#71e5e4', rug: '#205971' },
  qa:           { title: 'QA',           accent: '#a3ef96', rug: '#346262' },
  audio:        { title: 'Audio',        accent: '#cfbaff', rug: '#874e8a' },
  copy:         { title: 'Writing',      accent: '#ffb9a3', rug: '#a44947' },
  marketing:    { title: 'Marketing',    accent: '#f9b4fc', rug: '#764689' },
} as const satisfies Partial<Record<RoomId, { title: string; accent: string; rug: string }>>;

export type OfficeId = keyof typeof ROOMS;
export const roomIds = Object.keys(ROOMS) as OfficeId[];
export type Room = Pt & { id: OfficeId };

export function roomModelGroup(id: OfficeId): ModelGroup {
  return id === 'copy' ? 'content' : id;
}

export function departmentRoom(id: RoomId): OfficeId {
  if (id === 'review') return 'qa';
  return Object.hasOwn(ROOMS, id) ? id as OfficeId : 'design';
}

// A square floor in (u, v). Positive u goes down-right, positive v down-left.
// Shift its centre to leave headroom for the upper walls and the front fascia.
export const halfSide = 280;
const floorY = 30;

export function project(u: number, v: number): Pt {
  return { x: u - v, y: floorY + Math.floor((u + v) / 2) };
}

export function section(x: number) {
  const offset = Math.abs(Math.floor(x / 2));
  return { top: floorY - halfSide + offset, bottom: floorY + halfSide - offset };
}

// Furniture is drawn from the back corner. Workstation centres are 40 units
// along each axis from there, including the active area and the staff.
function workstation(id: OfficeId, u: number, v: number): Room {
  return { id, ...project(u - 40, v - 40) };
}

export const office = {
  width: 1140, height: 680,
  entrance: project(-210, halfSide),
  lounge: project(-264, -256),
  cafe: project(-268, -76),
  turntable: project(-204, -76),
  gallery: project(-34, -238),
  aquarium: project(-254, 44),
  arcade: project(156, -114),
  catRoute: [
    project(-192, -188), project(-161, -157), project(-161, -111),
    project(-218, -101), project(-218, -36), project(-185, -26), project(-185, 0), project(158, 0),
  ],
  rooms: [
    workstation('dev', 0, -64),
    { id: 'orchestrator', ...project(-258, 130) },
    workstation('art', 208, -204),
    workstation('qa', 0, 64),
    workstation('marketing', -64, 208),
    workstation('copy', 208, 68),
    workstation('design', 72, 208),
    workstation('audio', 208, 208),
  ] satisfies Room[],
};

export const stations = { dev: [-62, 0, 62], qa: [-42, 42] };
export function extension(id?: OfficeId) {
  return id === 'dev' ? 62 : id === 'qa' ? 42 : 0;
}

// The smallest whole-map preview uses pictograms to keep all eight zones distinct.
// Reserve room for both panels' pixel borders and a small gap between them.
export function labelLayout(scale: number) {
  const width = Math.max(42, Math.floor(140 * scale) - 5);
  const rise = Math.max(8, Math.min(28, 33 - 11 / scale));
  return { width, rise, size: scale < .75 ? 'overview' : width < 130 ? 'mini' : width < 178 ? 'compact' : 'full' };
}

// Put the reception sign over the transom, with the logo and desk below it.
export function signPosition(room: Room, scale: number): Pt {
  if (room.id === 'orchestrator') return { x: room.x - 18, y: room.y - 120 };
  const lift = room.id === 'dev' ? 26 : room.id === 'qa' ? 30 : 6;
  // At desk zoom, reveal the diagrams mounted on the front partitions.
  const front = room.id === 'marketing' || room.id === 'design' || room.id === 'audio';
  const shift = front ? Math.min(30, Math.max(0, (scale - 1) * 35)) : 0;
  return { x: room.x - shift, y: room.y - labelLayout(scale).rise - lift };
}

export const gallerySign: Pt = { x: office.gallery.x, y: office.gallery.y - 34 };

// Reserve the toolbar only when framing the office. The canvas and pointer
// coordinates span the full viewport, including the area behind the controls.
export function fitOffice(width: number, height: number, toolbarHeight = 0) {
  const bottom = width <= 700 ? 50 : 58;
  const center = { x: width / 2, y: (height + toolbarHeight - bottom) / 2 };
  const available = Math.max(1, height - toolbarHeight - bottom - 20);
  const fit = Math.max(.01, Math.min((width - 22) / office.width, available / office.height));
  // Start with readable signage on phones. Zooming out reveals the entire floor.
  const readable = width <= 700 ? .94 : .75;
  const initialZoom = Math.min(6, Math.max(1, readable / fit));
  const scale = fit * initialZoom;
  const entrance = office.rooms.find(room => room.id === 'orchestrator')!;
  const initialX = initialZoom > 1 ? Math.max(0, Math.min(-entrance.x * scale, (office.width * scale - width) / 2 + 12)) : 0;
  return { center, fit, initialZoom, initialX };
}

export function insideRoom(x: number, y: number, id?: OfficeId) {
  if (id === 'orchestrator') {
    // The feature wall, assistant, and the return of the mirrored counter.
    return (Math.abs(x + 18) <= 52 && y >= -x / 2 - 96 && y <= 49)
      || (x >= -74 && x <= 44 && y >= Math.abs(x) / 2 - 26 && y <= 80 - Math.abs(x) / 2);
  }
  if (extension(id)) {
    const u = y - 40 + x / 2, v = y - 40 - x / 2;
    return Math.abs(u) <= extension(id) + 58 && v >= -59 && v <= 46;
  }
  const edge = Math.abs(x) / 2;
  return edge <= 76 / 2 && y >= edge - 22 && y <= 80 - edge;
}
