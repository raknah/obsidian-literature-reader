/** The window New concept note: title, file and chapter (reading workflow, section 6); an idea has no chapter. Who opened it makes the note. */
import { Modal, type App } from 'obsidian';
import { fileName } from '../core/note-make.ts';
import { fit } from '../core/pdf-names.ts';
import { menu } from './pen.ts';

export interface ConceptOptions {
  heading?: string;
  /** The one proposed, and those to choose from. Without them there is no index to join, and the file is named as typed. */
  chapter?: string; chapters?: string[];
  /** The name of the note there is already for this title or file; null if a new one would be made. */
  there(title: string, file: string): string | null;
  /** An error is shown in the window, which stays. */
  save(o: { title: string; file: string; chapter: string }): Promise<unknown>;
}
/** Chapters shown at once. */
const MOST = 8;

export class ConceptWindow extends Modal {
  private o: ConceptOptions;
  private busy = false;
  constructor(app: App, o: ConceptOptions) { super(app); this.o = o; }

  onOpen(): void {
    const el = this.contentEl, o = this.o;
    this.modalEl.addClass('pdfr-window'); this.setTitle(o.heading ?? 'New concept note'); el.addClass('pdfr-form');
    const field = (name: string): HTMLInputElement => { const r = el.createEl('label', { cls: 'pdfr-field' }); r.createSpan({ text: name }); return r.createEl('input', { type: 'text', attr: { 'aria-label': name, spellcheck: name === 'File' ? 'false' : 'true', autocomplete: 'off' } }); };
    const title = field('Title'), file = field('File'), all = o.chapters, chapter = all && field('Chapter'), list = chapter && menu(el.createDiv({ cls: 'pdfr-names' }), () => {});
    if (chapter) chapter.value = o.chapter ?? '';
    const why = el.createEl('p', { cls: 'pdfr-wrong', attr: { role: 'alert' } }), says = el.createEl('p', { cls: 'pdfr-there' });
    const foot = el.createDiv({ cls: 'pdfr-foot' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const make = foot.createEl('button', { cls: 'mod-cta', text: 'Make' });

    /** The file follows the title until you name it yourself; emptied, it follows again. */
    let own = false;
    const look = (): void => {
      const there = title.value.trim() ? o.there(title.value, file.value) : null;
      says.setText(there ? `There is a note already: ${there}. It opens${all ? ', and joins the index' : ''}.` : ''); why.toggleClass('is-spare', !!there); make.setText(there ? 'Open' : 'Make'); why.setText('');
    };
    title.addEventListener('input', () => { if (!own) file.value = title.value.trim() ? fileName(title.value, all ? 'hyphens' : 'as typed') : ''; look(); });
    file.addEventListener('input', () => { own = !!file.value.trim(); look(); });

    if (chapter && list) {
      const offer = (query: string): void => list.show(all.filter((c) => !query || fit(c, query) < 9).slice(0, MOST).map((c) => ({ text: c, run: () => { chapter.value = c; list.show([]); chapter.focus(); list.show([]); } })));
      // All of them at first: the one proposed is only a proposal.
      chapter.addEventListener('focus', () => { chapter.select?.(); offer(''); });
      chapter.addEventListener('input', () => offer(chapter.value.trim()));
      chapter.addEventListener('blur', () => list.show([]));
    }
    el.addEventListener('mousedown', (e) => { if ((e.target as HTMLElement).closest('.pdfr-names')) e.preventDefault(); });

    const done = async (): Promise<void> => {
      if (this.busy) return;
      if (!title.value.trim()) { why.setText('A note needs a title.'); title.focus(); return; }
      this.busy = true;
      try { await o.save({ title: title.value.trim(), file: file.value.trim(), chapter: chapter?.value.replace(/\s+/g, ' ').trim() ?? '' }); this.close(); }
      catch (e) { why.setText((e as Error).message); } finally { this.busy = false; }
    };
    for (const f of [title, file, ...(chapter ? [chapter] : [])]) f.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (f === chapter && list?.step(e.key)) { e.preventDefault(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (f !== chapter || !list?.take()) void done();
    });
    make.addEventListener('click', () => void done());
    title.focus();
  }
  onClose(): void { this.contentEl.empty(); }
}
