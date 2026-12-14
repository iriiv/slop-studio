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

// The office has one permanent floor plan. Coordinates are in map pixels, with
// the camera focused on the manager. Keep desks in back-to-front paint order.
export const office = {
  width: 864,
  height: 516,
  lounge: { x: -66, y: 104 },
  cafe: { x: -354, y: -2 },
  turntable: { x: -291, y: 30 },
  gallery: { x: 0, y: -180 },
  rooms: [
    { id: 'dev', x: 120, y: -103 },
    { id: 'design', x: -120, y: -103 },
    { id: 'art', x: -234, y: -49 },
    { id: 'qa', x: 234, y: -49 },
    { id: 'orchestrator', x: 0, y: -26 },
    { id: 'audio', x: -172, y: 53 },
    { id: 'marketing', x: 181, y: 53 },
    { id: 'copy', x: 65, y: 101 },
  ] satisfies Room[],
};

// The smallest whole-map preview uses pictograms to keep all eight zones distinct.
// Reserve room for both panels' pixel borders and a small gap between them.
export function labelLayout(scale: number) {
  const width = Math.floor(140 * scale) - 5;
  const rise = Math.max(8, Math.min(28, 33 - 11 / scale));
  return { width, rise, size: scale < .75 ? 'overview' : width < 130 ? 'mini' : width < 178 ? 'compact' : 'full' };
}

// Reserve the toolbar only when framing the office. The canvas and pointer
// coordinates span the full viewport, including the area behind the controls.
export function fitOffice(width: number, height: number, toolbarHeight = 0) {
  const bottom = width <= 700 ? 50 : 58;
  const center = { x: width / 2, y: (height + toolbarHeight - bottom) / 2 };
  const available = Math.max(1, height - toolbarHeight - bottom - 20);
  const fit = Math.max(.34, Math.min((width - 22) / office.width, available / office.height));
  // Start with readable signage on phones. Zooming out reveals the entire floor.
  const readable = width <= 700 ? .94 : .75;
  return { center, fit, initialZoom: Math.max(1, readable / fit) };
}

export function insideRoom(x: number, y: number) {
  const edge = Math.abs(x) / 2;
  return edge <= 76 / 2 && y >= edge - 22 && y <= 80 - edge;
}
