/** Two windows. The first is that of the ribbon button: a work by its title or number, or a PDF from the Mac. */
import { Modal, Platform, type App, type TFile } from 'obsidian';
import type { Work } from './library.ts';
import { looking, openWhich, type WhichOptions } from './which.ts';

export class AddWindow extends Modal {
  private o: Omit<WhichOptions, 'words' | 'now' | 'onWork'> & { onWork(w: Work): Promise<void> } & { onPdf: () => void; onDrop(f: File): void };
  private stop: (() => void) | null = null;
  constructor(app: App, o: AddWindow['o']) { super(app); this.o = o; }
  onOpen(): void {
    const o = this.o, then = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => { this.close(); f(...a); };
    this.modalEl.addClass('pdfr-window'); this.setTitle('Add to your library');
    this.stop = openWhich(this.contentEl, { ...o, words: '', now: false, head: false, first: { name: 'Choose a PDF', small: Platform.isMobile ? 'From your files' : 'From this Mac, or drop it here', take: then(o.onPdf) }, onWork: (w) => { looking(this.contentEl); void o.onWork(w).finally(() => this.close()); }, onNote: then(o.onNote), onHand: o.onHand && then(o.onHand) });
    this.modalEl.addEventListener('dragover', (e) => { e.preventDefault(); this.modalEl.addClass('is-over'); });
    this.modalEl.addEventListener('dragleave', () => this.modalEl.removeClass('is-over'));
    this.modalEl.addEventListener('drop', (e) => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); this.close(); o.onDrop(f); });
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
