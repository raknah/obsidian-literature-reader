/** The map beside the page: chapters, where you are, your marks, search results; the page number, and behind it the contents. */
import { segments, stack } from '../core/pdf-layout.ts';
import type { Heading } from './engine.ts';
import type { ReaderView } from './view.ts';

export interface Mark { id: string; page: number; y: number; len: number; color: string }

/** Air above and below the map; below it stands Obsidian's status bar when the reader is the last pane. */
const ABOVE = 28, BELOW = 44;

export class Spine {
  private v: ReaderView;
  private el: HTMLElement;
  private num: HTMLElement;
  private here: HTMLElement;
  private marks: { m: Mark; top: number; height: number }[] = [];
  private toc: HTMLElement | null = null;

  constructor(v: ReaderView) {
    this.v = v;
    this.el = v.contentEl.createDiv({ cls: 'pdfr-spine' });
    this.here = this.el.createDiv({ cls: 'pdfr-here' });
    this.num = v.contentEl.createEl('button', { cls: 'pdfr-num', attr: { 'aria-label': 'Contents and page number' } });
    this.el.addEventListener('pointermove', (e) => this.point(e));
    this.el.addEventListener('pointerleave', () => this.leave());
    this.el.addEventListener('click', (e) => this.click(e));
    this.num.addEventListener('click', () => (this.toc ? this.close() : this.contents()));
  }

  private get height(): number { return Math.max(1, this.el.clientHeight - ABOVE - BELOW); }
  private y(part: number): number { return ABOVE + part * this.height; }
  private part(page: number, y: number): number { return this.v.part(page, y); }

  /** Everything on the map except where you are, which `move` does while you scroll. */
  draw(marks: Mark[], hits: { page: number; y: number }[]): void {
    for (const c of Array.from(this.el.children)) if (c !== this.here) c.remove();
    const { deep, outline, pages } = this.v.doc!, cuts = deep ? segments(outline.map((o) => ({ ...o, page: 1 + this.part(o.page, o.y ?? 0) * 1e4 })), 1e4) : segments(outline, pages);
    cuts.forEach((s, i) => this.bar('pdfr-seg', this.y(s.from) + (i ? 2 : 0), (s.to - s.from) * this.height - (i ? 2 : 0)));
    const inOrder = [...marks].sort((a, b) => a.page - b.page || a.y - b.y);
    const placed = stack(inOrder.map((m) => ({ at: this.part(m.page, m.y), len: deep ? this.part(m.page, m.y + m.len) - this.part(m.page, m.y) : m.len / pages })), this.height);
    this.marks = inOrder.map((m, i) => ({ m, top: ABOVE + placed[i].top, height: placed[i].height }));
    for (const k of this.marks) { const e = this.bar('pdfr-mk', k.top, k.height); e.style.background = k.m.color; e.dataset.mark = k.m.id; }
    // More ticks than pixels say nothing.
    for (const y of new Set(hits.map((h) => Math.round(this.y(this.part(h.page, h.y)))))) this.bar('pdfr-tick', y, 1.5);
    this.move();
  }

  private bar(cls: string, top: number, height: number): HTMLElement {
    const e = this.el.createDiv({ cls });
    e.style.top = `${top}px`; e.style.height = `${Math.max(1, height)}px`;
    return e;
  }

  move(): void {
    const h = this.v.scroll.clientHeight, a = this.v.place(0), b = this.v.place(h), from = this.part(a.page, a.y), to = Math.max(from, this.part(b.page, b.y));
    const tall = Math.max(14, (to - from) * this.height), top = Math.min(this.y(from), ABOVE + this.height - tall);
    this.here.style.top = `${top}px`; this.here.style.height = `${tall}px`;
    const l = this.v.here();
    this.num.setText(l.text);
    this.num.toggleClass('is-guess', !l.sure);
    this.num.style.top = `${Math.min(Math.max(top + tall / 2, 22), this.el.clientHeight - BELOW)}px`;
  }

  /** The section a page is in. */
  private section(spot: number): Heading | null {
    let r: Heading | null = null;
    for (const o of this.v.doc!.outline) if (o.page + (o.y ?? 0) <= spot && !/^\s*(Fig|Extended Data|Table)/i.test(o.title)) r = o;
    return r;
  }

  private under(e: MouseEvent): { y: number; page: number; down?: number } {
    const y = e.clientY - this.el.getBoundingClientRect().top, at = this.v.at(Math.min(0.9999, Math.max(0, (y - ABOVE) / this.height)));
    return { y, page: at.page, down: at.y };
  }

  private point(e: MouseEvent): void {
    const { y, page, down } = this.under(e), s = this.section(page + (down ?? 0));
    const tip = this.v.contentEl.querySelector<HTMLElement>('.pdfr-tip') ?? this.v.contentEl.createDiv({ cls: 'pdfr-tip' });
    tip.empty();
    tip.createSpan({ text: s?.title ?? 'Page' });
    tip.createEl('b', { text: this.v.labelAt(page, down).text });
    tip.style.top = `${y}px`;
    this.num.addClass('is-behind');
  }
  private leave(): void { this.v.contentEl.querySelector('.pdfr-tip')?.remove(); this.num.removeClass('is-behind'); }

  private click(e: MouseEvent): void {
    const { y, page, down } = this.under(e), k = this.marks.find((m) => y > m.top - 4 && y < m.top + m.height + 4);
    this.close();
    if (k) void this.v.jump(k.m.page, k.m.y); else void this.v.jump(page, down);
  }

  contents(): void {
    const page = this.v.current(), doc = this.v.doc!, on = this.section(this.v.spot()), t = this.toc = this.v.contentEl.createDiv({ cls: 'pdfr-toc' });
    const to = t.createEl('form', { cls: 'pdfr-to' }), goal = `pdfr-to-${page}`;
    to.createEl('label', { text: doc.timed ? 'Go to' : 'Go to page', attr: { for: goal } });
    const wanted = to.createEl('input', { type: 'text', attr: { id: goal, autocomplete: 'off', spellcheck: 'false' } }), none = to.createEl('small');
    wanted.addEventListener('input', () => none.setText(''));
    to.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = wanted.value.trim(), p = this.v.printedAt(n);
      if (p) { this.close(); void this.v.jump(p.page, p.y); } else if (n) { none.setText(doc.timed ? `No time ${n}` : `No page ${n}`); wanted.select(); }
    });
    if (!this.v.paged()) to.remove();
    const back = this.v.behind(), list = t.createDiv({ cls: 'pdfr-list' });
    let here: HTMLElement | null = null;
    if (back) this.entry(list, 'Back to where I was reading', this.v.labelAt(back.page, back.y).text, () => this.v.back()).addClass('pdfr-back');
    for (const o of doc.outline) {
      const b = this.entry(list, o.title, this.v.label(o.page, o.at).text, () => void this.v.jump(o.page, o.y));
      if (o.depth) b.addClass(`is-depth-${o.depth}`);
      if (o === on) { b.addClass('is-here'); here = b; }
    }
    if (!doc.outline.length) list.createDiv({ cls: 'pdfr-none', text: `This ${this.v.noun} has no contents list.` });
    const f = t.createEl('form', { cls: 'pdfr-printed' }), id = `pdfr-printed-${page}`;
    f.createEl('label', { text: 'This page is printed as', attr: { for: id } });
    const now = this.v.label(page), n = f.createEl('input', { type: 'text', value: now.text, attr: { id, inputmode: 'numeric', autocomplete: 'off' } });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = n.value.trim();
      if (/^\d{1,5}$/.test(v) && v !== (now.sure ? now.text : '')) this.v.setPrinted(page, Number(v));
      this.close();
    });
    if (doc.deep) f.remove();
    t.addEventListener('keydown', (e) => {
      const all = Array.from(list.querySelectorAll('button')) as HTMLElement[], at = all.indexOf(this.v.contentEl.ownerDocument.activeElement as HTMLElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); }
      else if (at >= 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); }
    });
    if (!doc.outline.length && !back) t.style.top = `${Math.min(Math.max(12, parseFloat(this.num.style.top) - 50), Math.max(12, this.el.clientHeight - 184))}px`;
    here?.scrollIntoView({ block: 'center' });
    if (here) (here).focus({ preventScroll: true }); else wanted.focus();
  }

  private entry(into: HTMLElement, title: string, page: string, run: () => void): HTMLElement {
    const b = into.createEl('button');
    b.createSpan({ text: title }); b.createEl('em', { text: page });
    b.addEventListener('click', () => { this.close(); run(); });
    return b;
  }

  /** Whether anything was open. */
  close(): boolean {
    if (!this.toc) return false;
    this.toc.remove(); this.toc = null;
    this.v.scroll.focus({ preventScroll: true });
    return true;
  }
}
