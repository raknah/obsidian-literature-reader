/** The panel at the left of the page, with the contents list and a small picture of every page. Only pictures in view are drawn. */
import { Menu, Platform } from 'obsidian';
import { listed } from '../core/pdf-store.ts';
import { bySection, columns, inView, sectionAt, SIZE, WIDTH } from '../core/pdf-panel.ts';
import type { Heading } from './engine.ts';
import type { Mark } from './spine.ts';
import type { ReaderView } from './view.ts';

export interface PanelState { open: boolean; tab: 'contents' | 'pages'; size: number; width: number }

/** Pixels: around the pictures, between them, and for the number below each. */
const PAD = 12, GAP = 12, LABEL = 20;
/** A narrower pane has no room beside the panel: it lies over the page. Beside it, the page keeps this much. */
const NARROW = 520, PAGE = 320;
/** How long a size has to rest before the pictures are drawn sharp. */
const REST = 200;
/** One press of an arrow on the edge. */
const STEP = 16;

/** A picture's place in the list; `px` is how many pixels across its canvas was drawn, 0 = none. */
interface Cell { el: HTMLElement; sheet: HTMLElement; num: HTMLElement; canvas: HTMLCanvasElement | null; px: number }
type Range = { from: number; to: number };

const clamp = (v: number | undefined, r: { least: number; most: number; usual: number }): number => Math.min(r.most, Math.max(r.least, Math.round(v || r.usual)));
const placed = (o: Heading): { page: number } => ({ page: o.page + (o.y ?? 0) });
const release = (c: HTMLCanvasElement): void => { c.width = 0; c.height = 0; c.remove(); };

export class Panel {
  private v: ReaderView;
  private el: HTMLElement | null = null;
  private edge: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private tabs: HTMLElement[] = [];
  private tab: PanelState['tab'] = 'contents';
  private list: HTMLElement | null = null;
  private grid: HTMLElement | null = null;
  private cells = new Map<number, Cell>();
  private entries: { el: HTMLElement; o: Heading; num: HTMLElement; count: HTMLElement }[] = [];
  private mine: Mark[] = [];
  /** The page you are on, and the picture the arrows stand on. */
  private page = 1;
  private spot = 1;
  private sel = 1;
  private cols = 1;
  private row = 1;
  /** Height over width of most pages: every row is as tall as that. */
  private ratio: number;
  private seen: Range = { from: 1, to: 0 };
  private job: { page: number; task: { cancel(): void } } | null = null;
  /** Pages that could not be drawn are not tried again and again. */
  private failed = new Set<number>();
  private resting = 0;
  private drag: { x: number; width: number } | null = null;

  constructor(v: ReaderView) {
    this.v = v;
    const all = Array.from({ length: v.doc!.pages }, (_, i) => v.size(i + 1)).map((s) => s.h / s.w).sort((a, b) => a - b);
    this.ratio = all[all.length >> 1] || 1.414;
    this.page = this.spot = this.sel = Math.min(v.state.page, v.doc!.pages);
    if (this.state.open) this.build();
  }

  /** Read anew each time: what another device saved may have taken its place. */
  private get state(): PanelState {
    const p = this.v.panelData();
    return { open: !!p?.open, tab: p?.tab === 'pages' ? 'pages' : 'contents', size: clamp(p?.size, SIZE), width: clamp(p?.width, WIDTH) };
  }
  private keep(change: Partial<PanelState>): void { this.v.keepPanel({ ...this.state, ...change }); }

  /** On a phone it lies over the whole page: once you have chosen, it goes. */
  private covers(): void { if (Platform.isPhone && this.el) this.toggle(); }
  toggle(): void {
    const open = !this.el, had = !!this.el?.contains(this.el.ownerDocument.activeElement);
    this.keep({ open });
    this.v.reflow(() => { if (open) this.build(); else this.drop(); });
    if (had) this.v.scroll.focus({ preventScroll: true });
    this.draw();
  }

  private build(): void {
    const el = this.el = this.v.contentEl.createDiv({ cls: 'pdfr-panel', attr: { role: 'navigation', 'aria-label': 'Contents and pages' } });
    const bar = el.createDiv({ cls: 'pdfr-panel-tabs', attr: { role: 'tablist' } });
    this.tabs = (this.v.doc!.thumb ? ['contents', 'pages'] as const : ['contents'] as const).map((t) => {
      const b = bar.createEl('button', { cls: 'pdfr-panel-tab', text: t === 'contents' ? 'Contents' : 'Pages', attr: { role: 'tab', type: 'button' } });
      b.addEventListener('click', () => this.turn(t));
      return b;
    });
    this.body = el.createDiv({ cls: 'pdfr-panel-body', attr: { role: 'tabpanel' } });
    const edge = this.edge = el.createDiv({ cls: 'pdfr-panel-edge', attr: { role: 'separator', tabindex: '0', 'aria-label': 'Width of the panel', 'aria-orientation': 'vertical', 'aria-valuemin': String(WIDTH.least), 'aria-valuemax': String(WIDTH.most) } });
    edge.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      edge.setPointerCapture(e.pointerId);
      // From the width that shows, which a small pane may hold below the one you chose.
      this.drag = { x: e.clientX, width: this.shownWidth() };
    });
    edge.addEventListener('pointermove', (e) => { if (this.drag) this.widen(this.drag.width + e.clientX - this.drag.x); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) edge.addEventListener(t, () => { this.drag = null; });
    el.addEventListener('keydown', (e) => this.keys(e));
    this.fit();
    // No list: the pictures are what there is to show. What you chose for other PDFs stays as it is.
    this.tab = !this.v.doc!.thumb ? 'contents' : this.v.doc!.outline.length ? this.state.tab : 'pages';
    this.fill();
  }

  private turn(tab: PanelState['tab']): void {
    this.keep({ tab });
    if (tab === this.tab) return;
    this.tab = tab;
    this.empty();
    this.fill();
    this.draw();
  }

  private fill(): void {
    this.tabs.forEach((b, i) => {
      const on = (i ? 'pages' : 'contents') === this.tab;
      b.setAttr('aria-selected', String(on)); b.setAttr('tabindex', on ? '0' : '-1');
    });
    if (this.tab === 'contents') this.contents(); else this.pages();
  }

  private contents(): void {
    const outline = this.v.doc!.outline.filter((o) => o.depth <= 2), chapters = listed(this.v.doc!.outline), list = this.list = this.body!.createDiv({ cls: 'pdfr-con-list' });
    if (!outline.length) { list.createDiv({ cls: 'pdfr-con-none', text: `This ${this.v.noun} has no contents list.` }); return; }
    this.entries = outline.map((o) => {
      const el = list.createEl('button', { cls: `pdfr-con${o.depth ? ` is-depth-${o.depth}` : ''}`, attr: { type: 'button' } });
      el.createSpan({ text: o.title });
      const count = el.createEl('small', { cls: 'pdfr-con-n' }), num = el.createEl('em');
      el.addEventListener('click', () => { void this.v.jump(o.page, o.y); this.covers(); });
      if (!this.v.doc!.timed && chapters.some((c) => c.title === o.title && c.page === o.page)) el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        new Menu().addItem((i) => i.setTitle('Chapter note').setIcon('file-text').onClick(() => this.v.chapterNote(o.title.replace(/\s+/g, ' ').trim()))).showAtMouseEvent(e);
      });
      return { el, o, num, count };
    });
    this.relabel();
    this.counts();
    this.here(true);
  }

  private pages(): void {
    const list = this.list = this.body!.createDiv({ cls: 'pdfr-pg-list' });
    this.grid = list.createDiv({ cls: 'pdfr-pg-grid' });
    const foot = this.body!.createDiv({ cls: 'pdfr-panel-foot' });
    const slider = foot.createEl('input', { type: 'range', attr: { min: String(SIZE.least), max: String(SIZE.most), step: '1', 'aria-label': 'Size of the pictures' } });
    slider.value = String(this.state.size);
    slider.addEventListener('input', () => this.resize(Number(slider.value)));
    // Let go with the mouse: a slider keeps the keyboard, and the keys of the pen would do nothing.
    slider.addEventListener('pointerup', () => this.v.scroll.focus({ preventScroll: true }));
    list.addEventListener('scroll', () => { this.render(); this.draw(); });
    this.sel = this.page;
    this.render();
    this.follow(this.page);
  }

  /** A section that began on a figure's page is not ended by the figure. */
  private sections(): { el: HTMLElement; o: Heading; count: HTMLElement }[] { return this.entries.filter((e) => !/^\s*(Fig|Extended Data|Table)/i.test(e.o.title)); }

  private counts(): void {
    const of = this.sections(), n = bySection(of.map((e) => placed(e.o)), this.mine.map((m) => m.page + (this.v.doc!.deep ? Math.min(0.9999, m.y) : 0)));
    of.forEach((e, i) => { e.count.setText(n[i] ? String(n[i]) : ''); e.count.setAttr('aria-label', n[i] === 1 ? '1 mark' : `${n[i]} marks`); });
  }

  private now: HTMLElement | null = null;
  private here(fresh = false): void {
    const of = this.sections(), e = of[sectionAt(of.map((x) => placed(x.o)), this.spot)]?.el ?? null;
    if (e === this.now && !fresh) return;
    this.now?.removeClass('is-here'); this.now?.setAttr('aria-current', 'false');
    this.now = e;
    if (!e) return;
    e.addClass('is-here'); e.setAttr('aria-current', 'location');
    e.scrollIntoView({ block: 'nearest' });
  }

  /** You are on this page. */
  at(page: number, spot = page): void {
    if (page === this.page && spot === this.spot) return;
    this.page = page; this.spot = spot;
    if (!this.el) return;
    if (this.tab === 'contents') { this.here(); return; }
    for (const [n, c] of this.cells) this.frame(n, c);
    // Not from under the arrows while you are choosing.
    if (!this.list!.contains(this.el.ownerDocument.activeElement)) { this.sel = page; this.follow(page); this.draw(); }
  }

  /** What its entries say has changed: of a transcript you have corrected. */
  retell(): void {
    if (!this.el || this.tab !== 'contents' || !this.list) return;
    const at = this.list.scrollTop;
    this.empty(); this.fill();
    this.list.scrollTop = at;
  }
  /** The printed numbers have become known, or you corrected one. */
  relabel(): void {
    for (const e of this.entries) e.num.setText(this.v.label(e.o.page, e.o.at).text);
    for (const [n, c] of this.cells) this.name(n, c);
  }

  marks(list: Mark[]): void {
    this.mine = list;
    if (!this.el) return;
    if (this.tab === 'contents') this.counts(); else for (const [n, c] of this.cells) this.strokes(n, c);
  }

  private shownWidth(): number {
    const pane = this.v.contentEl.clientWidth;
    if (Platform.isPhone) return pane;
    return Math.max(WIDTH.least, Math.min(this.state.width, pane - (pane < NARROW ? 44 : PAGE)));
  }

  /** Takes its width, and gives the page what is left of the pane. */
  fit(): void {
    if (!this.el) return;
    const w = this.shownWidth(), beside = this.v.contentEl.clientWidth >= NARROW;
    this.el.style.width = `${w}px`;
    this.el.toggleClass('is-over', !beside);
    this.edge!.setAttr('aria-valuenow', String(w));
    this.v.scroll.style.left = beside ? `${w}px` : '';
    this.v.contentEl.toggleClass('pdfr-panel-beside', beside);
    this.v.contentEl.style.setProperty('--pdfr-panel-w', `${w}px`);
    this.render();
  }

  private widen(width: number): void {
    const to = clamp(Math.max(1, width), WIDTH);
    if (to === this.state.width) return;
    this.keep({ width: to });
    this.wait();
    this.v.reflow(() => this.fit());
  }

  private resize(size: number): void {
    const first = this.grid ? Math.floor(Math.max(0, this.list!.scrollTop - PAD) / this.row) * this.cols + 1 : 1;
    this.keep({ size: clamp(size, SIZE) });
    this.wait();
    this.render();
    // The same pictures stay at the top.
    if (this.list && first > 1) { this.list.scrollTop = Math.floor((first - 1) / this.cols) * this.row + PAD; this.render(); }
  }

  /** A size is on the move: what is there stretches, and nothing is drawn until it rests. */
  private wait(): void {
    this.hold();
    window.clearTimeout(this.resting);
    this.resting = window.setTimeout(() => { this.resting = 0; this.draw(); }, REST);
  }

  /** Puts the pictures in view in their places and lets the others go. */
  private render(): void {
    if (!this.el || this.tab !== 'pages' || !this.grid) return;
    const list = this.list!, pages = this.v.doc!.pages, avail = Math.max(1, list.clientWidth - 2 * PAD), w = Math.min(this.state.size, avail), tall = Math.round(w * this.ratio);
    this.cols = columns(avail, w, GAP);
    this.row = tall + LABEL + GAP;
    this.grid.style.height = `${Math.ceil(pages / this.cols) * this.row - GAP}px`;
    const left = Math.max(0, (avail - this.cols * w - (this.cols - 1) * GAP) / 2);
    this.seen = list.clientHeight ? inView(list.scrollTop - PAD, list.clientHeight, this.row, this.cols, pages) : { from: 1, to: 0 };
    const near = (n: number): boolean => n >= this.seen.from && n <= this.seen.to;
    // The picture the keyboard stands on stays, though without its canvas: focus would be lost with it.
    for (const [n, c] of this.cells) if (!near(n)) { this.unpaint(c); if (n !== this.sel) { c.el.remove(); this.cells.delete(n); } }
    if (this.job && !near(this.job.page)) this.hold();
    for (let n = this.seen.from; n <= this.seen.to; n++) if (!this.cells.has(n)) this.cell(n);
    if (!this.cells.has(this.sel)) this.cell(this.sel);
    for (const [n, c] of this.cells) {
      const i = n - 1, fit = this.shape(n);
      Object.assign(c.el.style, { left: `${left + (i % this.cols) * (w + GAP)}px`, top: `${Math.floor(i / this.cols) * this.row}px`, width: `${w}px`, height: `${tall + LABEL}px` });
      Object.assign(c.sheet.style, { width: `${w * fit.part}px`, height: `${w * fit.part * fit.ratio}px` });
      c.el.setAttr('tabindex', n === this.sel ? '0' : '-1');
    }
  }

  /** A page of another shape keeps it, inside the same room as the others. */
  private shape(page: number): { part: number; ratio: number } {
    const s = this.v.size(page), ratio = s.h / s.w;
    return { part: Math.min(1, this.ratio / ratio), ratio };
  }
  private pixels(page: number): number { return Math.round(this.state.size * this.shape(page).part * Math.min(2, window.devicePixelRatio || 1)); }

  private cell(page: number): void {
    const el = this.grid!.createEl('button', { cls: 'pdfr-pg', attr: { type: 'button' } });
    el.dataset.page = String(page);
    const sheet = el.createDiv({ cls: 'pdfr-pg-sheet' }), num = el.createDiv({ cls: 'pdfr-pg-num' }), c: Cell = { el, sheet, num, canvas: null, px: 0 };
    el.addEventListener('click', () => { this.choose(page); void this.v.jump(page); this.covers(); });
    this.cells.set(page, c);
    this.name(page, c); this.frame(page, c); this.strokes(page, c);
  }
  private name(page: number, c: Cell): void {
    const l = this.v.label(page).text;
    c.num.setText(l);
    c.el.setAttr('aria-label', `Page ${l}`);
  }
  private frame(page: number, c: Cell): void {
    c.el.toggleClass('is-at', page === this.page);
    c.el.setAttr('aria-current', page === this.page ? 'page' : 'false');
  }
  private strokes(page: number, c: Cell): void {
    for (const e of Array.from(c.sheet.querySelectorAll('.pdfr-pg-mark'))) e.remove();
    for (const m of this.mine) {
      if (m.page !== page) continue;
      const e = c.sheet.createDiv({ cls: 'pdfr-pg-mark' });
      Object.assign(e.style, { top: `${m.y * 100}%`, height: `${m.len * 100}%`, background: m.color });
    }
  }

  private choose(page: number): void {
    this.sel = page;
    this.render();
    this.draw();
  }

  /** Brings a picture's row into view, no further than needed. */
  private follow(page: number): void {
    if (!this.grid || !this.list!.clientHeight) return;
    const top = Math.floor((page - 1) / this.cols) * this.row + PAD, list = this.list!;
    if (top < list.scrollTop) list.scrollTop = top - PAD;
    else if (top + this.row - GAP > list.scrollTop + list.clientHeight) list.scrollTop = top + this.row - list.clientHeight;
    this.render();
  }

  /** The view is drawing the page you read: that goes first. */
  hold(): void {
    this.job?.task.cancel();
    this.job = null;
  }

  /** The next picture, one at a time: those in view before the row on each side. */
  draw(): void {
    if (this.job || this.resting || !this.el || this.tab !== 'pages' || !this.grid || this.v.drawing) return;
    const list = this.list!, want = (n: number): boolean => !this.failed.has(n) && this.cells.get(n)?.px !== this.pixels(n);
    const all = Array.from({ length: Math.max(0, this.seen.to - this.seen.from + 1) }, (_, i) => this.seen.from + i);
    const shows = (n: number): boolean => { const top = Math.floor((n - 1) / this.cols) * this.row + PAD; return top + this.row > list.scrollTop && top < list.scrollTop + list.clientHeight; };
    const page = all.filter(shows).find(want) ?? all.find(want);
    if (page === undefined) return;
    const canvas = this.el.ownerDocument.win.createEl('canvas'), px = this.pixels(page);
    canvas.addClass('pdfr-pg-ink');
    const task = this.v.doc!.thumb!(page, px, canvas), job = this.job = { page, task };
    task.done.then(() => {
      if (this.job !== job) { release(canvas); return; }
      this.job = null;
      const c = this.cells.get(page);
      if (!c) { release(canvas); return; }
      this.unpaint(c);
      c.sheet.appendChild(canvas);
      c.canvas = canvas; c.px = px;
      this.draw();
    }, (e: unknown) => {
      release(canvas);
      if (this.job !== job) return;
      this.job = null;
      console.error('Literature Reader', e);
      this.failed.add(page);
      this.draw();
    });
  }

  private unpaint(c: Cell): void {
    if (c.canvas) release(c.canvas);
    c.canvas = null; c.px = 0;
  }

  private keys(e: KeyboardEvent): void {
    const used = (): void => { e.preventDefault(); e.stopPropagation(); }, t = e.target as HTMLElement;
    if (e.key === 'Escape') { used(); this.v.scroll.focus({ preventScroll: true }); return; }
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (t === this.edge) {
      const to = dx ? this.shownWidth() + dx * STEP : e.key === 'Home' ? WIDTH.least : e.key === 'End' ? WIDTH.most : null;
      if (to !== null || dy) used();
      if (to !== null) this.widen(to);
      return;
    }
    // The slider has its own arrows.
    if (t.tagName === 'INPUT') { e.stopPropagation(); return; }
    const page = Number(t.dataset.page);
    if (page && (dx || dy)) {
      used();
      const to = page + (dx || dy * this.cols);
      if (to < 1 || to > this.v.doc!.pages) return;
      this.choose(to);
      this.follow(to);
      this.cells.get(to)!.el.focus({ preventScroll: true });
      this.draw();
    } else if (page && e.key === 'Enter') {
      // Or the button would be clicked as well, and *Back* would need two presses.
      used();
      void this.v.jump(page);
    } else if (this.tabs.includes(t) && dx) {
      used();
      const i = dx > 0 ? 1 : 0;
      this.turn(i ? 'pages' : 'contents');
      this.tabs[i].focus();
    } else if (dx || dy) {
      used();
      const at = this.entries.findIndex((x) => x.el === t);
      if (at >= 0 && dy) this.entries[(at + dy + this.entries.length) % this.entries.length].el.focus();
    }
  }

  private empty(): void {
    this.hold();
    for (const c of this.cells.values()) this.unpaint(c);
    this.cells.clear();
    this.entries = []; this.now = null; this.list = null; this.grid = null;
    this.body?.empty();
  }

  private drop(): void {
    window.clearTimeout(this.resting); this.resting = 0;
    this.empty();
    this.el?.remove();
    this.el = null; this.edge = null; this.body = null; this.tabs = []; this.drag = null;
    this.v.scroll.style.removeProperty('left');
    this.v.contentEl.removeClass('pdfr-panel-beside');
  }

  /** The PDF leaves the tab. */
  stop(): void { this.drop(); }
}
