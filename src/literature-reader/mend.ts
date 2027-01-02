/** The field in which you correct a passage of a transcript: it lies where the passage stood, in its type, and suggests words under the one you type. */
import { Platform } from 'obsidian';
import type { Suggestion } from '../core/suggest.ts';
import type { Keys, Row } from '../core/keys.ts';
import { clock } from '../core/tape.ts';
import type { Again } from '../core/tape-fixes.ts';
import { menu } from './pen.ts';

export interface MendOptions {
  /** The paragraph, and the pane it stands in. */
  pass: HTMLElement; pane: HTMLElement; language: string;
  /** What stands there, what the recogniser heard, and the letters that are marked at first; one place: the caret. */
  text: string; heard: string; at: { from: number; to: number };
  /** What you had typed here before and not ended; and every change is told, so that it is not lost if Obsidian ends now. */
  typed?: string; types(text: string): void;
  /** What is there at once, and what somebody else was asked for. */
  words(text: string, caret: number): { now: Suggestion[]; later: Promise<Suggestion[]> | null };
  /** Plays what you correct, from a word on; again, and it stops. */
  hear(word: number): void;
  /** `left`: the keyboard is elsewhere already. */
  done(text: string, left: boolean): void; cancel(left: boolean): void;
}

/** Milliseconds you may wait for a list: macOS answers in a few. */
const SOON = 120;

export class Mend {
  readonly el: HTMLElement;
  private o: MendOptions;
  private field: HTMLTextAreaElement;
  private list: HTMLElement;
  private names: ReturnType<typeof menu>;
  private open = true;
  /** So far below the paragraph's top its text begins: in a narrow pane the time stands over it. */
  private above = 0;
  private putting = false;
  /** You have changed something in this field. */
  private touched = false;

  constructor(o: MendOptions) {
    this.o = o;
    const el = this.el = o.pass.createDiv({ cls: 'pdfr-mend' }), t = this.field = el.createEl('textarea', { attr: { rows: '1', spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', placeholder: 'What is said here', ...(o.language ? { lang: o.language } : {}) } });
    const time = o.pass.closest('.is-slim') ? o.pass.querySelector<HTMLElement>('.pdfr-time') : null;
    if (time) {
      const words = Array.from(o.pass.childNodes).find((n) => n.nodeType === 3 && n.textContent), r = words && o.pass.ownerDocument.createRange?.(), line = parseFloat(el.win.getComputedStyle(o.pass).lineHeight);
      if (r) { r.selectNodeContents(words!); const first = r.getClientRects()[0]; if (first && line) this.above = Math.max(0, Math.round(first.top - o.pass.getBoundingClientRect().top - (line - first.height) / 2)); }
      this.above ||= time.offsetTop + time.offsetHeight;
    }
    o.pass.addClass('is-mending');
    t.value = o.typed ?? o.text;
    this.list = el.createDiv({ cls: 'pdfr-names' });
    this.names = menu(this.list, () => this.place());
    const foot = el.createDiv({ cls: 'pdfr-mend-foot' }), button = (text: string, key: string, run: () => void, cls = ''): void => { const b = foot.createEl('button', { cls, text, attr: { type: 'button' } }); if (key && !Platform.isMobile) b.createEl('kbd', { text: key }); b.addEventListener('click', run); };
    button('Hear it', 'Tab', () => this.hear());
    if (o.heard !== o.text) button('As it was heard', '', () => { this.put(0, t.value.length, o.heard); });
    foot.createSpan({ cls: 'pdfr-mend-gap' });
    button('Cancel', 'Esc', () => this.cancel());
    button('Done', 'Enter', () => this.finish(), 'pdfr-done');
    // A press on a button leaves the keyboard in the field.
    el.addEventListener('mousedown', (e) => { if (e.target !== t) e.preventDefault(); });
    t.addEventListener('input', () => { if (this.putting) return; if (/[\n\r]/.test(t.value)) { const at = t.selectionStart; t.value = t.value.replace(/[\n\r]/g, ' '); t.setSelectionRange(at, at); } this.types(); this.grow(); this.suggest(); });
    t.addEventListener('keydown', (e) => this.key(e));
    // You goe elsewhere: what you typed stays. Another window in front is not elsewhere.
    t.addEventListener('blur', () => { if (this.open && t.ownerDocument.activeElement !== t) this.leave(true); });
    this.grow();
    t.focus({ preventScroll: true }); t.setSelectionRange(o.at.from, o.at.to);
  }
  get text(): string { return this.field.value; }
  get changed(): boolean { return this.text !== this.o.text; }
  private types(): void { this.touched = true; this.o.types(this.text); }
  has(at: EventTarget | null): boolean { return !!at && this.el.contains(at as Node); }
  focus(): void { this.field.focus({ preventScroll: true }); }

  private key(e: KeyboardEvent): void {
    e.stopPropagation();
    // What is being put together, an umlaut or a word of Japanese, has the key. An iPhone says so only with this number: the Enter that ends it comes after it has ended.
    if (e.isComposing || e.keyCode === 229) return;
    const plain = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey, used = (): void => e.preventDefault();
    if (plain && this.names.step(e.key)) used();
    else if (e.key === 'Enter') { used(); if (!plain || !this.names.take()) this.finish(); }
    else if (e.key === 'Tab' && plain) { used(); if (!this.names.take() && !(this.names.step('ArrowDown') && this.names.take())) this.hear(); }
    else if (e.key === 'Escape') { used(); if (this.names.open()) this.shutList(); else this.cancel(); }
    else if (plain && /^(?:Arrow(?:Left|Right)|Home|End)$/.test(e.key)) this.shutList();
  }
  private shutList(): void { this.turn++; this.names.show([]); }
  private hear(): void { this.shutList(); this.o.hear(Math.max(0, this.text.slice(0, this.field.selectionStart).trimStart().split(/\s+/).length - 1)); }
  private suggest(): void {
    const t = this.field;
    if (t.selectionStart !== t.selectionEnd) { this.shutList(); return; }
    const { now, later } = this.o.words(t.value, t.selectionStart), turn = ++this.turn;
    // Nothing is marked: Enter takes what you typed.
    const show = (all: Suggestion[]): void => { this.names.show(all.map((s) => ({ text: s.word, run: () => this.put(s.from, s.to, s.word) }))); };
    if (!later) { show(now); return; }
    // One list, not two after each other: what Tab takes must not change under your finger. Only if the other is slow, what is there first.
    let shown = false;
    const wait = window.setTimeout(() => { if (turn === this.turn && this.open) { shown = true; show(now); } }, SOON);
    later.then((all) => { window.clearTimeout(wait); if (turn === this.turn && this.open && !(shown && this.names.marked())) show(all); }, () => {});
  }
  /** Each letter asks anew; an answer to the one before means nothing any more. */
  private turn = 0;
  /** As if you had typed it, so that Cmd+Z in the field takes it back. */
  private put(from: number, to: number, word: string): void {
    const t = this.field;
    this.focus(); this.shutList();
    this.putting = true;
    t.setSelectionRange(from, to);
    let done = false;
    try { done = t.ownerDocument.execCommand('insertText', false, word); } catch { /* not in this browser */ }
    if (!done) { t.value = t.value.slice(0, from) + word + t.value.slice(to); t.setSelectionRange(from + word.length, from + word.length); }
    this.putting = false;
    this.types();
    this.grow();
  }
  /** As tall as its text; the paragraph around it makes room. */
  private grow(): void {
    const t = this.field, { pass } = this.o, above = this.above;
    t.setCssStyles({ height: '0' }); t.style.height = `${t.scrollHeight}px`;
    this.el.style.top = `${above}px`;
    pass.style.minHeight = `${above + this.el.offsetHeight}px`;
  }
  /** The list below the word you type, or above it where there is no room below. */
  private place(): void {
    if (!this.names.open()) return;
    const t = this.field, win = t.ownerDocument.defaultView, s = win?.getComputedStyle?.(t);
    if (!s?.font) return;
    const m = this.el.createDiv({ cls: 'pdfr-mirror' });
    for (const k of ['font', 'letterSpacing', 'wordSpacing', 'lineHeight', 'padding', 'textIndent', 'fontVariantNumeric', 'fontFeatureSettings'] as const) m.style[k] = s[k];
    m.style.width = `${t.clientWidth}px`;
    const from = t.value.slice(0, t.selectionStart).search(/\S*$/), line = parseFloat(s.lineHeight) || 24;
    m.setText(t.value.slice(0, from)); const mark = m.createSpan({ text: '.' }), x = mark.offsetLeft, y = mark.offsetTop;
    m.remove();
    const tall = this.list.offsetHeight, top = t.getBoundingClientRect().top + y, pane = this.o.pane.getBoundingClientRect(), up = top + line + tall + 8 > pane.bottom && top - tall - 8 > pane.top;
    this.list.style.left = `${Math.max(0, Math.min(x - 10, t.clientWidth - this.list.offsetWidth))}px`;
    this.list.style.top = `${up ? y - tall - 6 : y + line + 4}px`;
  }

  /** Kept, if anything is different. */
  finish(left = false): void { if (this.shut()) this.o.done(this.text, left); }
  cancel(left = false): void { if (this.shut()) this.o.cancel(left); }
  /** You goe elsewhere, or the page does: kept, like a press on *Done*. What is still there from before, and you have not touched, is not your word yet. */
  leave(left = false): void { if (this.o.typed !== undefined && !this.touched) this.cancel(left); else this.finish(left); }
  private shut(): boolean {
    if (!this.open) return false;
    this.open = false;
    this.el.remove(); this.o.pass.removeClass('is-mending'); this.o.pass.style.removeProperty('min-height');
    return true;
  }

  /** For the keyboard reminder. */
  keys(): Keys {
    const list = this.names.open();
    return [[...(list ? [['Choose', 'ArrowUp', 'ArrowDown'], ['Take the first word, or the chosen one', 'Tab']] : [['Hear it', 'Tab']]) as Row[], ['Done', 'Enter']], [[list ? 'Close the list' : 'Cancel', 'Escape']]];
  }
}

/** So many rows at once; the button counts all. */
const ROWS = 300;
/** The other places where the same was written, each with a tick. Gives back how to close it. */
export function chooseAgain(into: HTMLElement, all: Again[], o: { at(a: Again): number; hear(a: Again): void; correct(some: Again[]): void; closed(): void }): () => void {
  // Named by an element nobody sees: a label of its own would be shown over the list as a tip.
  const el = into.createDiv({ cls: 'pdfr-again', attr: { role: 'dialog', 'aria-labelledby': 'pdfr-again-name' } }), on = new Set(all), list = el.createDiv({ cls: 'pdfr-again-list' }), foot = el.createDiv({ cls: 'pdfr-mend-foot' }), ticks: HTMLInputElement[] = [];
  el.createSpan({ text: 'The same words elsewhere', attr: { id: 'pdfr-again-name', hidden: '' } });
  let open = true;
  const close = (): void => { if (!open) return; open = false; el.remove(); o.closed(); };
  const tell = (): void => { go.setText(on.size ? `Correct ${on.size}` : 'Correct'); go.disabled = !on.size; flip.setText(on.size ? 'None' : 'All'); };
  for (const a of all.slice(0, ROWS)) {
    const row = list.createDiv({ cls: 'pdfr-again-row' }), time = row.createEl('button', { cls: 'pdfr-again-time', text: clock(o.at(a)), attr: { type: 'button', 'aria-label': `Hear it at ${clock(o.at(a))}` } }), label = row.createEl('label'), tick = label.createEl('input', { type: 'checkbox' }), says = label.createSpan();
    time.addEventListener('click', () => o.hear(a));
    tick.checked = true; ticks.push(tick);
    says.createSpan({ text: `${a.before} ` }); says.createEl('b', { text: a.said }); says.createSpan({ text: ` ${a.after}` });
    tick.addEventListener('change', () => { if (tick.checked) on.add(a); else on.delete(a); tell(); });
  }
  if (all.length > ROWS) list.createEl('p', { text: `And ${all.length - ROWS} more, which go along with All and None.` });
  const flip = foot.createEl('button', { attr: { type: 'button' } });
  flip.addEventListener('click', () => { if (on.size) on.clear(); else for (const a of all) on.add(a); for (const t of ticks) t.checked = on.size > 0; tell(); });
  foot.createSpan({ cls: 'pdfr-mend-gap' });
  foot.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', close);
  const go = foot.createEl('button', { cls: 'pdfr-done', attr: { type: 'button' } });
  go.addEventListener('click', () => { const some = all.filter((a) => on.has(a)); close(); o.correct(some); });
  tell();
  return close;
}

/** What you typed in a passage that reads otherwise by now: to read and to copy, and nothing is replaced. Gives back how to close it. */
export function showDraft(into: HTMLElement, d: { at: string; text: string }, o: { copy(): Promise<void>; discard(): void; closed(): void }): () => void {
  const el = into.createDiv({ cls: 'pdfr-again pdfr-draft', attr: { role: 'dialog', 'aria-labelledby': 'pdfr-draft-name' } }), foot = (el.createEl('p', { text: `What you typed at ${d.at}. The passage reads otherwise now, so nothing is replaced. Copy it, and correct the passage as it stands.`, attr: { id: 'pdfr-draft-name' } }), el.createDiv({ cls: 'pdfr-again-list pdfr-draft-text', text: d.text }), el.createDiv({ cls: 'pdfr-mend-foot' }));
  let open = true;
  const close = (): void => { if (!open) return; open = false; el.remove(); o.closed(); }, button = (text: string, run: () => void, cls = ''): HTMLElement => { const b = foot.createEl('button', { cls, text, attr: { type: 'button' } }); b.addEventListener('click', run); return b; };
  button('Discard', () => { o.discard(); close(); });
  foot.createSpan({ cls: 'pdfr-mend-gap' });
  button('Close', close);
  const copy = button('Copy', () => { void o.copy().then(() => copy.setText('Copied'), () => copy.setText('Select it and copy')); }, 'pdfr-done');
  return close;
}
