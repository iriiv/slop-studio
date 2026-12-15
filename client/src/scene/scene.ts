import type { RoomId } from '@shared/roles';
import type { Look } from '../pixel/characters';
import { drawAmenities, drawRadio, foundation } from './foundation';
import { Interior } from './art';
import { drawVisitors } from './visitors';
import { drawCat } from './cat';
import { drawPlanBoard, insidePlanBoard, planSign } from './planBoard';
import { occupants, drawPerson, type Person, type EmployeeView } from './actors';
import {
  departmentRoom, fitOffice, gallerySign, insideRoom, labelLayout, office, roomIds,
  signPosition, type OfficeId, type Pt, type Room,
} from './map';

interface SceneSnapshot {
  employees: EmployeeView[];
  orchestrator: { look: Look; hasAdvice: boolean; intake?: boolean };
  lines: Record<string, string>;
  pendingReviews?: number;
  planChecks: boolean[];
}

type Target = { room: OfficeId; person?: Person } | { room: 'kitchen' | 'gallery' | 'radio' | 'plan'; person?: never };

export interface OverlayPos extends Pt {
  id: OfficeId;
  active: boolean;
}

type Gesture = { start: Pt; at: Pt; moved: boolean };
const clamp = (v: number, n: number) => Math.max(-n, Math.min(n, v));

export class OfficeScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly art = new Map(roomIds.map((id) => [id, new Interior(id)]));
  private readonly staff = new Map<OfficeId, EmployeeView[]>();
  private readonly people = new Map<OfficeId, Person[]>();
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly pointers = new Map<number, Pt>();
  private gesture: Gesture | null = null;
  private cursor: Pt | null = null;
  private hoveredLabel: OfficeId | 'gallery' | 'plan' | null = null;
  private selected: string | null = null;
  private readonly layout = office;
  private floor?: HTMLCanvasElement;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private fit = 1;
  private center: Pt = { x: 0, y: 0 };
  private zoom = 1;
  private initialZoom = 1;
  private initialX = 0;
  private camera: Pt = { x: 0, y: 0 };
  private priorView?: { zoom: number; camera: Pt };
  private paused?: { room: OfficeId; at: number };
  private lastFrame = -Infinity;
  private raf = 0;
  private lastTooltip = '';
  private dirty = true;
  private hasAdvice = false;
  private intake = false;
  private pendingReviews = 0;
  private planChecks: boolean[] = [];
  private playing = false;
  setPlaying(playing: boolean) {
    if (playing === this.playing) return;
    this.playing = playing;
    this.invalidate();
  }
  private lines: Record<string, string> = {};

  onPick: (room: RoomId | 'radio' | 'plan' | null, employee?: string) => void = () => {};
  onSignals: (anchors: (Pt & { id: string })[]) => void = () => {};
  onOverlays: (positions: OverlayPos[], zoom: number, layout: ReturnType<typeof labelLayout>) => void = () => {};
  onFeatureLabel?: (id: 'gallery' | 'plan', x: number, y: number, active: boolean) => void;
  onTooltip: (pos: Pt | null, name?: string, line?: string) => void = () => {};

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointerleave', this.leave);
    canvas.addEventListener('pointercancel', this.cancel);
    canvas.parentElement!.addEventListener('wheel', this.wheel, { passive: false });
    canvas.addEventListener('keydown', this.keydown);
    this.reduced.addEventListener('change', this.invalidate);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.down);
    c.removeEventListener('pointermove', this.move);
    c.removeEventListener('pointerup', this.up);
    c.removeEventListener('pointerleave', this.leave);
    c.removeEventListener('pointercancel', this.cancel);
    c.parentElement?.removeEventListener('wheel', this.wheel);
    c.removeEventListener('keydown', this.keydown);
    this.reduced.removeEventListener('change', this.invalidate);
  }

  sync(data: SceneSnapshot) {
    this.staff.clear();
    this.staff.set('orchestrator', [{
      id: 'orchestrator', name: data.orchestrator.intake ? 'Reception' : 'Studio Assistant', room: 'orchestrator',
      status: 'idle', look: data.orchestrator.look, hiredAt: '',
    }]);
    this.lines = data.lines;
    this.hasAdvice = data.orchestrator.hasAdvice;
    this.intake = Boolean(data.orchestrator.intake);
    this.pendingReviews = data.pendingReviews ?? 0;
    this.planChecks = data.planChecks;
    for (const person of data.employees) {
      const id = departmentRoom(person.room);
      const team = this.staff.get(id) ?? [];
      team.push(person);
      this.staff.set(id, team);
    }
    this.invalidate();
  }

  select(id: string | null) {
    this.selected = id;
    if (!id && this.priorView) {
      this.zoom = this.priorView.zoom;
      this.camera = this.priorView.camera;
      this.priorView = undefined;
      this.bound();
    } else if (id) {
      this.priorView ??= { zoom: this.zoom, camera: { ...this.camera } };
      const room = this.layout.rooms.find((r) => this.staff.get(r.id)?.some((p) => p.id === id));
      if (room) {
        this.zoom = Math.max(this.zoom, Math.min(3, this.w / (340 * this.fit)));
        this.camera = { x: -room.x * this.scale - Math.min(150, this.w / 6), y: -(room.y + 32) * this.scale };
        this.bound();
      }
    }
    this.invalidate();
  }

  private get scale() { return this.fit * this.zoom; }
  private get origin(): Pt { return { x: this.center.x + this.camera.x, y: this.center.y + this.camera.y }; }

  resize(width: number, height: number, dpr: number, toolbarHeight: number) {
    this.w = Math.max(1, width);
    this.h = Math.max(1, height);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    const { center, fit, initialZoom, initialX } = fitOffice(this.w, this.h, toolbarHeight);
    // Keep an untouched camera at the entrance on phones, including rotations.
    // Once panned or zoomed the user controls the framing.
    if (this.zoom === this.initialZoom && this.camera.x === this.initialX && !this.camera.y) {
      this.zoom = initialZoom;
      this.camera.x = initialX;
    }
    this.initialZoom = initialZoom;
    this.initialX = initialX;
    this.center = center;
    this.fit = fit;
    this.floor ??= foundation(this.art);
    this.bound();
    this.invalidate();
  }

  private bound() {
    const { width, height } = this.layout;
    this.camera.x = clamp(this.camera.x, Math.max(60, width * this.scale / 2 - this.w / 5));
    this.camera.y = clamp(this.camera.y, Math.max(60, height * this.scale / 2 - this.h / 6));
  }

  reset() {
    this.camera = { x: 0, y: 0 };
    this.zoom = 1;
    this.invalidate();
  }

  zoomBy(factor: number, anchor = this.center) {
    const next = Math.min(6, Math.max(1, this.zoom * factor));
    const ratio = 1 - next / this.zoom;
    this.camera.x += (anchor.x - this.origin.x) * ratio;
    this.camera.y += (anchor.y - this.origin.y) * ratio;
    this.zoom = next;
    if (next === 1) this.reset();
    this.bound();
    this.invalidate();
  }

  hover(id: OfficeId | 'gallery' | 'plan' | null) {
    this.hoveredLabel = id;
    this.cursor = null;
    this.invalidate();
  }

  private point(e: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private hit(at: Pt): Target | null {
    const mx = (at.x - this.origin.x) / this.scale;
    const my = (at.y - this.origin.y) / this.scale;
    if (insidePlanBoard(mx, my)) return { room: 'plan' };
    const cafe = this.layout.cafe;
    const cx = mx - cafe.x, cy = my - cafe.y;
    const counter = cx >= -44 && cx <= 19 && cy >= Math.abs(cx) / 2 - 28 && cy <= 27;
    if (counter || Math.abs(cx) / 2 + Math.abs(cy - 27) <= 25) {
      return { room: 'kitchen' };
    }
    const rx = mx - this.layout.turntable.x, ry = my - this.layout.turntable.y;
    if (rx >= -12 && rx <= 42 && ry >= rx / 2 - 28 && ry <= 30 - Math.abs(rx - 16) / 2) {
      return { room: 'radio' };
    }
    const gallery = this.layout.gallery;
    const gx = mx - gallery.x, gy = my - gallery.y;
    if (Math.abs(gx) <= 60 && gy >= Math.abs(gx) / 2 - 36 && gy <= 61 - Math.abs(gx) / 2) {
      return { room: 'gallery' };
    }
    for (const room of this.layout.rooms) {
      const x = mx - room.x, y = my - room.y;
      if (!insideRoom(x, y, room.id)) continue;
      const team = this.people.get(room.id) ?? [];
      const reception = room.id === 'orchestrator';
      const person = team.findLast(p =>
        Math.abs(x - p.x) <= (reception ? 13 : 9) && y - p.y <= 4 && y - p.y >= (reception ? -36 : -23));
      return { room: room.id, person };
    }
    return null;
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const at = this.point(e);
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, at);
    this.gesture = { start: at, at: { ...this.camera }, moved: this.pointers.size > 1 };
    this.hoveredLabel = null;
    this.invalidate();
  };

  private move = (e: PointerEvent) => {
    const at = this.point(e);
    this.cursor = at;
    const drag = this.gesture;
    const prev = this.pointers.get(e.pointerId);
    if (drag && prev) {
      this.pointers.set(e.pointerId, at);
      if (this.pointers.size === 2) {
        const other = [...this.pointers.values()].find((pt) => pt !== at)!;
        const oldDist = Math.hypot(prev.x - other.x, prev.y - other.y);
        const newDist = Math.hypot(at.x - other.x, at.y - other.y);
        if (oldDist > 1) this.zoomBy(newDist / oldDist, { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 });
      } else {
        const dx = at.x - drag.start.x, dy = at.y - drag.start.y;
        if (drag.moved || Math.hypot(dx, dy) > 5) {
          drag.moved = true;
          this.camera = { x: drag.at.x + dx, y: drag.at.y + dy };
          this.bound();
        }
      }
    }
    this.invalidate();
  };

  private up = (e: PointerEvent) => {
    const drag = this.gesture;
    const at = this.point(e);
    this.cancel(e);
    if (!drag || drag.moved || Math.hypot(at.x - drag.start.x, at.y - drag.start.y) > 5) return;
    const target = this.hit(at);
    this.cursor = null;
    this.onPick(target?.room ?? null, target?.person?.id);
  };

  private cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    const remaining = this.pointers.values().next().value;
    this.gesture = remaining ? { start: remaining, at: { ...this.camera }, moved: true } : null;
    this.invalidate();
  };

  private leave = () => { this.cursor = null; this.invalidate(); };

  private wheel = (e: WheelEvent) => {
    if (e.target instanceof Element && e.target.closest('.emp')) return;
    e.preventDefault();
    const step = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.h : 1;
    this.zoomBy(Math.exp(-clamp(e.deltaY * step * (e.ctrlKey ? .008 : .0025), .45)), this.point(e));
  };

  private keydown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case '+': case '=': this.zoomBy(1.3); break;
      case '-': this.zoomBy(1 / 1.3); break;
      case '0': case 'Home': this.reset(); break;
      case 'ArrowLeft': this.camera.x += 50; break;
      case 'ArrowRight': this.camera.x -= 50; break;
      case 'ArrowUp': this.camera.y += 50; break;
      case 'ArrowDown': this.camera.y -= 50; break;
      default: return;
    }
    e.preventDefault();
    this.bound();
    this.invalidate();
  };

  start() { this.raf = requestAnimationFrame(this.frame); }
  private invalidate = () => { this.dirty = true; };
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.dirty && this.canvas.closest('[inert]')) return;
    if (!this.dirty && (this.reduced.matches || now - this.lastFrame < 65)) return;
    this.lastFrame = now;
    this.dirty = false;
    this.render(this.reduced.matches ? 0 : now / 1000);
  };

  private drawTeam(room: Room, t: number, target: Target | null) {
    const c = this.ctx;
    for (const p of this.people.get(room.id) ?? []) {
      const active = target?.person === p || p.id === this.selected;
      drawPerson(c, p, t, active);
      if (p.id === 'orchestrator' && !active && this.hasAdvice) {
        const x = p.x + 15, y = p.y - 40 - Math.round(Math.sin(t * 3));
        c.fillStyle = '#312038';
        c.fillRect(x - 5, y - 5, 11, 11);
        c.fillRect(x - 1, y + 6, 3, 2);
        c.fillStyle = '#ffda66';
        c.fillRect(x - 4, y - 4, 9, 9);
        c.fillStyle = '#513047';
        c.fillRect(x, y - 3, 1, 4);
        c.fillRect(x, y + 2, 1, 1);
      }
    }
  }

  private render(t: number) {
    const { ctx: c, dpr, scale, origin } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.imageSmoothingEnabled = false;
    for (const room of this.layout.rooms) {
      const team = this.staff.get(room.id) ?? [];
      const now = this.paused?.room === room.id ? this.paused.at : t;
      this.people.set(room.id, occupants(team, now, this.selected));
    }
    const hover = this.cursor && !this.gesture?.moved ? this.hit(this.cursor) : null;
    // Pause the hovered department so a walking employee stays under the pointer until the click.
    if (!hover?.person) this.paused = undefined;
    else if (this.paused?.room !== hover.room) this.paused = { room: hover.room, at: t };
    const activeId = this.hoveredLabel ?? hover?.room;
    const cursor = this.gesture?.moved ? 'grabbing' : hover ? 'pointer' : 'grab';
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
    c.setTransform(scale * dpr, 0, 0, scale * dpr, Math.round(origin.x * dpr), Math.round(origin.y * dpr));
    if (this.floor) c.drawImage(this.floor, -this.floor.width / 2, -this.floor.height / 2);
    drawPlanBoard(c, activeId === 'plan', this.planChecks);
    drawAmenities(c, t, activeId === 'kitchen', activeId === 'gallery', this.pendingReviews > 0);
    // The cat crosses the café behind the speakers, then follows the open aisle.
    drawCat(c, t, office.catRoute, this.cursor ? {
      x: (this.cursor.x - origin.x) / scale, y: (this.cursor.y - origin.y) / scale,
    } : undefined);
    drawRadio(c, t, activeId === 'radio', this.playing);
    drawVisitors(c, t);
    const overlays: OverlayPos[] = [];
    const signs = labelLayout(scale);
    for (const room of this.layout.rooms) {
      const active = activeId === room.id;
      const x = origin.x + room.x * scale;
      const y = origin.y + room.y * scale;
      const sign = signPosition(room, scale);
      overlays.push({ id: room.id, x: origin.x + sign.x * scale, y: origin.y + sign.y * scale, active });
      if (x + 160 * scale < 0 || x - 160 * scale > this.w || y + 130 * scale < 0 || y - 70 * scale > this.h) continue;
      c.setTransform(scale * dpr, 0, 0, scale * dpr, Math.round(x * dpr), Math.round(y * dpr));
      const interior = this.art.get(room.id)!;
      interior.paint(c, t, active);
      this.drawTeam(room, t, hover);
      if (room.id === 'orchestrator') interior.counter(c);
    }

    const signals: (Pt & { id: string })[] = [];
    for (const sign of overlays) {
      const room = this.layout.rooms.find(r => r.id === sign.id)!;
      for (const person of this.people.get(room.id) ?? []) {
        if (!person.signal) continue;
        const x = origin.x + (room.x + person.x) * scale;
        const y = origin.y + (room.y + person.y - 27) * scale;
        signals.push({ id: person.id, x, y });
        if (Math.abs(sign.x - x) < signs.width / 2 + 14) sign.y = Math.min(sign.y, y - 48);
      }
    }
    this.onSignals(signals);
    this.onOverlays(overlays, this.zoom, signs);
    this.onFeatureLabel?.('gallery', origin.x + gallerySign.x * scale, origin.y + gallerySign.y * scale, activeId === 'gallery');
    this.onFeatureLabel?.('plan', origin.x + planSign.x * scale, origin.y + planSign.y * scale, activeId === 'plan');
    if (hover?.room === 'radio') {
      const { x, y } = this.layout.turntable;
      this.onTooltip({ x: origin.x + (x + 14) * scale, y: origin.y + (y - 32) * scale }, 'Studio radio', this.playing ? 'Now playing' : 'Listen to live radio');
      this.lastTooltip = 'radio';
    } else if (hover?.room === 'gallery') {
      const { x, y } = this.layout.gallery;
      const count = this.pendingReviews;
      const line = count ? count + (count === 1 ? ' item' : ' items') + ' awaiting review' : 'Browse project work';
      this.onTooltip({ x: origin.x + x * scale, y: origin.y + (y - 56) * scale }, 'References', line);
      this.lastTooltip = 'gallery';
    } else if (hover?.person) {
      const room = this.layout.rooms.find(r => r.id === hover.room)!;
      const p = hover.person;
      const line = p.id === 'orchestrator' ? (this.intake ? 'Open Reception' : 'Ask assistant') : this.lines[p.id] || (p.status === 'working' ? 'Working' : p.status === 'idle' ? 'View profile' : 'Check task log');
      this.onTooltip({ x: origin.x + (room.x + p.x) * scale, y: origin.y + (room.y + p.y - 33) * scale - (p.signal ? 32 : 0) }, p.name, line);
      this.lastTooltip = p.id;
    } else if (this.lastTooltip) {
      this.onTooltip(null);
      this.lastTooltip = '';
    }
  }
}
