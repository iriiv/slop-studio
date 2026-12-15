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

// World axes project to (1, 1/2) and (-1, 1/2). Each bay overlaps
// its neighbour, so the floor has continuous aisles and a stepped silhouette.
export const bays = [
  [-400,-134,198,414], [-292,38,-22,316], [-178,146,-122,170],
  [-104,312,-312,104], [98,390,-420,-144],
] as const;

export function section(x: number) {
  const offset = Math.floor(x / 2);
  let top = Infinity, bottom = -Infinity;
  for (const [u0,u1,v0,v1] of bays) {
    const near = Math.max(u0 - offset, v0 + offset);
    const far = Math.min(u1 - offset, v1 + offset);
    if (near <= far) {
      top = Math.min(top, near);
      bottom = Math.max(bottom, far);
    }
  }
  return { top, bottom };
}

export const office = {
  width: 1648, height: 568,
  lounge: { x: 556, y: -24 },
  cafe: { x: 508, y: -115 },
  turntable: { x: -54, y: 90 },
  gallery: { x: -59, y: -86 },
  rooms: [
    { id: 'design', x: 227, y: -131 },
    { id: 'dev', x: -268, y: -100 },
    { id: 'art', x: 85, y: -90 },
    { id: 'audio', x: 372, y: -79 },
    { id: 'orchestrator', x: -544, y: -21 },
    { id: 'qa', x: -306, y: 29 },
    { id: 'copy', x: 103, y: 27 },
    { id: 'marketing', x: 260, y: 47 },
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

// Reserve the toolbar only when framing the office. The canvas and pointer
// coordinates span the full viewport, including the area behind the controls.
export function fitOffice(width: number, height: number, toolbarHeight = 0) {
  const bottom = width <= 700 ? 50 : 58;
  const center = { x: width / 2, y: (height + toolbarHeight - bottom) / 2 };
  const available = Math.max(1, height - toolbarHeight - bottom - 20);
  const fit = Math.max(.01, Math.min((width - 22) / office.width, available / office.height));
  // Start with readable signage on phones. Zooming out reveals the entire floor.
  const readable = width <= 700 ? .94 : .75;
  return { center, fit, initialZoom: Math.min(6, Math.max(1, readable / fit)) };
}

export function insideRoom(x: number, y: number, id?: OfficeId) {
  if (id === 'orchestrator' && Math.abs(x) < 53 && y >= x / 2 - 131 && y < 0) return true;
  if (extension(id)) {
    const u = y - 40 + x / 2, v = y - 40 - x / 2;
    return Math.abs(u) <= extension(id) + 58 && v >= -59 && v <= 46;
  }
  const edge = Math.abs(x) / 2;
  return edge <= 76 / 2 && y >= edge - 22 && y <= 80 - edge;
}
