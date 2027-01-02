/** Selecting: whole words with the pointer, over a page break too; with Option, a box. */
import { Platform } from 'obsidian';
import { passage, sentence } from '../core/pdf-select.ts';
import { shape } from '../core/pdf-shape.ts';
import { sure } from '../core/pdf-scan.ts';
import { linesIn, readable, type Span } from '../core/pdf-text.ts';
import type { Sheet as PageEl } from './page.ts';
import type { Picked } from './pen.ts';
import type { ReaderView } from './view.ts';

interface Drag { page: PageEl; x: number; y: number; cx: number; cy: number; box: boolean; word: number; mark: string | null; link: number | null; on: boolean; last: { x: number; y: number }; /** The finger, pen or mouse that began it: another one on the page means nothing to it. */ by: number; /** The word it is on now; null while the page there is still to be drawn. */ end?: End | null; /** You have let go, when the pane stood here, and something of it is still to be drawn. */ up?: number; /** A finger, and how far it lies from the words it means: on a handle it is beside them. */ finger?: { dx: number; dy: number } }

interface End { page: number; w: number }

const WHY = 'This script can’t be copied as text, so it is kept as a picture.', UNSURE = 'This could not be read with certainty, so it is kept as a picture.';

export class Selecting {
  private v: ReaderView;
  private drag: Drag | null = null;
  private now: Picked | null = null;
  private timer = 0;
  /** First and last word of what is selected, or the word you clicked: Shift and a click carry on from there. */
  ends: [End, End] | null = null;
  /** By touch: a handle at each end of the selection. They stay while a finger moves one: a touch whose element is gone scrolls the page. */
  private grips: HTMLElement[] = [];
  private moved = false;
  /** Chosen for you, and a page of it is still to be drawn: the pen opens when all of it is there. */
  private late = false;
  /** By touch: what is selected has been scrolled out of sight. It stays, and the pen comes back with it. */
  private away = false;

  constructor(v: ReaderView) {
    this.v = v;
    const s = v.scroll;
    s.addEventListener('pointerdown', (e) => this.down(e));
    s.addEventListener('pointermove', (e) => { const d = this.drag; if (d && e.pointerId === d.by) { d.last = { x: e.clientX + (d.finger?.dx ?? 0), y: e.clientY + (d.finger?.dy ?? 0) }; this.move(); this.edge(); } });
    s.addEventListener('pointerup', (e) => { if (e.pointerId === this.drag?.by) this.up(); });
    // A finger that begins to scroll is one too: what is selected stays.
    s.addEventListener('pointercancel', (e) => { if (!this.drag || e.pointerId !== this.drag.by) return; this.drag = null; this.clear(); });
    // While a finger selects, or a pen, which the browser takes for one, the page stands still. Not where neither does: the browser waits for this listener.
    if (v.byTouch !== undefined || !Platform.isPhone) s.addEventListener('touchmove', (e) => { if (this.drag && this.drag.up === undefined && e.cancelable) e.preventDefault(); }, { passive: false });
    s.addEventListener('dblclick', (e) => this.word(e));
    s.addEventListener('click', (e) => { if (e.detail === 3) this.sentence(e); });
  }

  private on(p: PageEl, x: number, y: number): [number, number] {
    const r = p.sheet.getBoundingClientRect(), part = (v: number): number => Math.min(1, Math.max(0, v));
    return [part((x - r.left) / r.width), part((y - r.top) / r.height)];
  }
  private near(p: PageEl, x: number, y: number): number { return p.near(x, y, this.v.size(p.page).h / this.v.size(p.page).w); }

  private down(e: PointerEvent): void {
    // While you have typed something a click on the page is a slip, not a wish to lose it.
    // By touch the page is scrolled; what selects there begins with `hold` or a handle.
    if (e.button || e.pointerType === 'touch' || this.v.held() || (this.drag?.on && this.drag.up === undefined && e.pointerId !== this.drag.by)) return;
    const ends = this.ends;
    this.v.unpick();
    const page = this.v.pageAt(e.clientY);
    if (!page) return;
    if (e.shiftKey && !e.altKey && ends && this.onward(e, page, ends)) return;
    const link = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('.pdfr-link, .pdfr-a')?.dataset.link;
    const [x, y] = this.on(page, e.clientX, e.clientY), mark = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-mark]')?.dataset.mark ?? null;
    this.drag = { page, x, y, cx: e.clientX, cy: e.clientY, box: !page.book && (e.altKey || page.wordless), word: e.altKey && !page.book ? -1 : this.near(page, x, y), mark, link: link === undefined ? null : Number(link), on: false, last: { x: e.clientX, y: e.clientY }, by: e.pointerId };
    this.v.scroll.setPointerCapture?.(e.pointerId);
  }

  /** A finger rests on a word: that word, and on from there as far as the finger goes. The pen opens when it is lifted. */
  hold(x: number, y: number, by: number): boolean {
    const page = this.v.held() ? null : this.v.pageAt(y), w = page ? this.near(page, ...this.on(page, x, y)) : -1;
    if (!page || w < 0) return false;
    this.v.unpick();
    this.pull(page, w, { x, y }, { dx: 0, dy: 0 }, by);
    return true;
  }
  /** A finger takes one of the two handles: the other end stays where it is. */
  private grip(e: PointerEvent, first: boolean): void {
    const ends = this.ends ?? this.endsOf(), p = ends && this.v.shown(ends[first ? 1 : 0].page), q = ends && this.v.shown(ends[first ? 0 : 1].page);
    if (e.button || (this.drag && this.drag.up === undefined) || !ends || !p || !q || this.v.held()) return;
    const mine = q.words()[ends[first ? 0 : 1].w], stays = ends[first ? 1 : 0].w, rows = q.rows({ from: { item: mine.item, offset: mine.from }, to: { item: mine.item, offset: mine.to } }), row = first ? rows[0] : rows.at(-1);
    if (!row) return;
    e.preventDefault(); e.stopPropagation();
    const r = q.sheet.getBoundingClientRect(), x = r.left + (first ? row.x0 + 0.001 : row.x1 - 0.001) * r.width, y = r.top + (row.y0 + row.y1) / 2 * r.height;
    this.moved = true; this.v.unpick(); this.moved = false;
    this.pull(p, stays, { x, y }, { dx: x - e.clientX, dy: y - e.clientY }, e.pointerId);
    this.v.scroll.setPointerCapture?.(e.pointerId);
  }
  private pull(page: PageEl, word: number, last: { x: number; y: number }, finger: { dx: number; dy: number }, by: number): void {
    this.drag = { page, x: 0, y: 0, cx: 0, cy: 0, box: false, word, mark: null, link: null, on: true, last, finger, by };
    this.move();
  }
  /** First and last word of what was chosen for you. */
  private endsOf(): [End, End] | null {
    const all = this.now?.kind === 'text' ? this.now.parts : [], a = all[0], b = all.at(-1);
    if (!a?.range || !b?.range) return null;
    const i = this.v.shown(a.page)?.words().findIndex((w) => w.item === a.range.from.item && w.to > a.range.from.offset) ?? -1, j = this.v.shown(b.page)?.words().findLastIndex((w) => w.item === b.range.to.item && w.from < b.range.to.offset) ?? -1;
    return i < 0 || j < 0 ? null : [{ page: a.page, w: i }, { page: b.page, w: j }];
  }
  /** The handles where the selection begins and ends now. */
  private handles(): void {
    if (this.moved) return;
    const all = this.v.byTouch && this.now?.kind === 'text' ? this.now.parts : [], a = all[0], b = all.at(-1), p = a && this.v.shown(a.page), q = b && this.v.shown(b.page), from = p?.rows(a.range)[0], to = q?.rows(b!.range).at(-1);
    if (!p || !q || !from || !to) { for (const g of this.grips) g.remove(); this.grips = []; return; }
    if (!this.grips.length) this.grips = ['is-first', 'is-last'].map((cls, i) => {
      const g = this.v.scroll.createDiv({ cls: `pdfr-grip ${cls}` });
      g.addEventListener('pointerdown', (e) => this.grip(e, !i));
      // The tap of a finger that only touched it means nothing to the passage below.
      g.addEventListener('click', (e) => e.stopPropagation());
      g.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      return g;
    });
    const o = this.v.scroll.getBoundingClientRect(), put = (g: HTMLElement, s: PageEl, x: number, y0: number, y1: number): void => { const r = s.sheet.getBoundingClientRect(); g.setCssStyles({ left: `${r.left - o.left + this.v.scroll.scrollLeft + x * r.width}px`, top: `${r.top - o.top + this.v.scroll.scrollTop + y0 * r.height}px`, height: `${(y1 - y0) * r.height}px` }); };
    put(this.grips[0], p, from.x0, from.y0, from.y1); put(this.grips[1], q, to.x1, to.y0, to.y1);
  }

  /** Shift: from the end that is farther away to the pointer. */
  private onward(e: PointerEvent, page: PageEl, [a, b]: [End, End]): boolean {
    const w = this.near(page, ...this.on(page, e.clientX, e.clientY)), from = page.page < a.page || (page.page === a.page && w < a.w) ? b : a, p = this.v.shown(from.page);
    if (w < 0 || !p?.words()[from.w]) return false;
    this.drag = { page: p, x: 0, y: 0, cx: 0, cy: 0, box: false, word: from.w, mark: null, link: null, on: true, last: { x: e.clientX, y: e.clientY }, by: e.pointerId };
    this.v.scroll.setPointerCapture?.(e.pointerId);
    this.move();
    return true;
  }

  private move(): void {
    const d = this.drag!;
    if (!d.on && Math.hypot(d.last.x - d.cx, d.last.y - d.cy) < 4) return;
    d.on = true;
    if (d.box) {
      const [x, y] = this.on(d.page, d.last.x, d.last.y);
      this.now = { kind: 'box', page: d.page.page, box: { x: Math.min(x, d.x), y: Math.min(y, d.y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) } };
    } else {
      const p = this.v.pageAt(d.last.y);
      // Nobody knows yet which word is there. What was selected so far stays, until it is drawn.
      if (!p || this.v.coming(p.page)) { d.end = null; return; }
      const w = this.near(p, ...this.on(p, d.last.x, d.last.y));
      d.end = { page: p.page, w };
      this.now = d.word < 0 || w < 0 ? null : this.text({ p: d.page, w: d.word }, { p, w });
    }
    this.draw();
    if (this.lacking()) this.v.update();
  }

  // ---- what is selected stands in the page from its first word to its last, however far that is: only what stands there can be read, and marked

  /** The first page and the last that are needed for what is selected. */
  span(): [number, number] | null {
    const all = this.now ? (this.now.kind === 'text' ? this.now.parts.map((p) => p.page) : [this.now.page]) : [];
    if (this.now && this.ends) all.push(this.ends[0].page, this.ends[1].page);
    if (this.drag) { all.push(this.drag.page.page); if (this.drag.end) all.push(this.drag.end.page); }
    return all.length ? [Math.min(...all), Math.max(...all)] : null;
  }
  /** Whether a page of it is still to be drawn. */
  private lacking(): boolean { const s = this.span(); if (s) for (let n = s[0]; n <= s[1]; n++) if (this.v.coming(n)) return true; return false; }
  /** A page has been drawn: what lies on it belongs to what is selected, if it is between the two ends. */
  drawn(): void {
    const d = this.drag;
    if (!d?.on) { if (this.late && !this.lacking()) { this.late = false; this.finish(); } return; }
    if (d.up === undefined) { this.move(); return; }
    // You let go here; the page may have gone on since.
    d.last.y += d.up - this.v.scroll.scrollTop; d.up = this.v.scroll.scrollTop;
    const q = d.end && this.v.shown(d.end.page);
    if (!d.end) this.move(); else if (q && d.word >= 0 && d.end.w >= 0 && !this.lacking()) { this.now = this.text({ p: d.page, w: d.word }, { p: q, w: d.end.w }); this.draw(); }
    this.ending();
  }
  /** You have let go: the pen opens, as soon as all you selected is there to be read. */
  private ending(): void {
    const d = this.drag!;
    if (!d.box && (d.end === null || this.lacking())) { d.up ??= this.v.scroll.scrollTop; this.v.update(); return; }
    this.drag = null;
    this.finish();
  }
  /** Scrolled out of sight. By touch the pen steps aside, and all else stays until you let it go. */
  leave(): boolean {
    const { now, ends } = this;
    if (!this.v.byTouch || now?.kind !== 'text') return false;
    this.moved = true; this.v.unpick(); this.moved = false;
    this.now = now; this.ends = ends; this.away = true;
    this.draw();
    return true;
  }
  /** What is out of sight, for asking whether it is back. */
  get gone(): Picked | null { return this.away ? this.now : null; }
  back(): void { const p = this.now; this.away = false; if (p) this.v.picked(p); }

  /** Near the edge of the pane the page moves on under the pointer. */
  private edge(): void {
    if (this.timer || !this.drag?.on) return;
    const step = (): void => {
      this.timer = 0;
      const d = this.drag;
      if (!d?.on || d.up !== undefined) return;
      const r = this.v.scroll.getBoundingClientRect(), by = d.last.y < r.top + 28 ? d.last.y - r.top - 28 : d.last.y > r.bottom - 28 ? d.last.y - r.bottom + 28 : 0;
      if (!by || !r.height) return;
      // A finger cannot be as near to an edge as a mouse, and sees less of where it goes.
      const most = d.finger ? 5 : 14;
      this.v.scroll.scrollTop += Math.max(-most, Math.min(most, by * 0.4));
      this.move();
      this.timer = window.requestAnimationFrame(step);
    };
    step();
  }

  private text(a: { p: PageEl; w: number }, b: { p: PageEl; w: number }): Picked {
    const ends: [End, End] = [{ page: a.p.page, w: a.w }, { page: b.p.page, w: b.w }];
    this.ends = a.p.page > b.p.page || (a.p === b.p && a.w > b.w) ? [ends[1], ends[0]] : ends;
    return { kind: 'text', parts: this.parts(a, b) };
  }
  private parts(a: { p: PageEl; w: number }, b: { p: PageEl; w: number }): { page: number; range: Span }[] {
    if (a.p.page > b.p.page || (a.p === b.p && a.w > b.w)) [a, b] = [b, a];
    const wa = a.p.words()[a.w], wb = b.p.words()[b.w], from = { item: wa.item, offset: wa.from }, to = { item: wb.item, offset: wb.to };
    const pages: PageEl[] = [];
    for (let n = a.p.page; n <= b.p.page; n++) { const p = this.v.shown(n); if (p?.items.length) pages.push(p); }
    return passage(pages.map((p) => ({ items: p.items, number: p.book ? '' : this.v.label(p.page).text })), from, to).map((range, i) => ({ page: pages[i].page, range }));
  }

  draw(): void {
    this.erase();
    if (this.now?.kind === 'box') { const p = this.v.shown(this.now.page); if (p) this.v.put(p.sheet.createDiv({ cls: 'pdfr-box pdfr-sel' }), this.now.box); }
    else for (const { page, range } of this.now?.parts ?? []) {
      const p = this.v.shown(page);
      if (p) for (const s of shape(p.lines(range), p.flat)) this.v.put(p.sheet.createDiv({ cls: 'pdfr-sel' }), s.box).style.borderRadius = corners(s.round);
    }
    this.handles();
  }
  private erase(): void { for (const e of Array.from(this.v.scroll.querySelectorAll('.pdfr-sel'))) e.remove(); }

  private up(): void {
    const d = this.drag;
    if (!d) return;
    if (d.on) { this.ending(); return; }
    this.drag = null;
    if (d.link !== null) void this.v.follow(d.page.page, d.link);
    else if (d.mark) this.v.edit(d.mark);
    else if (d.word >= 0) { const at = { page: d.page.page, w: d.word }; this.ends = [at, at]; }
  }

  /** A double click takes the word. */
  private word(e: MouseEvent): void {
    const p = this.v.pageAt(e.clientY);
    if (!p || this.v.held()) return;
    const w = this.near(p, ...this.on(p, e.clientX, e.clientY));
    if (w < 0) return;
    this.now = this.text({ p, w }, { p, w });
    this.draw();
    this.finish();
  }
  /** A third one its sentence. */
  private sentence(e: MouseEvent): void {
    const p = this.v.pageAt(e.clientY), words = p?.words() ?? [], w = p ? this.near(p, ...this.on(p, e.clientX, e.clientY)) : -1;
    if (!p || w < 0 || this.v.held()) return;
    const { from, to } = sentence(p.items, { item: words[w].item, offset: words[w].from }), at = (item: number, offset: number): number => item * 1e5 + offset;
    let a = w, b = w;
    words.forEach((x, i) => { if (at(x.item, x.to) > at(from.item, from.offset) && at(x.item, x.from) < at(to.item, to.offset)) { a = Math.min(a, i); b = Math.max(b, i); } });
    this.v.unpick();
    this.now = this.text({ p, w: a }, { p, w: b });
    this.draw();
    this.finish();
  }

  private finish(): void {
    const n = this.now;
    if (!n || (n.kind === 'box' && n.box.w * n.box.h < 0.0004)) { this.clear(); return; }
    if (n.kind === 'box') { const p = this.v.shown(n.page); if (p) n.box = p.grown(n.box); }
    else if (!this.v.shown(n.parts[0].page)?.book) {
      // Judged by whole lines: one word says too little about a font.
      const text = n.parts.map((q) => this.v.shown(q.page)!.items.slice(q.range.from.item, q.range.to.item + 1).map((t) => t.str).join(' ')).join(' ');
      const known = n.parts.every((q) => { const p = this.v.shown(q.page)!; return sure(p.items, q.range) && !(p.over && linesIn(p.items, q.range).some((l) => this.v.doc!.nonsense(l))); });
      if (!known || !readable(text)) {
        const page = n.parts[0].page, p = this.v.shown(page)!, r = p.rows(n.parts[0].range), x = Math.min(...r.map((l) => l.x0)) - 0.012, y = Math.min(...r.map((l) => l.y0)) - 0.008;
        this.now = { kind: 'box', page, box: p.grown({ x, y, w: Math.max(...r.map((l) => l.x1)) + 0.012 - x, h: Math.max(...r.map((l) => l.y1)) + 0.008 - y }), why: known ? WHY : UNSURE };
      }
    }
    this.draw();
    this.v.picked(this.now!);
  }

  /** Chosen for you: a passage that was just said. */
  take(p: Picked): void { this.now = p; this.ends = null; this.draw(); if (this.lacking()) { this.late = true; this.v.update(); } else this.v.picked(p); }

  clear(): void {
    const had = !!this.span();
    if (this.drag?.up !== undefined) this.drag = null;
    this.now = null; this.ends = null; this.late = this.away = false; this.erase(); this.handles();
    // Pages that stood only for this are taken away again; not between one move of a handle and the next.
    if (had && !this.moved) this.v.settle();
  }
}

export const corners = (r: [boolean, boolean, boolean, boolean]): string => r.map((v) => (v ? '4px' : '0')).join(' ');
