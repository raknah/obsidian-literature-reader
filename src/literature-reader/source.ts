/** The window Source: from a passage quoted in a book, a note of its own (reading workflow, section 7). Who opened it makes the note. */
import { Modal, type App } from 'obsidian';
import { chapterOf, readReference, type Reference } from '../core/pdf-source.ts';

export interface SourceOptions {
  /** What is printed with the passage, as read; '' if nothing is. */
  reference: string;
  /** Proposed from the author of the literature note; '' if unknown. */
  translation: string;
  /** The title an abbreviation stands for in this book; null: not found. May take a second. */
  spell(short: string): Promise<string | null>;
  /** The name of the note there is for this text; null: none, it will be made. */
  book(title: string): string | null;
  /** What the note will be called, and whether there is one already. */
  note(title: string, ref: Reference): { file: string; there: boolean };
  /** An error is shown in the window, which stays. */
  save(o: { title: string; ref: Reference; translation: string }): Promise<unknown>;
}
/** One place or two, each in one piece: 71–80, 514a–515c. Anything else is kept as you type it. */
const VERSES = /^([^\s–-]*\d[^\s–-]*)\s*[-–]\s*([^\s–-]*\d[^\s–-]*)$/;
const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();

export class SourceWindow extends Modal {
  private o: SourceOptions;
  private busy = false;
  private closed = false;
  constructor(app: App, o: SourceOptions) { super(app); this.o = o; }

  onOpen(): void {
    const el = this.contentEl, o = this.o;
    this.closed = false;
    this.modalEl.addClass('pdfr-window'); this.setTitle('Source'); el.addClass('pdfr-form');
    const field = (name: string, value = ''): { input: HTMLInputElement; hint: HTMLElement } => {
      const r = el.createEl('label', { cls: 'pdfr-field pdfr-src-row' }); r.createSpan({ text: name });
      const input = r.createEl('input', { type: 'text', attr: { 'aria-label': name, spellcheck: 'false', autocomplete: 'off' } }); input.value = value;
      return { input, hint: r.createSpan({ cls: 'pdfr-src-hint' }) };
    };
    const reference = field('Reference', o.reference), text = field('Text'), chapter = field('Chapter'), verses = field('Verses'), translation = field('Translation', o.translation);
    const row = el.createDiv({ cls: 'pdfr-field pdfr-src-row' }); row.createSpan({ text: 'Note' });
    const file = row.createSpan({ cls: 'pdfr-src-file', attr: { 'aria-label': 'Note' } });
    const why = el.createEl('p', { cls: 'pdfr-wrong', attr: { role: 'alert' } }), says = el.createEl('p', { cls: 'pdfr-there' });
    const foot = el.createDiv({ cls: 'pdfr-foot' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const make = foot.createEl('button', { cls: 'mod-cta', text: 'Make the note' });

    /** The followers you have typed in yourself; emptied, a field follows again. */
    const own = new Set<HTMLInputElement>();
    /** What the book was last asked: `title` is missing until it answers. Another abbreviation makes another record. */
    let asked: { short: string; title?: string | null } = { short: '' };
    let touched = false;

    const refer = (): Reference | null => readReference(reference.input.value, 'typed'), short = (): string => refer()?.short ?? '';
    /** The reference as the fields have it; null: they do not say where. */
    const read = (): Reference | null => {
      const c = tidy(chapter.input.value), at = tidy(verses.input.value), v = VERSES.exec(at), sep = refer()?.sep;
      if (!c && !at) return null;
      return { short: short() || tidy(text.input.value), chapter: chapterOf(c), from: v?.[1] ?? at, ...(v ? { to: v[2] } : {}), ...(sep ? { sep } : {}) };
    };
    const look = (): void => {
      const title = tidy(text.input.value), ref = read(), note = title && ref ? o.note(title, ref) : null;
      reference.hint.setText(!touched && o.reference ? 'read from the page' : '');
      text.hint.setText(title ? (o.book(title) === null ? 'no note yet: will be made' : '') : own.has(text.input) || !asked.short ? '' : asked.title === undefined ? 'looking in this book…' : asked.title === null ? 'not in this book: type it once' : '');
      translation.hint.setText(o.translation && translation.input.value === o.translation ? 'the author’s? check' : '');
      file.setText(note?.file ?? '');
      says.setText(note?.there ? `There is a note already: ${note.file}. It opens.` : ''); why.toggleClass('is-spare', !!note?.there); make.setText(note?.there ? 'Open' : 'Make the note');
    };
    const set = (f: HTMLInputElement, value: string): void => { if (!own.has(f)) f.value = value; };
    const follow = (): void => {
      const r = refer();
      set(chapter.input, r ? String(r.chapter) : ''); set(verses.input, r ? (r.to ? `${r.from}–${r.to}` : r.from) : '');
      if (short() !== asked.short) {
        const mine: typeof asked = asked = { short: short() };
        if (mine.short) {
          const answer = (title: string | null): void => {
            if (this.closed || asked !== mine) return;
            mine.title = title; set(text.input, title ?? ''); look();
            // Only while you have done nothing yet: the cursor never leaves a field under your hands.
            if (!touched && o.reference && !text.input.value && reference.input.ownerDocument.activeElement === reference.input) text.input.focus();
          };
          // A book that cannot be read has no title to give.
          void o.spell(mine.short).then(answer, () => answer(null));
        }
      }
      set(text.input, asked.title ?? '');
      look();
    };

    reference.input.addEventListener('input', () => { touched = true; why.setText(''); follow(); });
    for (const { input } of [text, chapter, verses]) input.addEventListener('input', () => { if (input.value.trim()) own.add(input); else own.delete(input); why.setText(''); look(); });
    translation.input.addEventListener('input', () => { why.setText(''); look(); });

    const done = async (): Promise<void> => {
      if (this.busy) return;
      const title = tidy(text.input.value), ref = read(), wrong = (f: HTMLInputElement, message: string): void => { why.setText(message); f.focus(); };
      if (!title) return wrong(text.input, 'The text needs a title.');
      if (!ref) return wrong(chapter.input, 'Where in the text? A chapter, or verses, or both.');
      this.busy = true; why.setText('');
      try { await o.save({ title, ref, translation: tidy(translation.input.value) }); this.close(); }
      catch (e) { why.setText((e as Error).message); } finally { this.busy = false; }
    };
    for (const { input } of [reference, text, chapter, verses, translation]) input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.key !== 'Enter') return;
      e.preventDefault(); void done();
    });
    make.addEventListener('click', () => void done());
    reference.input.focus();
    follow();
  }
  onClose(): void { this.closed = true; this.contentEl.empty(); }
}
