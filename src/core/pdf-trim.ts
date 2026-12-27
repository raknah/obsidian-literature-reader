/**
 * The empty margin of a PDF, cut: one crop for the left pages and one for the right ones, so that the text does not
 * jump. A page with more on it is shown wider, never cut. (Design 4.4)
 */
/** Fractions of the page. */
export interface Box { x: number; y: number; w: number; h: number }
/** Which cells of a grid laid over the page have ink; `ratio` is the page's width by its height. */
export interface Ink { cols: number; rows: number; ratio: number; cells: Uint8Array }
/** The crop of one side, and the cells of marks that repeat out in the margin. */
interface Side { box: Box; skip: Uint8Array | null }
export interface Crops { odd: Side; even: Side; ratio: number }

const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 };
/** Space left around the print. */
const PAD = 0.02;
/** The outer part of the sheet where a printer's marks stand. */
const EDGE = 0.08;

type Edges = [number, number, number, number];

export function crops(sample: { page: number; ink: Ink }[]): Crops {
  const ratios = sample.map((s) => s.ink.ratio).sort((a, b) => a - b), ratio = ratios[ratios.length >> 1] ?? 0;
  const usual = sample.filter((s) => same(s.ink.ratio, ratio)).map((s) => ({ page: s.page, ink: s.ink, cells: clean(s.ink) }));
  const side = (odd: number): Side => {
    let of = usual.filter((s) => s.page % 2 === odd);
    if (of.length < 3) of = usual; // too few to tell left from right
    if (!of.length) return { box: WHOLE, skip: null };
    const skip = furniture(of.map((s) => s.cells), of[0].ink);
    const all = of.map((s) => edges(s.cells, s.ink, skip)).filter((e): e is Edges => !!e);
    if (!all.length) return { box: WHOLE, skip };
    // An outlier (a cover, one wide table) must not decide for the others; it is widened by itself.
    const pick = (k: number, q: number): number => { const v = all.map((e) => e[k]).sort((a, b) => a - b); return v[(q < 0.5 ? Math.ceil : Math.floor)(q * (v.length - 1))]; };
    return { box: padded([pick(0, 0.1), pick(1, 0.1), pick(2, 0.9), pick(3, 0.9)]), skip };
  };
  return { odd: side(1), even: side(0), ratio };
}

export function cropFor(page: number, ink: Ink, c: Crops): Box {
  const usual = c.ratio && same(ink.ratio, c.ratio), side = page % 2 ? c.odd : c.even;
  const e = edges(clean(ink), ink, usual ? side.skip : null);
  if (!usual) return c.ratio && e ? padded(e) : WHOLE;
  if (!e) return side.box;
  const b = side.box, [x0, y0, x1, y1] = e;
  if (x0 >= b.x && y0 >= b.y && x1 <= b.x + b.w && y1 <= b.y + b.h) return b;
  const p = padded(e), x = Math.min(b.x, x0 < b.x ? p.x : b.x), y = Math.min(b.y, y0 < b.y ? p.y : b.y);
  return { x, y, w: Math.max(b.x + b.w, x1 > b.x + b.w ? p.x + p.w : 0) - x, h: Math.max(b.y + b.h, y1 > b.y + b.h ? p.y + p.h : 0) - y };
}

const same = (a: number, b: number): boolean => Math.abs(a - b) < b * 0.02;

function padded([x0, y0, x1, y1]: Edges): Box {
  const x = Math.max(0, x0 - PAD), y = Math.max(0, y0 - PAD);
  return { x, y, w: Math.min(1, x1 + PAD) - x, h: Math.min(1, y1 + PAD) - y };
}

/** Without single cells that stand alone: dust on a scan. */
function clean({ cells, cols, rows }: Ink): Uint8Array {
  const out = cells.slice();
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const x = i % cols, y = (i - x) / cols;
    let n = 0;
    for (let b = Math.max(0, y - 1); b <= Math.min(rows - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(cols - 1, x + 1); a++) n += cells[b * cols + a];
    if (n === 1) out[i] = 0;
  }
  return out;
}

function edges(cells: Uint8Array, { cols, rows }: Ink, skip: Uint8Array | null): Edges | null {
  let x0 = cols, y0 = rows, x1 = -1, y1 = -1;
  for (let i = 0; i < cells.length; i++) if (cells[i] && !skip?.[i]) {
    const x = i % cols, y = (i - x) / cols;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    y1 = y;
  }
  return x1 < 0 ? null : [x0 / cols, y0 / rows, (x1 + 1) / cols, (y1 + 1) / rows];
}

/**
 * A printer's marks (crop marks, a proof line): small, at the very edge of an upright sheet, at the same place on more
 * than 60 pages in 100 and more than 6 % of the page away from everything else. Slides and forms repeat their places
 * too, and there it is what you came to read, so in doubt a mark stays.
 */
function furniture(pages: Uint8Array[], { cols, rows, ratio }: Ink): Uint8Array | null {
  if (pages.length < 5 || ratio >= 1) return null;
  const often = new Float32Array(cols * rows);
  for (const p of pages) for (let i = 0; i < p.length; i++) often[i] += p[i] / pages.length;
  const seen = new Uint8Array(cols * rows), groups: number[][] = [];
  for (let i = 0; i < often.length; i++) {
    if (often[i] <= 0.6 || seen[i]) continue;
    const g = [i];
    seen[i] = 1;
    for (let k = 0; k < g.length; k++) {
      const x = g[k] % cols, y = (g[k] - x) / cols;
      for (let b = Math.max(0, y - 2); b <= Math.min(rows - 1, y + 2); b++) for (let a = Math.max(0, x - 5); a <= Math.min(cols - 1, x + 5); a++) {
        const j = b * cols + a;
        if (often[j] > 0.6 && !seen[j]) { seen[j] = 1; g.push(j); }
      }
    }
    groups.push(g);
  }
  if (groups.length < 2) return null;
  const body = groups.reduce((a, b) => (b.length > a.length ? b : a)), skip = new Uint8Array(cols * rows);
  let any = false;
  for (const g of groups) {
    if (g === body) continue;
    // The part of the page this mark has to itself: its own cells and what varies beside them, as a counting number does.
    let l = cols, t = rows, r = 0, m = 0;
    for (const i of g) { const x = i % cols, y = (i - x) / cols; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); m = Math.max(m, y); }
    const mine = (i: number): boolean => { const x = i % cols, y = (i - x) / cols; return y >= t - 1 && y <= m + 1 && x >= l - 12 && x <= r + 12; };
    let far = g.length < body.length * 0.05 && (m < rows * EDGE || t >= rows * (1 - EDGE) || r < cols * EDGE || l >= cols * (1 - EDGE));
    for (let i = 0; i < often.length && far; i++) {
      if (often[i] < 0.05 || mine(i)) continue;
      const x = i % cols, y = (i - x) / cols, dx = Math.max(l - x, 0, x - r) / cols, dy = Math.max(t - y, 0, y - m) / rows;
      if (Math.hypot(dx, dy) < 0.06) far = false;
    }
    if (far) { any = true; for (let i = 0; i < skip.length; i++) if (mine(i)) skip[i] = 1; }
  }
  return any ? skip : null;
}
