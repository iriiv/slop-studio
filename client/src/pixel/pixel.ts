const cache = new Map<string, number>();

/** '#rrggbb' → UInt32 в порядке ABGR (так хранит ImageData). */
export function col(hex: string): number {
  let v = cache.get(hex);
  if (v !== undefined) return v;
  const n = parseInt(hex.slice(1), 16);
  v = (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0;
  cache.set(hex, v);
  return v;
}

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.max(0, Math.min(255, Math.round(((n >> shift) & 0xff) * k)));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

export function mix(a: string, b: string, t: number): string {
  const na = parseInt(a.slice(1), 16);
  const nb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((na >> shift) & 0xff) * (1 - t) + ((nb >> shift) & 0xff) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** Детерминированный «случайный» шум по координатам — для текстур тайлов. */
export function noise(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class PixelBuffer {
  readonly data: Uint32Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint32Array(w * h);
  }

  set(x: number, y: number, color: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = color;
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[y * this.w + x];
  }

  rect(x: number, y: number, w: number, h: number, color: number): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, color);
  }

  /** Шахматная заливка через пиксель — дизеринг и тени. */
  dither(x: number, y: number, w: number, h: number, color: number, phase = 0): void {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        if ((i + j + phase) % 2 === 0) this.set(i, j, color);
      }
    }
  }

  blit(source: PixelBuffer, dx: number, dy: number): void {
    for (let j = 0; j < source.h; j++) {
      for (let i = 0; i < source.w; i++) {
        const c = source.get(i, j);
        if (c !== 0) this.set(dx + i, dy + j, c);
      }
    }
  }

  mirror(): PixelBuffer {
    const out = new PixelBuffer(this.w, this.h);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) out.set(this.w - 1 - i, j, this.get(i, j));
    return out;
  }

  /** Обводка вокруг силуэта: прозрачный пиксель с непрозрачным соседом становится цветом c. */
  outline(color: number): void {
    const src = this.data.slice();
    const { w, h } = this;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (src[y * w + x] !== 0) continue;
        const near =
          (x > 0 && src[y * w + x - 1] !== 0) ||
          (x < w - 1 && src[y * w + x + 1] !== 0) ||
          (y > 0 && src[(y - 1) * w + x] !== 0) ||
          (y < h - 1 && src[(y + 1) * w + x] !== 0);
        if (near) this.data[y * w + x] = color;
      }
    }
  }

  toCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = this.w;
    canvas.height = this.h;
    const ctx = canvas.getContext('2d')!;
    const buffer = new ArrayBuffer(this.data.byteLength);
    new Uint32Array(buffer).set(this.data);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(buffer), this.w, this.h), 0, 0);
    return canvas;
  }
}

/** Рисует пиксельную картинку один раз и держит её в кэше по ключу. */
const canvases = new Map<string, HTMLCanvasElement>();

export function sprite(key: string, w: number, h: number, draw: (b: PixelBuffer) => void): HTMLCanvasElement {
  let canvas = canvases.get(key);
  if (!canvas) {
    const buffer = new PixelBuffer(w, h);
    draw(buffer);
    canvas = buffer.toCanvas();
    canvases.set(key, canvas);
  }
  return canvas;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}
