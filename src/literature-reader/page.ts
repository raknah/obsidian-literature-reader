/** One page: the drawn sheet, shifted under the crop; photographs in their own colours; where its words are. */
import { COLS, ROWS, WHOLE, inkOf, isPhoto, pictures, unseen } from '../core/pdf-ink.ts';
import { grow, nearest } from '../core/pdf-select.ts';
import { shownWords } from '../core/pdf-layers.ts';
import { fitWords, rows, type Row, type Word } from '../core/pdf-shape.ts';
import { scanWords } from '../core/pdf-scan.ts';
import type { Span, TextItem } from '../core/pdf-text.ts';
import type { Box, Ink } from '../core/pdf-trim.ts';
import type { Doc, PageLink } from './engine.ts';
import type { Drawing, PdfPage, Viewport } from './pdfjs.ts';

/** Where the page stands: the cut page in pixels, and how many pixels a point takes. */
export interface Dims { left: number; top: number; w: number; h: number; scale: number; crop: Box }

/** Pixels across when a page is only looked at, for its ink and letters: six for each cell of the grid. */
export const LOOK = COLS * 6;
/** More than this many pixels in one drawing gains nothing on a screen and costs a lot of memory. */
const MOST = 18e6;
const GOLD = '#ffb938';

/** What stands on the screen for a page, or for a section of an EPUB. */
export type Sheet = Pick<PageEl, 'page' | 'el' | 'sheet' | 'crop' | 'items' | 'scale' | 'wordless' | 'over' | 'links' | 'flat' | 'book' | 'place' | 'draw' | 'words' | 'near' | 'rows' | 'lines' | 'reread' | 'grown' | 'drop'>;

export class PageEl {
  readonly page: number;
  readonly el: HTMLElement;
  /** The whole sheet; marks and boxes stand on it in fractions. */
  readonly sheet: HTMLElement;
  crop: Box = { x: 0, y: 0, w: 1, h: 1 };
  items: TextItem[] = [];
  /** Pixels a point had when this page was last drawn; 0 = not drawn yet. */
  scale = 0;
  private doc: Doc;
  private dims: Dims | null = null;
  private turn = 0;
  private task: Drawing | null = null;
  private found: Word[] = [];
  /** It has been looked at, and there is no word on it: a picture, a manuscript, a scan nobody has read yet. */
  wordless = false;
  /** Its text is unseen, over a scan: somebody's program has read it, perhaps wrongly. */
  over = false;
  links: Pick<PageLink, 'url' | 'dest'>[] = [];
  /** For `shape`. */
  flat = 1;
  /** Its text is typed, not read off a page. */
  readonly book: boolean = false;

  constructor(doc: Doc, page: number, into: HTMLElement) {
    this.doc = doc; this.page = page;
    this.el = into.createDiv({ cls: 'pdfr-page' });
    this.el.dataset.page = String(page);
    this.sheet = this.el.createDiv({ cls: 'pdfr-sheet' });
  }

  place(d: Dims): void {
    this.dims = d; this.crop = d.crop;
    const w = d.w / d.crop.w, h = d.h / d.crop.h, px = (v: number): string => `${v}px`;
    Object.assign(this.el.style, { left: px(d.left), top: px(d.top), width: px(d.w), height: px(d.h) });
    Object.assign(this.sheet.style, { left: px(-d.crop.x * w), top: px(-d.crop.y * h), width: px(w), height: px(h) });
  }

  /** `seen` hears about the ink before the page appears, so that a wider crop is in place by then. */
  async draw(seen: (ink: Ink) => void): Promise<void> {
    const turn = ++this.turn, scale = this.dims!.scale, gone = (): boolean => turn !== this.turn;
    this.task?.cancel();
    try {
      const p = await this.doc.pdf.getPage(this.page), plain = p.getViewport({ scale: 1 });
      if (gone()) return;
      const k = Math.min(scale * (window.devicePixelRatio || 1), Math.sqrt(MOST / (plain.width * plain.height)));
      const viewport = p.getViewport({ scale: k }), canvas = this.canvas(viewport.width, viewport.height);
      this.task = p.render({ canvas, canvasContext: canvas.getContext('2d'), viewport });
      await this.task.promise;
      if (gone()) return;
      seen(look(canvas));
      const photos = await this.photos(p, plain, canvas).catch(() => []);
      if (gone()) return;
      for (const e of Array.from(this.sheet.querySelectorAll('canvas'))) e.remove();
      canvas.addClass('pdfr-ink');
      this.sheet.appendChild(canvas);
      this.sheet.appendChild(this.glow(canvas));
      for (const c of photos) this.sheet.appendChild(c);
      this.scale = scale;
      this.el.addClass('is-drawn');
      if (!this.links.length) await this.link(gone).catch(() => undefined);
      if (!this.found.length) await this.measure(p, canvas, gone).catch(() => undefined);
    } catch {
      if (!gone()) { this.scale = scale; this.sheet.createDiv({ cls: 'pdfr-broken', text: 'This page cannot be drawn.' }); }
    }
  }

  words(): Word[] { return this.found; }
  /** The word nearest to a point in fractions of the sheet; `tall` is its height by its width. */
  near(x: number, y: number, tall: number): number { return nearest(this.found, x, y, tall); }
  rows(r: Span): Row[] { return rows(this.found, r); }
  /** The printed lines of a passage. */
  lines(r: Span): Row[] { return rows(shownWords(this.items, this.found, r), r); }
  /** Tesseract has read this page: its words are here from now on. */
  async reread(): Promise<void> {
    if (!this.scale) return;
    this.found = []; this.items = [];
    const turn = this.turn;
    await this.scan(() => turn !== this.turn);
  }
  private async scan(gone: () => boolean): Promise<void> {
    const items = await this.doc.items(this.page), size = await this.doc.size(this.page);
    if (gone()) return;
    this.items = items; this.found = scanWords(items, size); this.wordless = !this.found.length;
  }

  /** The links lie over the print; pointing at a web one shows its address. */
  private async link(gone: () => boolean): Promise<void> {
    const list = await this.doc.links(this.page);
    if (gone()) return;
    this.links = list;
    list.forEach((l, i) => {
      const e = this.sheet.createDiv({ cls: 'pdfr-link', attr: l.url ? { 'aria-label': l.url.length > 90 ? `${l.url.slice(0, 88)}…` : l.url } : {} }), b = l.box;
      e.dataset.link = String(i);
      Object.assign(e.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
    });
  }

  /** A box moved out until it cuts no letter. */
  grown(b: Box): Box {
    const from = this.sheet.querySelector<HTMLCanvasElement>('.pdfr-ink');
    if (!from) return b;
    const W = 700, H = Math.round(W * from.height / from.width), c = this.canvas(W, H), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(from, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data, r = grow((x, y) => px[(y * W + x) * 4 + 1] < 150, W, H, b);
    return { x: r.x0 / W, y: r.y0 / H, w: (r.x1 - r.x0) / W, h: (r.y1 - r.y0) / H };
  }

  drop(): void {
    this.turn++;
    this.task?.cancel();
    this.el.remove();
    // Safari's and Chrome's canvases keep their memory until they are small.
    for (const c of Array.from(this.sheet.querySelectorAll('canvas'))) { c.width = 0; c.height = 0; }
    void this.doc.pdf.getPage(this.page).then((p) => p.cleanup?.(), () => undefined);
  }

  /**
   * The print once more, small and in gold on black: enlarged and laid over the dark page it is a glow around the letters.
   * Made once per drawing, so scrolling costs nothing; a shadow in CSS would follow the edge of the page, which is opaque.
   */
  private glow(ink: HTMLCanvasElement): HTMLCanvasElement {
    const w = Math.min(320, Math.ceil(ink.width / 4)), c = this.canvas(w, w * ink.height / ink.width), g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(ink, 0, 0, c.width, c.height);
    for (const [how, colour] of [['difference', '#fff'], ['multiply', GOLD]] as const) { g.globalCompositeOperation = how; g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height); }
    c.addClass('pdfr-glow');
    return c;
  }

  private canvas(w: number, h: number): HTMLCanvasElement {
    const c = this.el.ownerDocument.win.createEl('canvas');
    c.width = Math.round(w); c.height = Math.round(h);
    return c;
  }

  /** Photographs a second time, with everything printed over them; only shown when the page is turned over. */
  private async photos(p: PdfPage, plain: Viewport, from: HTMLCanvasElement): Promise<HTMLCanvasElement[]> {
    const ops = await p.getOperatorList();
    this.doc.spaces.add(ops.fnArray, ops.argsArray, this.doc.lib.OPS);
    const out: HTMLCanvasElement[] = [], all = pictures(ops.fnArray, ops.argsArray, this.doc.lib.OPS, plain.transform, plain.width, plain.height);
    this.over = unseen(ops.fnArray, ops.argsArray, this.doc.lib.OPS);
    for (const b of all) {
      const x = b.x * from.width, y = b.y * from.height, w = Math.round(b.w * from.width), h = Math.round(b.h * from.height);
      const small = this.canvas(Math.min(120, w), Math.min(120, h)), g = small.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(from, x, y, w, h, 0, 0, small.width, small.height);
      if (!isPhoto(g.getImageData(0, 0, small.width, small.height).data, small.width, small.height, b.w * b.h >= WHOLE)) continue;
      const c = this.canvas(w, h);
      c.getContext('2d')!.drawImage(from, x, y, w, h, 0, 0, w, h);
      c.addClass('pdfr-photo');
      Object.assign(c.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
      out.push(c);
    }
    return out;
  }

  /** PDF.js lays the text out unseen, stretched to where the print is; that gives each word its place. */
  private async measure(p: PdfPage, drawn: HTMLCanvasElement, gone: () => boolean): Promise<void> {
    const items = await this.doc.items(this.page);
    if (this.doc.scanned(this.page)) return this.scan(gone);
    const scale = this.dims!.scale, viewport = p.getViewport({ scale }), d = this.el.ownerDocument;
    // On a sheet of its own size: the page may change its size meanwhile, as it does when the note opens beside it.
    const own = this.sheet.createDiv({ cls: 'pdfr-text' }), layer = own.createDiv({ cls: 'textLayer' });
    Object.assign(own.style, { width: `${viewport.width}px`, height: `${viewport.height}px` });
    layer.style.setProperty('--total-scale-factor', String(scale));
    try {
      const text = new this.doc.lib.TextLayer({ textContentSource: await p.getTextContent(), container: layer, viewport });
      await text.render();
      if (gone()) return;
      const wide = Math.min(1800, drawn.width), copy = this.canvas(wide, wide * drawn.height / drawn.width), g = copy.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(drawn, 0, 0, copy.width, copy.height);
      const px = g.getImageData(0, 0, copy.width, copy.height).data;
      const { left, top } = own.getBoundingClientRect(), W = viewport.width, H = viewport.height / scale, r = d.createRange(), out: Word[] = [];
      items.forEach((t, item) => {
        const node = text.textDivs[item]?.firstChild;
        if (!node) return;
        const line: Word[] = [];
        let flat = true;
        for (const m of t.str.matchAll(/\S+/g)) {
          r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length);
          const b = r.getBoundingClientRect(), upright = b.height < t.h * scale * 1.7;
          // Height from the type itself: the stand-in font's own box is taller for some fonts than for others.
          const y = upright ? { y: t.y / H, h: t.h / H } : { y: (b.top - top) / viewport.height, h: b.height / viewport.height };
          flat &&= upright;
          line.push({ item, from: m.index, to: m.index + m[0].length, box: { x: (b.left - left) / W, w: b.width / W, ...y } });
        }
        if (flat && line.length) this.fit(line, t.h / H, px, copy.width, copy.height);
        out.push(...line);
      });
      this.items = items; this.found = out; this.wordless = !out.length;
    } finally { own.remove(); }
  }

  /** The estimated words of one item, moved to where the print has its spaces. */
  private fit(words: Word[], h: number, px: Uint8ClampedArray, W: number, H: number): void {
    // From the line up to the top of the small letters: neither the line below nor a rule above gets in.
    const x0 = Math.floor(words[0].box.x * W), last = words.at(-1)!.box, x1 = Math.ceil((last.x + last.w) * W), base = (words[0].box.y + h * 0.8) * H;
    const from = Math.max(0, Math.round(base - h * H * 0.5)), to = Math.min(H, Math.round(base)), ink: boolean[] = [];
    for (let x = x0; x < x1; x++) { let n = false; for (let y = from; y < to && !n; y++) n = px[(y * W + Math.max(0, Math.min(W - 1, x))) * 4 + 1] < 170; ink.push(n); }
    fitWords(ink, words.map((w) => [w.box.x * W - x0, (w.box.x + w.box.w) * W - x0]), h * H).forEach(([a, b], i) => { words[i].box = { ...words[i].box, x: (a + x0) / W, w: (b - a) / W }; });
  }
}

/** The ink of a drawn page. */
export function look(from: HTMLCanvasElement): Ink {
  const c = from.ownerDocument.win.createEl('canvas');
  c.width = LOOK; c.height = ROWS * 6;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(from, 0, 0, c.width, c.height);
  return { ...inkOf(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), ratio: from.width / from.height };
}
