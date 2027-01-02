/** The card *Reading options*: how large, in which font, on which paper. Every change shows on the page behind it at once. */
import { setIcon } from 'obsidian';
import { FACES, fontName, GRADES, gradesOf, type Grades, PAPER_NAMES, PAPERS, type Paper } from '../core/reading-look.ts';

export interface CardHost {
  home(): HTMLElement;
  /** Draws the rows as things are now. */
  options(card: Card): void;
  closed(): void;
}
type Act = (() => void) | null;

export class Card {
  private h: CardHost;
  private el: HTMLElement | null = null;
  /** Parts that are folded out. */
  private open = new Set<string>();
  constructor(h: CardHost) { this.h = h; }
  get isOpen(): boolean { return !!this.el; }
  has(e: EventTarget | null): boolean { return !!this.el?.contains(e as Node | null); }

  show(): void {
    this.el = this.h.home().createDiv({ cls: 'pdfr-look', attr: { role: 'dialog', 'aria-label': 'Reading options' } });
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); } });
    this.draw();
    this.el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }
  /** Whether it was open. */
  close(): boolean {
    if (!this.el) return false;
    this.el.remove(); this.el = null; this.open.clear();
    this.h.closed();
    return true;
  }
  /** Once more, with the keyboard and the scrolling where they were. */
  draw(): void {
    const el = this.el;
    if (!el) return;
    const on = el.ownerDocument.activeElement as HTMLElement | null, at = on && el.contains(on) ? on.dataset.at : undefined, down = el.scrollTop;
    el.empty();
    this.h.options(this);
    el.scrollTop = down;
    if (at === undefined) return;
    const same = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.dataset.at === at);
    // At the end of its range a button is off and cannot hold the keyboard: its neighbour does.
    (same && !same.disabled ? same : same?.parentElement?.querySelector<HTMLElement>('button:not([disabled])') ?? el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  private button(into: HTMLElement, at: string, act: Act, o: { cls?: string; text?: string; icon?: string; label?: string } = {}): HTMLButtonElement {
    const b = into.createEl('button', { cls: o.cls, text: o.text, attr: { type: 'button', ...(o.label ? { 'aria-label': o.label } : {}) } });
    b.dataset.at = at;
    if (o.icon) setIcon(b, o.icon);
    if (act) b.addEventListener('click', () => { act(); this.draw(); }); else b.disabled = true;
    return b;
  }
  private row(name: string): HTMLElement { const r = this.el!.createDiv({ cls: 'pdfr-look-row' }); r.createSpan({ text: name }); return r; }

  /** The first row. `whole`: back to the usual size; `about`: what the size holds for. */
  size(value: string, less: Act, more: Act, whole: Act, about: string): void {
    const r = this.el!.createDiv({ cls: 'pdfr-look-size' });
    this.button(r, 'smaller', less, { text: 'A', label: 'Smaller' });
    const mid = r.createDiv({ attr: { 'aria-live': 'polite' } });
    this.button(mid, 'usual', whole, { text: value, label: `${value}. As large as your notes` });
    mid.createEl('small', { text: about });
    this.button(r, 'larger', more, { text: 'A', label: 'Larger' });
  }
  step(name: string, value: string, less: Act, more: Act): void {
    const s = this.row(name).createDiv({ cls: 'pdfr-look-step' });
    this.button(s, `${name} -`, less, { icon: 'minus', label: `${name}: less` });
    s.createEl('b', { text: value, attr: { 'aria-live': 'polite' } });
    this.button(s, `${name} +`, more, { icon: 'plus', label: `${name}: more` });
  }
  pick<T extends string>(name: string, all: readonly { is: T; text: string }[], now: T | null, take: (v: T) => void): void {
    const s = this.row(name).createDiv({ cls: 'pdfr-look-pick', attr: { role: 'group', 'aria-label': name } });
    for (const a of all) this.button(s, `${name} ${a.is}`, () => take(a.is), { text: a.text, cls: a.is === now ? 'is-on' : '' }).setAttr('aria-pressed', String(a.is === now));
  }
  paper(now: Paper, take: (p: Paper) => void): void {
    const s = this.row('Paper').createDiv({ cls: 'pdfr-look-papers', attr: { role: 'group', 'aria-label': 'Paper' } });
    for (const p of PAPERS) this.button(s, `paper ${p}`, () => take(p), { text: 'A', label: PAPER_NAMES[p], cls: `pdfr-swatch is-${p}${p === now ? ' is-on' : ''}` }).setAttr('aria-pressed', String(p === now));
  }
  toggle(name: string, on: boolean, take: (on: boolean) => void): void {
    const b = this.button(this.row(name), name, () => take(!on), { cls: `pdfr-switch${on ? ' is-on' : ''}`, label: name });
    b.setAttr('role', 'switch'); b.setAttr('aria-checked', String(on)); b.createEl('i');
  }
  /** A line that folds out what `inside` draws. */
  fold(name: string, value: string, inside: () => void, face?: string): void {
    const on = this.open.has(name), b = this.button(this.el!, `fold ${name}`, () => { if (on) this.open.delete(name); else this.open.add(name); }, { cls: 'pdfr-look-fold' });
    b.setAttr('aria-expanded', String(on));
    b.createSpan({ text: name });
    const v = b.createEl('b', { text: value });
    if (face) v.style.fontFamily = `"${face}"`;
    setIcon(b.createSpan({ cls: 'pdfr-chevron' }), 'chevron-down');
    if (on) inside();
  }
  /** Every font in its own letters. Any other can be named. */
  fonts(now: string, take: (font: string) => void): void {
    this.fold('Font', now || 'As the app', () => {
      const there = FACES.filter((f) => installed(f, this.el!.ownerDocument)), list = this.el!.createDiv({ cls: 'pdfr-look-fonts', attr: { role: 'group', 'aria-label': 'Font' } });
      for (const f of ['', ...(now && !there.includes(now) ? [now] : []), ...there]) {
        const b = this.button(list, `font ${f}`, () => take(f), { text: f || 'As the app', cls: f === now ? 'is-on' : '' });
        b.setAttr('aria-pressed', String(f === now));
        b.style.fontFamily = f ? `"${f}"` : 'var(--font-interface)';
      }
      const form = this.el!.createEl('form', { cls: 'pdfr-look-other' }), i = form.createEl('input', { type: 'text', attr: { placeholder: 'Another font, by its name', 'aria-label': 'Another font, by its name', spellcheck: 'false', autocomplete: 'off' } }), why = form.createEl('small', { attr: { role: 'status' } });
      i.addEventListener('input', () => why.setText(''));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = fontName(i.value);
        if (!f) return;
        if (installed(f, form.ownerDocument)) { take(f); this.draw(); } else why.setText(`${f} is not on this device.`);
      });
    }, now);
  }
  more(inside: () => void, name = 'More'): void { this.fold(name, '', inside); }
  /** Only while there is something to take back. */
  reset(act: Act): void { if (act) this.button(this.el!, 'reset', act, { cls: 'pdfr-look-reset', text: 'Reset' }); }
}

const known = new Map<string, boolean>();
const heavy = new Map<string, Grades>();
/** Which weights a font has on this device. `family`: as in a style. */
export function gradesIn(family: string, d: Document): Grades {
  const had = heavy.get(family), g = had ? null : d.win.createEl('canvas').getContext('2d');
  if (had || !g?.measureText) return had ?? GRADES;
  const is = gradesOf((w) => { g.font = `${w} 72px ${family}`; return g.measureText('mmmmMMMwwlliI10&').width; });
  // One that is still being loaded has only what stands in for it.
  if (is.own) heavy.set(family, is);
  return is;
}
/** Whether this device has a font: with it, letters are as wide as neither of two others that stand in for it. */
export function installed(font: string, d: Document): boolean {
  const had = known.get(font);
  if (had !== undefined) return had;
  const g = d.win.createEl('canvas').getContext('2d');
  if (!g?.measureText) return true;
  const wide = (f: string): number => { g.font = `72px ${f}`; return g.measureText('mmmmMMMwwlliI10&').width; };
  const is = ['monospace', 'serif', 'sans-serif'].some((f) => Math.abs(wide(`"${font}", ${f}`) - wide(f)) > 0.01);
  // One you add while Obsidian is open is found at the next try.
  if (is) known.set(font, true);
  return is;
}
