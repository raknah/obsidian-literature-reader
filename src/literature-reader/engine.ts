/**
 * Obsidian's own PDF.js, and the check that everything undocumented this plugin leans on is there. Established in
 * Obsidian 1.16.2: `loadPdfJs` is documented, `app.viewRegistry` is not.
 */
import { edgeLines, type Printed } from '../core/pdf-pages.ts';
import { loadPdfJs, type App } from 'obsidian';
import type { Box } from '../core/pdf-trim.ts';
import { Spaces } from '../core/pdf-spaces.ts';
import { scanItems, type ScanLine } from '../core/pdf-scan.ts';
import { toItems, Vocabulary, type Span, type Spot, type TextItem } from '../core/pdf-text.ts';
import type { Drawing, OutlineItem, PdfDocument, PdfLib } from './pdfjs.ts';

/** Where Obsidian keeps the files PDF.js asks for: fonts, character maps, image decoders. */
const LIB = '/lib/pdfjs/';

/** What stands in the way of opening PDFs here; [] means ready. */
export function missing(app: App): string[] {
  const a = app as unknown as { plugins?: { enabledPlugins?: Set<string> }; viewRegistry?: Record<string, unknown> }, out: string[] = [];
  if (a.plugins?.enabledPlugins?.has?.('pdf-plus')) out.push('PDF++ is on');
  for (const f of ['unregisterExtensions', 'registerExtensions']) if (typeof a.viewRegistry?.[f] !== 'function') out.push(`viewRegistry.${f}`);
  if (typeof loadPdfJs !== 'function') out.push('loadPdfJs');
  return out;
}

export class DocError extends Error {
  kind: 'password' | 'damaged' | 'locked';
  constructor(kind: DocError['kind']) { super(kind); this.kind = kind; }
}

/** A link printed in the PDF; the box in fractions of the page. */
export interface PageLink { box: Box; url?: string; dest?: unknown }

export interface Heading { title: string; depth: number; page: number; /** In a book without pages: the place in its section, and how far down that is. */ at?: Spot; y?: number }

/** What the reader needs of what it shows, a PDF or an EPUB. */
export type Source = Pick<Doc, 'pages' | 'labels' | 'outline' | 'meta' | 'hyphenated' | 'divided' | 'spaces' | 'nonsense' | 'bare' | 'scanned' | 'known' | 'attach' | 'items' | 'sizes' | 'size' | 'rect' | 'box' | 'picture' | 'landing' | 'edges' | 'words' | 'close'> & {
  /** Small pictures of its pages. */ thumb?: Doc['thumb'];
  look?: Doc['look']; /** The picture on its cover, as the publisher put it in. */ cover?(): Promise<{ data: ArrayBuffer; ext: string } | null>;
  /** Its pages are whole chapters: a place in one is counted by letters. */ deep?: boolean;
  /** Its places are moments; its list of contents only says what is said when, and names no chapters. */ timed?: boolean;
  /** Knows itself what a callout says of a place. */ label?(page: number, at?: Spot): Printed;
  /** Where its words can be corrected, a link counts letters as they were first: a place for a link, one out of a link, and a quotation found again. `part`: it goes on in another section. */
  toLink?(page: number, r: Span): Span; fromLink?(page: number, r: Span): Span | null; locate?(quote: string, page: number, r: Span, part: boolean): { page: number; range: Span } | null };
/** How far down its page a letter stands, in the measure of its items. */
export const down = (doc: Pick<Source, 'deep'>, t: TextItem, offset: number): number => t.y + (doc.deep ? Math.min(offset, t.str.length) : 0);

/** Knows a PDF again whatever it is called and wherever it lies: its size, first and last 64 KB. */
export async function fingerprint(data: ArrayBuffer): Promise<string> {
  const n = 65536, head = new Uint8Array(data.slice(0, n)), tail = new Uint8Array(data.slice(Math.max(0, data.byteLength - n)));
  const all = new Uint8Array(8 + head.length + tail.length);
  new DataView(all.buffer).setFloat64(0, data.byteLength);
  all.set(head, 8); all.set(tail, 8 + head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** One open PDF. Pages are counted from 1. */
export class Doc {
  readonly pages: number;
  readonly pdf: PdfDocument;
  readonly lib: PdfLib;
  labels: string[] | null = null;
  outline: Heading[] = [];
  meta: { title?: string; author?: string } = {};
  /** Words the document writes with a hyphen inside a line; a word divided at a line end is then known to have one. */
  private withHyphen = new Set<string>();
  hyphenated = (word: string): boolean => this.withHyphen.has(word.toLowerCase());
  /** Words divided at a line end where the file has lost the hyphen. */
  private vocabulary = new Vocabulary();
  divided = (a: string, b: string): boolean => this.vocabulary.divided(a, b);
  /** Spaces between words set close together, from the pages drawn so far. */
  readonly spaces = new Spaces(this.vocabulary);
  /** Whether a line of a scan's own text says nothing; false until the whole document has been read. */
  nonsense(line: string): boolean { return this.texts.size >= this.pages && this.vocabulary.nonsense(line); }
  private texts = new Map<number, Promise<TextItem[]>>();
  /** Pages the PDF has no text for, as far as they have been looked at. */
  readonly bare = new Set<number>();
  /** What Tesseract read of them. */
  private scans = new Map<number, TextItem[]>();
  /** Whether the text of this page is Tesseract's. */
  scanned(page: number): boolean { return !!this.scans.get(page)?.length; }
  /** Pages it has read, those that turned out to have no text too. A page with text of its own keeps that. */
  known(page: number): boolean { return this.scans.has(page); }
  attach(page: number, lines: ScanLine[]): void {
    if (page > this.pages) return;
    this.scans.set(page, scanItems(lines)); this.texts.delete(page);
  }

  private constructor(lib: PdfLib, pdf: PdfDocument) { this.lib = lib; this.pdf = pdf; this.pages = pdf.numPages; }

  /** Takes the buffer over: PDF.js hands it to its worker. */
  static async open(data: ArrayBuffer): Promise<Doc> {
    const lib = await loadPdfJs() as PdfLib;
    let pdf: PdfDocument;
    try {
      pdf = await lib.getDocument({ data: new Uint8Array(data), cMapUrl: `${LIB}cmaps/`, cMapPacked: true, standardFontDataUrl: `${LIB}standard_fonts/`, wasmUrl: `${LIB}wasm/`, iccUrl: `${LIB}iccs/`, isEvalSupported: false, verbosity: 0 }).promise;
    } catch (e) { throw new DocError((e as Error | null)?.name === 'PasswordException' ? 'password' : 'damaged'); }
    const doc = new Doc(lib, pdf);
    const [labels, outline, meta] = await Promise.all([pdf.getPageLabels().catch(() => null), doc.headings().catch(() => []), pdf.getMetadata().catch(() => null)]);
    doc.labels = labels;
    doc.outline = outline;
    doc.meta = { title: meta?.info?.Title || undefined, author: meta?.info?.Author || undefined };
    return doc;
  }

  async items(page: number): Promise<TextItem[]> {
    let t = this.texts.get(page);
    if (!t) {
      t = (async () => {
        const p = await this.pdf.getPage(page), c = await p.getTextContent();
        const own = toItems(c.items, p.getViewport({ scale: 1 }).transform), bare = own.reduce((n, i) => n + i.str.replace(/\s+/g, '').length, 0) < 20;
        if (bare) this.bare.add(page);
        const items = bare && this.scans.has(page) ? this.scans.get(page)! : own;
        this.vocabulary.add(items);
        for (const i of items) for (const w of i.str.match(/[\p{L}\p{M}\p{N}'’]+(?:[-‐][\p{L}\p{M}\p{N}'’]+)+/gu) ?? []) this.withHyphen.add(w.toLowerCase());
        return items;
      })();
      t.catch(() => this.texts.delete(page));
      this.texts.set(page, t);
    }
    return t;
  }

  /** Width and height of every page in points, turned as it is read; 614 of them take about 40 ms. */
  async sizes(): Promise<{ w: number; h: number }[]> {
    return Promise.all(Array.from({ length: this.pages }, async (_, i) => {
      try { const v = (await this.pdf.getPage(i + 1)).getViewport({ scale: 1 }); return { w: v.width, h: v.height }; } catch { return { w: 612, h: 792 }; }
    }));
  }

  async size(page: number): Promise<{ w: number; h: number }> { const v = (await this.pdf.getPage(page)).getViewport({ scale: 1 }); return { w: v.width, h: v.height }; }

  /** A box in fractions of the page as a link has it: left, bottom, right, top in the PDF's own points; and back. */
  async rect(page: number, b: Box): Promise<[number, number, number, number]> {
    const v = (await this.pdf.getPage(page)).getViewport({ scale: 1 }), [m, n, o, p, e, f] = v.transform, d = m * p - n * o;
    const at = (x: number, y: number): [number, number] => { const X = x * v.width - e, Y = y * v.height - f; return [(p * X - o * Y) / d, (m * Y - n * X) / d]; };
    const [x0, y0] = at(b.x, b.y), [x1, y1] = at(b.x + b.w, b.y + b.h);
    return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)].map((v) => Math.round(v)) as [number, number, number, number];
  }
  async box(page: number, r: [number, number, number, number]): Promise<Box> {
    const v = (await this.pdf.getPage(page)).getViewport({ scale: 1 }), [m, n, o, p, e, f] = v.transform;
    const at = (x: number, y: number): [number, number] => [(m * x + o * y + e) / v.width, (n * x + p * y + f) / v.height];
    const [x0, y0] = at(r[0], r[1]), [x1, y1] = at(r[2], r[3]);
    return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
  }

  /** Asks something of a small picture of a page. */
  async look(page: number, ask: (px: Uint8ClampedArray, w: number, h: number, whole: boolean) => boolean): Promise<boolean> {
    const p = await this.pdf.getPage(page), viewport = p.getViewport({ scale: 160 / p.getViewport({ scale: 1 }).width }), canvas = activeWindow.createEl('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    const g = canvas.getContext('2d')!;
    await p.render({ canvas, canvasContext: g, viewport }).promise;
    return ask(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, true);
  }

  /** A small picture of a whole page, `width` pixels across, on a canvas of the caller's; `cancel` makes `done` fail. */
  thumb(page: number, width: number, canvas: HTMLCanvasElement): { done: Promise<void>; cancel(): void } {
    let task: Drawing | null = null, stopped = false;
    const done = (async () => {
      const p = await this.pdf.getPage(page);
      if (stopped) throw new Error('cancelled');
      const viewport = p.getViewport({ scale: width / p.getViewport({ scale: 1 }).width });
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      task = p.render({ canvas, canvasContext: canvas.getContext('2d'), viewport });
      await task.promise;
      // Six hundred pages looked at would otherwise all keep their pictures' parts.
      p.cleanup?.();
    })();
    return { done, cancel: () => { stopped = true; task?.cancel(); } };
  }

  /** Part of a page as a picture, sharp enough for a Retina screen. */
  async picture(page: number, b: Box): Promise<ArrayBuffer> {
    const p = await this.pdf.getPage(page), one = p.getViewport({ scale: 1 }), scale = Math.min(4, Math.max(2, 1600 / (b.w * one.width))), full = p.getViewport({ scale });
    const canvas = activeWindow.createEl('canvas');
    canvas.width = Math.round(b.w * full.width); canvas.height = Math.round(b.h * full.height);
    const viewport = p.getViewport({ scale, offsetX: -b.x * full.width, offsetY: -b.y * full.height });
    await p.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.9));
    if (!blob) throw new Error('no picture');
    return blob.arrayBuffer();
  }

  /** A page as Tesseract likes it: 300 dots an inch, if that is not absurd. */
  async png(page: number): Promise<{ png: ArrayBuffer; px: number; pt: number }> {
    const p = await this.pdf.getPage(page), one = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: Math.min(3600, Math.max(1500, one.width / 72 * 300)) / one.width }), canvas = activeWindow.createEl('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    await p.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    const px = canvas.width, blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    canvas.width = canvas.height = 0; p.cleanup?.();
    if (!blob) throw new Error('no picture');
    return { png: await blob.arrayBuffer(), px, pt: one.width };
  }

  /** Three levels of the contents list; an entry whose target is broken is left out. */
  private async headings(): Promise<Heading[]> {
    const out: Heading[] = [];
    const walk = async (list: OutlineItem[] | null | undefined, depth: number): Promise<void> => {
      for (const o of list ?? []) {
        const page = await this.target(o.dest);
        if (page) out.push({ title: String(o.title ?? '').replace(/[^ -\u{10ffff}]+/gu, ' ').trim(), depth, page });
        if (depth < 2) await walk(o.items, depth + 1);
      }
    };
    await walk(await this.pdf.getOutline(), 0);
    return out;
  }

  /** The links of a page: to a web or mail address, or to a place in this PDF, which is looked up when you click. */
  async links(page: number): Promise<PageLink[]> {
    const out: PageLink[] = [];
    for (const a of await (await this.pdf.getPage(page)).getAnnotations()) {
      if (a.subtype !== 'Link' || !Array.isArray(a.rect)) continue;
      const url = typeof a.url === 'string' && /^(?:https?|mailto):/i.test(a.url) ? a.url : undefined;
      if (url || a.dest) out.push({ box: await this.box(page, a.rect), url, dest: url ? undefined : a.dest });
    }
    return out;
  }

  /** Where a link leads: the page and, if it says so, the place on it in points from the top left. */
  async landing(dest: unknown): Promise<{ page: number; x?: number; y?: number } | null> {
    const d = await this.explicit(dest), page = await this.target(d);
    if (!d || !page || page > this.pages) return null;
    const kind = (d[1] as { name?: string } | null | undefined)?.name, [x, y] = kind === 'XYZ' ? [d[2], d[3]] : kind === 'FitH' || kind === 'FitBH' ? [null, d[2]] : kind === 'FitR' ? [d[2], d[5]] : [null, null];
    if (typeof y !== 'number') return { page };
    const left = typeof x === 'number' ? x : 0, b = await this.box(page, [left, y, left, y]), s = await this.size(page);
    return { page, x: typeof x === 'number' ? b.x * s.w : undefined, y: b.y * s.h };
  }
  private async explicit(dest: unknown): Promise<unknown[] | null> { try { return ((typeof dest === 'string' ? await this.pdf.getDestination(dest) : dest) ?? null) as unknown[] | null; } catch { return null; } }

  private async target(dest: unknown): Promise<number | null> {
    try {
      const d = await this.explicit(dest);
      if (!d) return null;
      return typeof d[0] === 'number' ? d[0] + 1 : (await this.pdf.getPageIndex(d[0])) + 1;
    } catch { return null; }
  }

  /** The first and last lines of every page, for the numbers printed there; null if it is not wanted any more. */
  async edges(gone: () => boolean = () => false): Promise<string[][] | null> {
    const out: string[][] = [];
    for (let p = 1; p <= this.pages && !gone(); p += 20) out.push(...await Promise.all(Array.from({ length: Math.min(20, this.pages - p + 1) }, (_, i) => this.items(p + i).then(edgeLines, () => []))));
    return gone() ? null : out;
  }
  /** The text of every page, with its lines. */
  words(): Promise<string[]> { return Promise.all(Array.from({ length: this.pages }, (_, i) => this.items(i + 1).then((t) => t.map((x) => x.str + (x.hasEOL ? '\n' : '')).join(''), () => ''))); }
  close(): void { this.texts.clear(); void this.pdf.destroy?.(); void this.pdf.loadingTask?.destroy?.(); }
}
