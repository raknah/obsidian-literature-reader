/** Two windows. The first is that of the ribbon button: a work by its title or number, or a PDF from the Mac. */
import { Modal, Platform, type App, type TFile } from 'obsidian';
import { videoOf, type Video } from '../core/youtube.ts';
import type { Ready } from './add.ts';
import type { Work } from './library.ts';
import { looking, openWhich, type WhichOptions } from './which.ts';

export class AddWindow extends Modal {
  private o: Omit<WhichOptions, 'words' | 'now' | 'onWork' | 'onNote' | 'onHand'> & {
    /** `pdf`: the one that goes with it, if you gave one. */
    onWork(w: Work, pdf: Ready | null): Promise<void>; onNote(path: string, pdf: Ready | null): void; onHand?(pdf: Ready | null): void;
    onPdf(): void; onDrop(files: File[]): void; /** An address of a lecture on YouTube. */ onVideo(v: Video): void; fromDisk(then: (f: File) => void): void; ready(f: File): Promise<Ready | null>;
  };
  private stop: (() => void) | null = null;
  /** The PDF you gave along; it may still be read when you choose the work, which then waits for it. */
  private pdf: Promise<Ready | null> | null = null;
  constructor(app: App, o: AddWindow['o']) { super(app); this.o = o; }
  onOpen(): void {
    const o = this.o, then = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => { this.close(); f(...a); };
    this.modalEl.addClass('pdfr-window'); this.setTitle('Add to your library');
    const first = { name: 'Choose a PDF, EPUB or recording', small: Platform.isMobile ? 'From your files' : 'From this computer, or drop it here', take: then(() => o.onPdf()) };
    const along = (go: (pdf: Ready | null) => void): void => { if (this.pdf) void this.pdf.then(go); else go(null); };
    const options: WhichOptions = { notes: o.notes, search: o.search, words: '', now: false, head: false, asks: 'Title, author, DOI, ISBN or YouTube link', first, onWork: (w) => { looking(this.contentEl); along((pdf) => { void o.onWork(w, pdf).finally(() => this.close()); }); }, onNote: then((path) => along((pdf) => o.onNote(path, pdf))), onHand: o.onHand && then(() => along((pdf) => o.onHand!(pdf))) };
    this.stop = openWhich(this.contentEl, options);
    const field = this.contentEl.querySelector('input')!, row = this.contentEl.querySelector('.pdfr-which-in')!.createDiv({ cls: 'pdfr-with' });
    // With words in the field a PDF belongs to what you are looking for; without, the PDF itself says what it is.
    const draw = (name = ''): void => {
      row.empty(); options.first = this.pdf ? undefined : first;
      if (this.pdf) {
        const says = row.createSpan({ attr: { role: 'status' } });
        says.createEl('b', { text: name }); says.createSpan({ text: ' goes with the one you choose' });
        row.createEl('button', { text: 'Remove', attr: { 'aria-label': `Remove ${name}` } }).addEventListener('click', () => { this.pdf = null; draw(); field.focus(); });
      } else if (field.value.trim()) row.createEl('button', { cls: 'pdfr-other', text: 'Add its file too' }).addEventListener('click', () => o.fromDisk(take));
    };
    const take = (f: File): void => {
      const mine = this.pdf = o.ready(f).catch(() => null);
      draw(f.name); field.focus();
      // It cannot be used, and you were told why.
      void mine.then((r) => { if (!r && this.pdf === mine) { this.pdf = null; draw(); } });
    };
    // The address of a video is an answer already.
    field.addEventListener('input', () => { const v = this.pdf ? null : videoOf(field.value); if (v) { this.stop?.(); then(() => o.onVideo(v))(); return; } if (!this.pdf) draw(); });
    this.modalEl.addEventListener('dragover', (e) => { e.preventDefault(); this.modalEl.addClass('is-over'); });
    this.modalEl.addEventListener('dragleave', () => this.modalEl.removeClass('is-over'));
    this.modalEl.addEventListener('drop', (e) => { const all = [...(e.dataTransfer?.files ?? [])], f = all[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); this.modalEl.removeClass('is-over'); if (this.pdf || field.value.trim()) take(f); else { this.close(); o.onDrop(all); } });
    field.focus();
  }
  onClose(): void { this.stop?.(); this.contentEl.empty(); }
}

/** Which work a cited key stands for. */
export class FindWindow extends Modal {
  private heading: string;
  private o: WhichOptions;
  private stop: (() => void) | null = null;
  constructor(app: App, heading: string, o: WhichOptions) { super(app); this.heading = heading; this.o = o; }
  onOpen(): void {
    this.modalEl.addClass('pdfr-window'); this.setTitle(this.heading);
    this.stop = openWhich(this.contentEl, { ...this.o, head: false, onWork: (w) => { looking(this.contentEl); this.o.onWork(w); } });
    this.contentEl.querySelector('input')?.focus();
  }
  onClose(): void { this.stop?.(); this.contentEl.empty(); }
}

/** On a phone nothing can stand beside a PDF: what is asked about it comes in a window. */
export class QuestionWindow extends Modal {
  pdf: TFile;
  title = '';
  /** Closed by the plugin, not by you. */
  done = false;
  filling = false;
  stop: (() => void) | null = null;
  private gone: () => void;
  constructor(app: App, pdf: TFile, gone: () => void) { super(app); this.pdf = pdf; this.gone = gone; }
  onOpen(): void { this.modalEl.addClass('pdfr-window'); }
  onClose(): void { this.stop?.(); this.contentEl.empty(); this.gone(); }
}
