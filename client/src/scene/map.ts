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

// Screen-space anchors shared by furniture, staff, signs and pointer targets.
export const office = {
  width: 1344,
  height: 456,
  lounge: { x: 550, y: 29 },
  cafe: { x: 523, y: -86 },
  turntable: { x: -124, y: 98 },
  gallery: { x: -106, y: -74 },
  rooms: [
    { id: 'dev', x: -328, y: -91 },
    { id: 'art', x: 64, y: -91 },
    { id: 'design', x: 218, y: -91 },
    { id: 'audio', x: 372, y: -91 },
    { id: 'orchestrator', x: -558, y: -31 },
    { id: 'qa', x: -328, y: 44 },
    { id: 'copy', x: 115, y: 44 },
    { id: 'marketing', x: 319, y: 44 },
  ] satisfies Room[],
};

export const stations = { dev: [-78, 0, 78], qa: [-48, 48] };
export function extension(id?: OfficeId) {
  return id === 'dev' ? 78 : id === 'qa' ? 48 : 0;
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
  return { center, fit, initialZoom: Math.min(4, Math.max(1, readable / fit)) };
}

export function insideRoom(x: number, y: number, id?: OfficeId) {
  if (id === 'orchestrator' && Math.abs(x) < 70 && y >= -163 && y < 0) return true;
  if (extension(id)) return Math.abs(x) <= extension(id) + 52 && y >= -18 && y <= 84;
  const edge = Math.abs(x) / 2;
  return edge <= 76 / 2 && y >= edge - 22 && y <= 80 - edge;
}
