/** What the pixels of a drawn page and its list of drawing steps say: ink, letter height, photographs (design 4.4). */
import type { Box, Ink } from './pdf-trim.ts';

type Pixels = Uint8ClampedArray | Uint8Array;
export const COLS = 120, ROWS = 160;
/** A picture that covers this much is the page. */
export const WHOLE = 0.8;

/** RGBA pixels of a whole page, laid under a grid; darker than 200 is ink. */
export function inkOf(px: Pixels, w: number, h: number): Ink {
  const cells = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < h; y++) {
    const r = Math.floor(y * ROWS / h) * COLS;
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) if (px[i] < 200 || px[i + 1] < 200 || px[i + 2] < 200) cells[r + Math.floor(x * COLS / w)] = 1;
  }
  return { cols: COLS, rows: ROWS, ratio: w / h, cells };
}

/**
 * Height of the small letters as part of the type size, which the type size alone does not tell: at 10 points the
 * letters of one font are a quarter taller than another's. Lines in pixels, `y` is the line the letters stand on.
 */
export function letterHeight(px: Pixels, w: number, lines: { x: number; y: number; w: number; h: number }[]): number | null {
  const BINS = 32, dark = new Float64Array(BINS), of = new Float64Array(BINS);
  for (const l of lines) for (let y = Math.floor(l.y) - 1; y > l.y - l.h * 0.8 && y >= 0; y--) {
    const k = Math.floor((l.y - y - 0.5) / l.h * 40);
    if (k < 0 || k >= BINS) continue;
    let n = 0;
    const x1 = Math.min(w, Math.ceil(l.x + l.w));
    for (let x = Math.max(0, Math.floor(l.x)), i = (y * w + x) * 4; x < x1; x++, i += 4) n += 255 - px[i + 1];
    dark[k] += n; of[k] += l.w;
  }
  const d = [...dark].map((v, k) => (of[k] ? v / of[k] : NaN));
  const band = d.slice(4, 12).filter((v) => !Number.isNaN(v)), mean = band.reduce((a, b) => a + b, 0) / band.length;
  if (!band.length || mean < 4) return null;
  // Above the small letters only the tall ones are left.
  for (let k = BINS - 1; k > 11; k--) if (d[k] >= mean * 0.6) return Math.min(0.6, Math.max(0.33, (k + 1) / 40));
  return null;
}

type M = number[];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/** Where a page puts its pictures, from PDF.js's list of steps. Strips that are the page together are a scan: none. */
export function pictures(fns: number[], args: unknown[], ops: Record<string, number>, view: number[], w: number, h: number): Box[] {
  let m = view;
  const kept: M[] = [], out: Box[] = [], name = new Map(Object.entries(ops).map(([k, v]) => [v, k]));
  fns.forEach((f, i) => {
    const a = args[i] as unknown[] | null;
    switch (name.get(f)) {
      case 'save': kept.push(m); break;
      case 'restore': case 'paintFormXObjectEnd': m = kept.pop() ?? view; break;
      case 'transform': m = mul(m, a as M); break;
      case 'paintFormXObjectBegin': kept.push(m); if (a?.[0]) m = mul(m, Array.from(a[0] as M)); break;
      case 'paintImageXObject': case 'paintInlineImageXObject': {
        const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]], ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]];
        const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys)), x1 = Math.min(w, Math.max(...xs)), y1 = Math.min(h, Math.max(...ys));
        if (x1 > x0 && y1 > y0) out.push({ x: x0 / w, y: y0 / h, w: (x1 - x0) / w, h: (y1 - y0) / h });
      }
    }
  });
  if (out.length === 1 && out[0].w * out[0].h >= WHOLE) return out;
  if (out.reduce((s, b) => s + b.w * b.h, 0) >= WHOLE) return [];
  return out.filter((b) => b.w * w >= 24 && b.h * h >= 24);
}

/** Whether the text of a page is mostly unseen: then it lies over a scan, and somebody's program has read it. */
export function unseen(fns: number[], args: unknown[], ops: Record<string, number>): boolean {
  const kept: number[] = [];
  let mode = 0, seen = 0, not = 0;
  fns.forEach((f, i) => {
    if (f === ops.save) kept.push(mode); else if (f === ops.restore) mode = kept.pop() ?? 0;
    else if (f === ops.setTextRenderingMode) mode = Number((args[i] as unknown[])[0]);
    else if (f === ops.showText) { if (mode === 3) not++; else seen++; }
  });
  return not > seen;
}

/**
 * A photograph reaches the edge of its place; a chart or drawing stands on white and is turned over with the page. When
 * the picture is the whole page, a scan is mostly paper, however yellow, and a cover is mostly not.
 */
export function isPhoto(px: Pixels, w: number, h: number, whole = false): boolean {
  if (whole) { let light = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 450) light++; return light < px.length / 8; }
  let n = 0, white = 0;
  const at = (x: number, y: number): void => { const i = (y * w + x) * 4; n++; if (Math.min(px[i], px[i + 1], px[i + 2]) > 240) white++; };
  for (let x = 0; x < w; x++) { at(x, Math.min(2, h - 1)); at(x, Math.max(0, h - 3)); }
  for (let y = 0; y < h; y++) { at(Math.min(2, w - 1), y); at(Math.max(0, w - 3), y); }
  return white < n * 0.5;
}

/**
 * A picture inside a book that can take your paper: light, as a photograph seldom is, and in flat areas, as a pale one (a
 * stained section) is not. The limits lie in the gaps measured on 489 pictures of a textbook, photographs at most .39 light.
 */
export function isDrawn(px: Pixels, w: number, h: number): boolean {
  let light = 0, flat = 0;
  for (let i = 0; i < w * h * 4; i += 4) {
    if (px[i] + px[i + 1] + px[i + 2] > 450) light++;
    if (i % (w * 4) && Math.abs(px[i] - px[i - 4]) + Math.abs(px[i + 1] - px[i - 3]) + Math.abs(px[i + 2] - px[i - 2]) <= 6) flat++;
  }
  return light >= w * h * 0.6 && flat >= (w - 1) * h * 0.4;
}
