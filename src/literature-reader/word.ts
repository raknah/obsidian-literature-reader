/** The row of the pen that says what a word means, and keeps it (reading workflow, 14.1). The word notes are Custom SRS's. */
import type { Had, Meaning } from '../core/words.ts';

export interface WordOptions {
  text: string;
  /** Null: there is no such word. An error: it could not be asked. */
  look(): Promise<Meaning | null>;
  /** The note you have for a word. */
  have(word: string): Had | null;
  /** Fails if the word was not kept; you have been told then. */
  onKeep(m: Meaning, sense: number): Promise<void>;
  onReading(text: string): void;
  onOpen(path: string): void;
  /** Everything the note says, to correct it: for the word at `path`, else the one just kept. Missing if Custom SRS has no such window. */
  onDetails?(path?: string): void;
  /** You ask for the meaning yourself: nothing is looked up before. */
  wait?: boolean;
  /** Dictionaries on the web, in your browser. */
  onWeb(): void;
}
export interface WordRow { /** `W`. */ press(): void; /** The pen closes: what you typed as your reading is kept. */ close(): void; /** A meaning you are writing would be lost. */ held(): boolean }

/** `pen.page`: the keyboard goes back to the page. `pen.done`: you are finished with the word. */
export function openWord(el: HTMLElement, o: WordOptions, pen: { place(): void; page(): void; done(): void }): WordRow {
  let had = o.have(o.text), found: Meaning | null | undefined, offline = false, wanted = false, closed = false, asked = !o.wait;
  /** The meaning that was kept, or is being kept. */
  let kept = '';
  let field: HTMLInputElement | HTMLTextAreaElement | null = null, writing = false;
  /** Your reading: as it is in the note, and as you last typed it. */
  let was = had?.reading ?? '', typed = was;

  const small = (text: string): void => { el.createEl('small', { text }); };
  const act = (text: string, run: () => void, key = ''): void => { const b = el.createEl('button', { cls: 'pdfr-word-do', text }); if (key) b.createEl('kbd', { text: key }); b.addEventListener('click', run); };
  const input = (label: string, value: string, enter: () => void): void => {
    const f = field = el.createEl('textarea', { attr: { placeholder: label, 'aria-label': label, rows: '1' } });
    f.value = value;
    const grow = (): void => { f.style.removeProperty('height'); f.addClass('pdfr-auto'); if (f.scrollHeight) { const h = Math.min(f.scrollHeight, 120) + f.offsetHeight - f.clientHeight; f.removeClass('pdfr-auto'); f.style.height = `${h}px`; } pen.place(); };
    f.addEventListener('input', () => { if (!writing) typed = f.value; grow(); });
    f.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enter(); } else if (e.key === 'Escape') { e.preventDefault(); pen.page(); }
    });
    grow();
    f.focus({ preventScroll: true });
  };
  const flush = (): void => {
    const now = typed.trim();
    if (now === was.trim()) return;
    was = now;
    o.onReading(now);
  };

  const keep = (m: Meaning, sense: number): void => {
    if (kept) return;
    kept = m.senses[sense]; writing = false; wanted = false;
    draw();
    o.onKeep(m, sense).catch(() => { kept = ''; if (!closed) draw(); });
  };
  const press = (): void => {
    if (kept) field?.focus({ preventScroll: true });
    else if (had) keep({ word: had.word, pos: '', ipa: '', senses: [had.meaning || had.word], source: 'mac' }, 0);
    else if (found) keep(found, 0);
    else if (!asked) ask();
    else if (found === undefined && !offline) { wanted = true; draw(); } else if (writing) field?.focus({ preventScroll: true }); else { writing = true; draw(); }
  };

  function draw(): void {
    el.empty();
    field = null;
    const m = found, head = el.createDiv({ cls: 'pdfr-word-head' });
    head.createEl('b', { text: had?.word ?? m?.word ?? o.text });
    const kind = had || !m ? '' : [m.pos, m.from && `from ${m.from}`, m.source === 'wikipedia' && 'Wikipedia'].filter(Boolean).join(', ');
    if (kind) head.createEl('small', { text: kind });
    if (kept) {
      el.createEl('p', { text: kept });
      input('My reading', typed, () => { flush(); pen.done(); });
      if (o.onDetails) act('Details', () => o.onDetails!());
    } else if (had) {
      el.createEl('p', { text: had.meaning });
      if (had.reading) el.createEl('p', { cls: 'pdfr-word-mine', text: had.reading });
      const { path } = had;
      act('Add this sentence', press, 'W'); act('Open', () => o.onOpen(path)); if (o.onDetails) act('Details', () => o.onDetails!(path));
    } else if (m) {
      m.senses.forEach((s, i) => {
        const b = el.createEl('button', { cls: 'pdfr-sense' });
        b.createSpan({ text: s });
        if (!i) b.createEl('kbd', { text: 'W' });
        b.addEventListener('click', () => keep(m, i));
      });
    } else if (!asked) act('Look it up', press, 'W');
    else if (m === undefined && !offline) small(wanted ? 'It is kept as soon as its meaning is here.' : 'Looking it up…');
    else {
      small(offline ? 'The dictionary could not be reached.' : 'No meaning found.');
      if (writing) input('Its meaning', '', () => { const s = field!.value.replace(/\s+/g, ' ').trim(); if (s) keep({ word: o.text, pos: '', ipa: '', senses: [s], source: 'wiktionary' }, 0); });
      else { act('Write its meaning', press, 'W'); if (!offline) act('Other dictionaries', () => o.onWeb()); }
    }
    pen.place();
  }

  function ask(): void { asked = true; draw(); find(); }
  const find = (): void => void o.look().then((m) => { found = m; }, () => { offline = true; }).then(() => {
    if (closed) return;
    // Kept under its plain form, which you may have a note for already.
    if (found) { had = o.have(found.word); was = typed = had?.reading ?? ''; }
    if (wanted && (had || found)) press(); else draw();
  });
  draw();
  if (!had && asked) find();
  return { press, held: () => writing && !!field?.value.trim(), close: () => { flush(); closed = true; } };
}
