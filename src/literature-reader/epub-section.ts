/** One section of an EPUB on the screen: its text as elements made here, one by one, and where each of its words is. */
import { kept, scoped, type Node as Part, type Words } from '../core/epub-text.ts';
import { resolve } from '../core/epub-package.ts';
import { isDrawn } from '../core/pdf-ink.ts';
import { rows, type Row, type Word } from '../core/pdf-shape.ts';
import type { Span, TextItem } from '../core/pdf-text.ts';
import type { Box, Ink } from '../core/pdf-trim.ts';
import type { PageLink } from './engine.ts';
import type { Deep } from './epub-engine.ts';
import type { Dims, Sheet } from './page.ts';
import { sheetIn, takeOut } from './sheet.ts';

const MATHML = 'http://www.w3.org/1998/Math/MathML';

/** All books share one page: a number is given once, or two open books would dress each other. */
let given = 0;
/** The styles of a book, cut down to what carries meaning and kept to its own text. */
export class BookStyles {
  private book: Deep;
  private into: Document;
  private sheet: CSSStyleSheet | null;
  private known = new Map<string, string>();
  constructor(book: Deep, into: Document) { this.book = book; this.into = into; this.sheet = sheetIn(into); }

  /** The classes a section needs for its style files. */
  async of(file: string, styles: string[], own: string[]): Promise<string[]> {
    const out: string[] = [];
    for (const href of styles) {
      const path = resolve(file, href)?.file;
      if (!path) continue;
      if (!this.known.has(path)) { const a = await this.book.asset(file, href).catch(() => null); this.known.set(path, a ? this.add(new TextDecoder().decode(a.data)) : ''); }
      out.push(this.known.get(path)!);
    }
    for (const css of own) { if (!this.known.has(css)) this.known.set(css, this.add(css)); out.push(this.known.get(css)!); }
    return out.filter(Boolean);
  }
  private add(css: string): string {
    if (!this.sheet) return '';
    const name = `pdfr-css-${++given}`;
    try {
      const read = new this.into.defaultView!.CSSStyleSheet();
      read.replaceSync(css.replace(/@import[^;]*;/g, ''));
      for (const r of Array.from(read.cssRules) as CSSStyleRule[]) {
        if (!r.selectorText || !r.style) continue;
        for (const s of r.selectorText.includes('(') ? [r.selectorText] : r.selectorText.split(',')) {
          const to = scoped(s.trim(), `.pdfr-prose.${name}`), says = declarations(r.style, /(?:^|[\s>+~])img[^\s>+~]*$/.test(s.trim()));
          if (to && says) try { this.sheet.insertRule(`${to} { ${says} }`, this.sheet.cssRules.length); } catch { /* A selector the browser does not know. */ }
        }
      }
    } catch (e) { console.error('Literature Reader', e); }
    return name;
  }
  drop(): void { takeOut(this.into, this.sheet); }
}
function declarations(style: CSSStyleDeclaration, picture = false): string {
  const out: string[] = [];
  for (let i = 0; i < style.length; i++) { const v = kept(style[i], style.getPropertyValue(style[i]), picture); if (v) out.push(`${style[i]}: ${v}`); }
  return out.join('; ');
}

/** Print, a drawing or an equation on white: its paper takes the colour of yours, as in a PDF. A photograph stays as it is. */
function onPaper(img: HTMLImageElement): boolean {
  const { naturalWidth: w, naturalHeight: h } = img;
  if (h && h < 8) return true; // a line
  const c = img.ownerDocument.win.createEl('canvas'), g = (c.width = Math.min(120, w || 120), c.height = Math.min(120, h || 120), c.getContext('2d', { willReadFrequently: true }));
  if (!g) return false;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return isDrawn(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}

interface Piece { node: Text; at: number; len: number }

export class SectionEl implements Sheet {
  readonly page: number;
  readonly el: HTMLElement;
  readonly sheet: HTMLElement;
  readonly book = true;
  crop: Box = { x: 0, y: 0, w: 1, h: 1 };
  items: TextItem[] = [];
  links: Pick<PageLink, 'url' | 'dest'>[] = [];
  scale = 0; flat = 1; wordless = false; over = false;
  private from: Deep;
  private styles: BookStyles;
  private gone = false;
  private pieces: Piece[][] = [];
  private urls: string[] = [];
  private all: Word[] | null = null;
  /** Of each paragraph, in pixels of the section; and letters against pixels, for finding a place again. */
  private boxes: { x: number; y: number; w: number; h: number }[] = [];
  private points: [number, number][] = [];
  private measured = '';

  constructor(book: Deep, styles: BookStyles, page: number, into: HTMLElement) {
    this.from = book; this.styles = styles; this.page = page;
    this.el = into.createDiv({ cls: 'pdfr-page pdfr-section' });
    this.el.dataset.page = String(page);
    this.sheet = this.el.createDiv({ cls: 'pdfr-sheet' });
  }
  place(d: Dims): void { Object.assign(this.el.style, { left: `${d.left}px`, top: `${d.top}px`, width: `${d.w}px`, height: `${d.h}px` }); }

  async draw(seen: (ink: Ink) => void): Promise<void> {
    if (this.scale) return;
    try {
      const s = await this.from.section(this.page), names = await this.styles.of(s.file, s.styles, s.own);
      if (this.gone) return;
      const text = createDiv({ cls: ['pdfr-prose', 'markdown-rendered', ...names] });
      if (this.from.about.language) text.lang = this.from.about.language;
      this.pieces = s.items.map(() => []);
      this.build(s.root, text, s.file);
      // Asked before it was drawn, it had no words.
      this.items = s.items; this.all = null; this.sheet.prepend(text);
    } catch (e) {
      if (this.gone) return;
      console.error('Literature Reader', e);
      this.sheet.createDiv({ cls: 'pdfr-broken', text: 'This section cannot be shown.' });
    }
    this.scale = 1;
    this.el.addClass('is-drawn');
    seen({} as Ink);
  }

  private build(from: Part, into: Element, file: string): void {
    const d = into.ownerDocument;
    for (const k of from.kids) {
      if (!('tag' in k)) { this.say(k, into, d); continue; }
      if (k.unseen) continue;
      if (k.tag === 'img') { this.picture(k, into as HTMLElement, file); continue; }
      const math = k.tag.startsWith('math:'), e = math ? d.createElementNS(MATHML, k.tag.slice(5)) : d.win.createEl(k.tag as keyof HTMLElementTagNameMap);
      for (const [name, v] of Object.entries(k.attrs)) {
        if (name === 'href') this.link(e as HTMLElement, v, file);
        else if (name === 'style') this.style(e as HTMLElement, v);
        else e.setAttribute(name, v);
      }
      this.build(k, e, file);
      // One row without a heading is no table: it holds an equation and its number.
      if (k.tag === 'table' && e.querySelectorAll('tr').length === 1 && !e.querySelector('th, caption')) e.classList.add('pdfr-plain');
      into.appendChild(e);
    }
  }
  private style(e: HTMLElement, v: string): void { const read = e.ownerDocument.win.createEl('i').style; read.cssText = v; const says = declarations(read, e.tagName === 'IMG'); if (says) e.style.cssText = says; }
  private say(w: Words, into: Element, d: Document): void {
    const node = d.createTextNode(w.text);
    into.appendChild(node);
    if (w.item >= 0) this.pieces[w.item]?.push({ node, at: w.at, len: w.text.length });
  }
  private link(e: HTMLElement, href: string, file: string): void {
    const url = /^(?:https?|mailto):/i.test(href) ? href : undefined, dest = url ? null : resolve(file, href);
    if (!url && !dest) return;
    e.dataset.link = String(this.links.length); e.classList.add('pdfr-a');
    if (url) e.setAttribute('aria-label', url.length > 90 ? `${url.slice(0, 88)}…` : url);
    this.links.push(url ? { url } : { dest });
  }
  private picture(k: Part, into: HTMLElement, file: string): void {
    const img = into.createEl('img', { attr: { alt: k.attrs.alt ?? '' } });
    if (k.attrs.class) img.className = k.attrs.class;
    if (k.attrs.style) this.style(img, k.attrs.style);
    // A cover has a paper of its own, even in black and white: in the dark it would be a negative.
    let cover = false;
    img.addEventListener('load', () => { if (!cover && onPaper(img)) img.classList.add('pdfr-drawn'); });
    const show = (data: BlobPart, type: string): void => { if (this.gone) return; const url = URL.createObjectURL(new Blob([data], { type })); this.urls.push(url); img.src = url; };
    if (k.svg) { show(k.svg.includes('xmlns=') ? k.svg : k.svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'), 'image/svg+xml'); return; }
    if (k.attrs.src) Promise.all([this.from.asset(file, k.attrs.src), this.from.face()]).then(([a, face]) => { cover = !!a && a.path === face; if (a?.type) show(a.data, a.type); }, () => undefined);
  }

  /** Where everything is, after its width or the way it is set (`set`) has changed. */
  measure(set = ''): number {
    const o = this.sheet.getBoundingClientRect(), key = `${o.width} ${o.height} ${set}`;
    if (key === this.measured || !this.scale || !o.width) return o.height;
    this.measured = key; this.flat = 800 / Math.max(1, o.height);
    const r = this.el.ownerDocument.createRange();
    let last = 0;
    this.points = [[0, 0]];
    this.boxes = this.items.map((t, i) => {
      const p = this.pieces[i];
      if (!p.length) return { x: 0, y: last, w: 0, h: 0 };
      r.setStart(p[0].node, 0); r.setEnd(p.at(-1)!.node, p.at(-1)!.len);
      const b = r.getBoundingClientRect(), box = { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height };
      // The cells of a table stand beside each other: a place further on is never higher up.
      for (const [y, px] of [[t.y, box.y], [t.y + t.str.length, box.y + box.h]]) { last = Math.max(last, px); this.points.push([y, last]); }
      return box;
    });
    const end = this.items.at(-1);
    this.points.push([end ? end.y + end.str.length + 30 : 1, Math.max(last, o.height)]);
    return o.height;
  }
  /** From a part of its letters to a part of its height, and back. */
  toHeight(y: number): number { return this.through(y, 0, 1); }
  toLetters(y: number): number { return this.through(y, 1, 0); }
  private through(v: number, a: 0 | 1, b: 0 | 1): number {
    const p = this.points, end = p.at(-1);
    if (!end || v <= 0 || v >= 1) return v;
    const want = v * end[a];
    let i = p.findIndex((x) => x[a] >= want);
    if (i < 1) i = 1;
    const [from, to] = [p[i - 1], p[i]], part = to[a] === from[a] ? 0 : (want - from[a]) / (to[a] - from[a]);
    return (from[b] + part * (to[b] - from[b])) / end[b];
  }

  words(): Word[] {
    return this.all ??= this.items.flatMap((t, item) => Array.from(t.str.matchAll(/\S+/g), (m): Word => ({ item, from: m.index, to: m.index + m[0].length, box: { x: 0, y: 0, w: 0, h: 0 } })));
  }
  near(x: number, y: number): number {
    const o = this.sheet.getBoundingClientRect(), px = x * o.width, py = y * o.height, far = (b: { x: number; y: number; w: number; h: number }): number => Math.hypot(Math.max(b.x - px, 0, px - b.x - b.w), Math.max(b.y - py, 0, py - b.y - b.h) * 2.4);
    let item = -1, least = Infinity;
    this.boxes.forEach((b, i) => { const d = this.pieces[i]?.length ? far(b) : Infinity; if (d < least) { least = d; item = i; } });
    let best = -1;
    least = Infinity;
    const all = this.words(), first = all.findIndex((w) => w.item === item);
    for (let i = first; i >= 0 && all[i]?.item === item; i++) for (const r of this.rects(item, all[i].from, all[i].to)) {
      const d = far({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
      if (d < least) { least = d; best = i; }
    }
    return best;
  }
  private rects(item: number, from: number, to: number): DOMRect[] {
    const r = this.el.ownerDocument.createRange(), out: DOMRect[] = [];
    for (const p of this.pieces[item] ?? []) {
      const a = Math.max(0, from - p.at), b = Math.min(p.len, to - p.at);
      if (b <= a) continue;
      r.setStart(p.node, a); r.setEnd(p.node, b);
      out.push(...Array.from(r.getClientRects()).filter((x) => x.width > 0.5));
    }
    return out;
  }
  /** Some letters of a paragraph, for the browser to mark. */
  range(item: number, from: number, to: number): Range | null {
    const p = this.pieces[item], a = p?.find((x) => x.at + x.len > from), b = p?.filter((x) => x.at < to).at(-1);
    if (!a || !b) return null;
    const r = this.el.ownerDocument.createRange();
    r.setStart(a.node, Math.max(0, from - a.at)); r.setEnd(b.node, Math.min(b.len, to - b.at));
    return r;
  }
  rows(r: Span): Row[] {
    const o = this.sheet.getBoundingClientRect(), W = o.width || 1, H = o.height || 1, out: Row[] = [];
    for (let i = r.from.item; i <= Math.min(r.to.item, this.items.length - 1); i++) {
      // Both ways in parts of the width, as on a page; only then in parts of its own height.
      const of = this.rects(i, i === r.from.item ? r.from.offset : 0, i === r.to.item ? r.to.offset : this.items[i].str.length).map((b): Word => ({ item: 0, from: 0, to: 1, box: { x: (b.left - o.left) / W, y: (b.top - o.top) / W, w: b.width / W, h: b.height / W } }));
      out.push(...rows(of, { from: { item: 0, offset: 0 }, to: { item: 0, offset: 1 } }).map((l) => ({ ...l, y0: l.y0 * W / H, y1: l.y1 * W / H })));
    }
    return out;
  }
  /** Other words in the same paragraphs: of a transcript you have corrected. */
  retell(items: TextItem[]): void {
    if (!this.scale) return; // it will be drawn as it is now
    items.forEach((t, i) => {
      const p = this.pieces[i];
      if (p?.length !== 1 || t.str === this.items[i].str) return;
      p[0].node.data = t.str; p[0].len = t.str.length; p[0].node.parentElement?.classList.toggle('is-bare', !t.str);
    });
    this.items = items; this.all = null; this.measured = '';
  }
  lines(r: Span): Row[] { return this.rows(r); }
  grown(b: Box): Box { return b; }
  async reread(): Promise<void> { /* Nothing is read off a picture here. */ }
  drop(): void { this.gone = true; this.el.remove(); for (const u of this.urls) URL.revokeObjectURL(u); }
}
