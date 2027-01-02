/** The reader on an EPUB: one column of text as wide as your notes, in their type, with the same map, pen and marks as a PDF. */
import { quoteOf } from '../core/epub-text.ts';
import { spread } from '../core/pdf-layout.ts';
import type { Part } from '../core/pdf-layers.ts';
import type { Printed } from '../core/pdf-pages.ts';
import { cited } from '../core/pdf-source.ts';
import type { Spot } from '../core/pdf-text.ts';
import { BOOK_LOOK, bookLook, changed, graded, percent, RANGES, roomOf, stepped, styleOf, within, type BookLook, type Grades, type Paper, WEIGHTS } from '../core/reading-look.ts';
import type { Source } from './engine.ts';
import { Book, type Deep } from './epub-engine.ts';
import { BookStyles, SectionEl } from './epub-section.ts';
import { gradesIn, type Card } from './look.ts';
import type { Picked, Quoting } from './pen.ts';
import { BOOK, GAP, LEFT, MAP, ReaderView, TOP, WHOLE, type Place } from './view.ts';

export class EpubView extends ReaderView {
  readonly noun: string = 'book';
  protected most = 24;
  /** Between two of its sections. */
  protected readonly gap: number = GAP;
  private styles: BookStyles | null = null;
  private watch: ResizeObserver | null = null;
  /** Heights that have been seen, in pixels, and for which width and size. */
  private heights = new Map<number, number>();
  private set = { w: 0, room: 1 };
  /** Pixels of a line at the usual width, and of the pane. */
  private line1 = { usual: 700, most: 700 };
  /** Where you were last taken, until you scroll: sections above and below find their height only later. */
  private aimed: { at: Place; dy: number } | null = null;
  private stood = 0;
  private going = 0;

  async onOpen(): Promise<void> {
    await super.onOpen();
    // A style sheet belongs to one window: in another the book is set again.
    this.contentEl.onWindowMigrated?.(() => { if (this.doc) this.anchored(() => { this.dress(this.epub); for (const s of this.drawn.values()) s.drop(); this.drawn.clear(); this.layout(); }); });
  }
  private dress(book: Deep): void {
    this.styles?.drop(); this.styles = new BookStyles(book, this.contentEl.ownerDocument);
    this.watch?.disconnect(); this.watch = new (this.contentEl.win as Window & { ResizeObserver: typeof ResizeObserver }).ResizeObserver(() => { this.contentEl.win.requestAnimationFrame(() => { if (this.doc && this.contentEl.clientWidth && this.grown()) this.anchored(() => this.layout()); }); });
  }
  getViewType(): string { return BOOK; }
  getIcon(): string { return 'book-open'; }
  canAcceptExtension(ext: string): boolean { return ext === 'epub'; }
  get epub(): Deep { return this.doc as Deep; }
  protected unpack(data: ArrayBuffer): Promise<Deep> { return Book.open(data); }

  protected async read(data: ArrayBuffer): Promise<Source> {
    const book = await this.unpack(data);
    this.heights.clear(); this.aimed = null; this.set = { w: 0, room: 1 };
    this.dress(book);
    return book;
  }
  async onUnloadFile(): Promise<void> {
    this.watch?.disconnect(); this.watch = null;
    await super.onUnloadFile();
    this.styles?.drop(); this.styles = null;
  }
  protected make(page: number): SectionEl {
    const s = new SectionEl(this.epub, this.styles!, page, this.inner);
    this.watch?.observe(s.sheet);
    return s;
  }
  private get sections(): SectionEl[] { return [...this.drawn.values()] as SectionEl[]; }
  /** A picture has come in, or a typeface. */
  private grown(): boolean { return this.sections.some((s) => s.scale && Math.abs((this.heights.get(s.page) ?? 0) - s.sheet.getBoundingClientRect().height) > 0.5); }
  protected inked(): void { this.anchored(() => this.layout()); }

  /** What the map on the right takes of a pane this wide. */
  protected map(_width: number): number { return MAP; }

  protected layout(): void {
    const l = this.look, width = this.scroll.clientWidth, map = this.map(width), room = Math.max(120, width - map - 2 * LEFT), takes = roomOf(l);
    const line = parseFloat(this.contentEl.ownerDocument.defaultView!.getComputedStyle(this.contentEl).getPropertyValue('--file-line-width')) || 700, w = Math.min(room, line * l.size * l.width);
    this.line1 = { usual: line * l.size, most: room };
    // What was seen at another width says how tall it is now, about.
    if (this.set.w && (w !== this.set.w || takes !== this.set.room)) for (const [p, h] of this.heights) this.heights.set(p, h * (this.set.w / w) * (takes / this.set.room));
    this.set = { w, room: takes };
    const style = styleOf(l, this.grades), stamp = JSON.stringify(style);
    for (const [k, v] of Object.entries(style)) if (v === null) this.inner.style.removeProperty(k); else this.inner.style.setProperty(k, v);
    this.inner.toggleClass('pdfr-faced', !!l.font); this.inner.toggleClass('pdfr-spaced', l.par !== null);
    this.inner.toggleClass('pdfr-weighed', style['--pdfr-weight'] !== null); this.inner.toggleClass('pdfr-bolder', style['--pdfr-bold'] !== null);
    const there = this.sections.filter((s) => s.scale);
    for (const s of there) s.el.style.width = `${w}px`;
    for (const s of there) this.heights.set(s.page, s.measure(stamp));
    const seen = [...this.heights].reduce((n, [p, h]) => ({ h: n.h + h, y: n.y + this.sizes[p - 1].h }), { h: 0, y: 0 }), per = seen.y > 2000 ? seen.h / seen.y : this.font().em ** 2 * 0.85 * takes / BOOK_LOOK.line / w;
    const left = Math.max(LEFT, (width - w) / 2 - (map ? 8 : 0)), pages = this.sizes.map((s, i) => ({ left, w, h: this.heights.get(i + 1) ?? Math.max(40, s.h * per), scale: 1, crop: WHOLE })), { tops, total } = spread(pages, TOP, this.gap);
    this.dims = pages.map((p, i) => ({ ...p, top: tops[i] }));
    this.inner.style.height = `${total + this.scroll.clientHeight * 0.5}px`;
    for (const s of this.sections) s.place(this.dims[s.page - 1]);
    this.drawHighlights(); this.drawHits(); this.selecting?.draw();
  }

  // ---- how it is set: the same for every book ----

  private get look(): BookLook { return bookLook(this.host.data.book ?? { size: this.host.data.size }); }
  private get grades(): Grades { const { font } = this.look; return gradesIn(font ? `"${font}"` : getComputedStyle(this.contentEl).getPropertyValue('--font-interface') || 'sans-serif', this.contentEl.ownerDocument); }
  private keep(more: Partial<BookLook>): void {
    this.host.data.book = changed({ ...this.look, ...more });
    this.dressPaper(); this.anchored(() => this.layout());
    this.host.later(); this.host.relook?.(this);
  }
  larger(steps: number): void {
    const to = stepped(this.look.size, steps, RANGES.size);
    if (to === null) return;
    if (this.doc) this.keep({ size: to }); else { this.host.data.book = changed({ ...this.look, size: to }); this.host.later(); }
  }
  protected resized(): boolean { return this.look.size !== BOOK_LOOK.size; }
  usual(): void { if (this.doc && this.resized()) { this.keep({ size: BOOK_LOOK.size }); this.card.draw(); } }
  /** The fingers need not end on a round size; the book is set anew only when it is another. */
  private pinched = 0;
  protected pinch(by: number): void {
    const now = this.look.size;
    this.pinched = Math.min(0.3, Math.max(-0.3, this.pinched + Math.log(by)));
    const to = within(Math.round(now * Math.exp(this.pinched) * 20) / 20, RANGES.size);
    if (to !== now) { this.pinched = 0; this.keep({ size: to }); }
  }
  protected paper(): Paper { return this.look.paper; }
  protected setPaper(paper: Paper): void { this.host.data.book = changed({ ...this.look, paper }); }
  protected options(c: Card): void {
    const l = this.look, by = (k: 'line' | 'par' | 'letters' | 'words', dir: number, from: number): (() => void) | null => { const to = stepped(from, dir, RANGES[k]); return to === null ? null : () => this.keep({ [k]: to }); };
    const size = (dir: number): (() => void) | null => (stepped(l.size, dir, RANGES.size) === null ? null : () => this.larger(dir));
    c.size(percent(l.size), size(-1), size(1), this.resized() ? () => this.usual() : null, 'every book');
    c.fonts(l.font, (font) => this.keep({ font }));
    // Not chosen, it is that of your notes, which the theme sets.
    const g = this.grades, text = this.inner.querySelector<HTMLElement>('.pdfr-prose'), at = graded(l.weight ?? (Number(text && getComputedStyle(text).fontWeight) || 400), g), weight = (dir: number): (() => void) | null => { const to = g.all[g.all.indexOf(at) + dir]; return to ? () => this.keep({ weight: to }) : null; };
    c.step('Weight', WEIGHTS[at], weight(-1), weight(1));
    c.step('Lines', l.line.toFixed(1), by('line', -1, l.line), by('line', 1, l.line));
    // In a narrow pane the line is as long as it can be: one step narrower begins there, and wider does nothing.
    const { usual, most } = this.line1, wide = Math.min(l.width, most / usual), width = (dir: number): (() => void) | null => { const to = stepped(wide, dir, RANGES.width); return to === null || (dir > 0 && l.width * usual >= most) ? null : () => this.keep({ width: to }); };
    c.step('Width', percent(wide), width(-1), width(1));
    c.paper(l.paper, (p) => this.takePaper(p));
    c.more(() => {
      c.step('Paragraphs', l.par === null ? 'as set' : l.par.toFixed(1), by('par', -1, l.par ?? 0.8), by('par', 1, l.par ?? 0.8));
      c.step('Letters', l.letters ? `+${Math.round(l.letters * 100)} %` : '0', by('letters', -1, l.letters), by('letters', 1, l.letters));
      c.step('Words', l.words ? `+${Math.round(l.words * 100)} %` : '0', by('words', -1, l.words), by('words', 1, l.words));
      c.pick('Right edge', [{ is: 'left', text: 'Ragged' }, { is: 'both', text: 'Straight' }], l.align, (align) => this.keep({ align }));
      c.toggle('Divide words', l.hyphens, (hyphens) => this.keep({ hyphens }));
    }, 'More spacing');
    c.reset(Object.keys(changed(l)).length ? () => this.keep({ ...BOOK_LOOK }) : null);
  }

  // ---- places: letters in the note and in what is kept, pixels on the screen ----

  place(dy = 0): Place { const p = super.place(dy); return { page: p.page, y: (this.drawn.get(p.page) as SectionEl | undefined)?.toLetters(p.y) ?? p.y }; }
  protected offset(at: Place): number { return super.offset({ page: at.page, y: (this.drawn.get(at.page) as SectionEl | undefined)?.toHeight(at.y) ?? at.y }); }
  protected stand(at: Place, dy = 0): void { this.aimed = { at, dy }; super.stand(at, dy); this.stood = this.scroll.scrollTop; }
  protected anchored(change: () => void): void {
    const h = this.scroll.clientHeight, a = this.aimed ?? { at: this.place(h * 0.35), dy: h * 0.35 };
    change();
    if (this.going) this.aimed = a; else this.stand(a.at, a.dy);
    this.update();
  }
  protected scrolled(): void {
    if (!this.going && this.aimed && Math.abs(this.scroll.scrollTop - this.stood) > 1) this.aimed = null;
    super.scrolled();
  }
  async go(page: number, y?: number): Promise<void> {
    if (!this.doc) return;
    const n = Math.min(Math.max(1, page), this.doc.pages), a = this.aimed = y === undefined ? { at: { page: n, y: 0 }, dy: TOP } : { at: { page: n, y }, dy: this.scroll.clientHeight * 0.33 };
    this.going++;
    try { await super.go(page, y); } finally { this.going--; }
    if (this.doc && !this.going && this.aimed === a) { this.stand(a.at, a.dy); this.update(); }
  }

  // ---- what a place is called ----

  protected count(): void { this.labels.of = (page, at) => this.epub.label(page, at); }
  /** The letter at a depth of a section. */
  protected spotAt(page: number, y: number): Spot {
    const s = this.sizes[page - 1], items = this.epub.text(page), want = y * s.h, item = Math.max(0, items.findLastIndex((t) => t.y <= want));
    return { item, offset: Math.max(0, Math.round(want - (items[item]?.y ?? 0))) };
  }
  labelAt(page: number, y = 0): Printed { return this.label(page, this.spotAt(page, y)); }
  here(): Printed { const p = this.place(this.scroll.clientHeight * 0.35); return this.labelAt(p.page, Math.min(1, Math.max(0, p.y))); }
  spot(p?: Picked): number {
    const range = p?.kind === 'text' ? p.parts[0].range : undefined, page = p?.kind === 'text' ? p.parts[0].page : 0, t = range && this.epub.text(page)[range.from.item];
    if (t) return page + Math.min(0.9999, (t.y + range.from.offset) / this.size(page).h);
    const at = this.place(this.scroll.clientHeight * 0.35);
    return at.page + Math.min(0.9999, Math.max(0, at.y));
  }
  part(page: number, y: number): number { return this.epub.part(page, y); }
  at(part: number): { page: number; y?: number } { return this.epub.at(part); }
  paged(): boolean { return this.epub.paged; }
  printedAt(n: string): { page: number; y?: number } | null { return this.epub.printedAt(n); }

  // ---- what is quoted ----

  quoteOf(p: Picked & { kind: 'text' }, items = this.itemsOf(p), _doc?: Source, how: Quoting = 'found'): { quote: string; quoted: number[] } {
    const quote = p.parts.map((q, i) => quoteOf(items[i], q.range.from, q.range.to)).filter(Boolean).join('\n\n');
    return { quote, quoted: how === 'all' ? quote.split('\n\n').map((_, i) => i) : [] };
  }
  protected partsOf(p: Picked & { kind: 'text' }, items = this.itemsOf(p), how: Quoting = 'found'): Part[] { return p.parts.map((q, i) => ({ items: items[i], runs: [{ range: q.range, quoted: how === 'all' }] })); }
  margin(p: Picked & { kind: 'text' }): string { return cited(this.itemsOf(p).at(-1)!, p.parts.at(-1)!.range); }

  // ---- what only a printed page has ----

  fitColumn(): void { /* It is one column already. */ }
  setOriginal(): void { /* It has no other look. */ }
  setFit(): void { /* Its lines are as long as you want them. */ }
  protected async study(): Promise<void> { /* No ink to measure. */ }
  protected async readNumbers(): Promise<void> { /* The file says them. */ }
}
