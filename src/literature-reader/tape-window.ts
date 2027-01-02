/** The window Add a recording: what it is called, who speaks, and the names and terms you use. Enter, and the rest happens by itself. The same window asks for a lecture that is only a link yet. */
import { Modal, Notice, Platform, setIcon, type App } from 'obsidian';
import { speakers, unlinked, type Person } from '../core/people.ts';
import { offerPeople, otherwise, sayName } from './people.ts';

export interface TapeAnswer { title: string; speaker: string; year: string; terms: string; /** You want Whisper for it. */ whisper: boolean; /** Where each file stood in `files`, in the order you want to hear them. */ order: number[] }
/** What is known of a lecture; `say`: why it is not more. */
export interface Guess { title?: string; speaker?: string; year?: string; say?: string }
export interface TapeOptions {
  /** The names of its files, in the order they are played; none for a link. */
  files: string[];
  title: string; speaker: string; year?: string; terms: string;
  /** Whether you can choose Whisper. Only it listens to names and terms. */
  whisper: 'ask' | 'always' | 'no';
  /** Whom your notes know. */
  people?: () => Person[];
  /** The note it goes to, if there is one: then its title and speaker are known. */
  note?: string;
  /** Of a link: its heading, and what YouTube says, which fills the fields you have not touched. */
  link?: { heading: string; guess: Promise<Guess> };
  /** An error is shown in the window, which stays. `far`: how much is copied, 0 to 1; false once you have closed the window, and then nothing is added. */
  save(o: TapeAnswer, far: (part: number) => boolean): Promise<unknown>;
}

export class TapeWindow extends Modal {
  private o: TapeOptions;
  private busy = false; private gone = false;
  constructor(app: App, o: TapeOptions) { super(app); this.o = o; }
  onOpen(): void {
    const el = this.contentEl, o = this.o, order = o.files.map((_, i) => i), one = o.files.length === 1;
    this.modalEl.addClass('pdfr-window'); this.setTitle(o.link?.heading ?? 'Add a recording'); el.addClass('pdfr-form');
    const there = el.createEl('p', { cls: 'pdfr-there', attr: { role: 'status' }, text: o.link ? 'Asking YouTube what it is called' : one ? (o.note ? `${o.files[0]} goes to ${o.note}.` : o.files[0]) : `${o.files.length} files become one recording${o.note ? `, which goes to ${o.note}` : ''}. They are played in this order.` });
    if (o.files.length > 1) this.list(el.createEl('ol', { cls: 'pdfr-parts' }), order);
    const field = (name: string, value: string, hint = ''): HTMLInputElement => { const r = el.createEl('label', { cls: 'pdfr-field' }); r.createSpan({ text: name }); const i = r.createEl('input', { type: 'text', attr: { 'aria-label': name, autocomplete: 'off', placeholder: hint } }); i.value = value; return i; };
    const title = o.note ? null : field('Title', o.title), speaker = o.note ? null : field('Speaker', o.speaker, 'First name and surname'), names = speaker && el.createDiv({ cls: 'pdfr-names' }), same = speaker && el.createDiv(), year = o.note ? null : field('Year', o.year ?? '');
    // A guessed speaker gets the name your notes have for them, and you can take that back.
    const settle = (): void => {
      if (!speaker || !same || !o.people) return;
      same.empty();
      const all = speakers(speaker.value).split('\n').filter((n) => n.trim()), is = all.length === 1 ? otherwise(all, o.people())[0] : undefined;
      if (!is) return;
      const put = (name: string): void => { speaker.value = name; touched.add(speaker); same.empty(); speaker.focus(); };
      if (is.sure) { speaker.value = is.name; sayName(same, `Your notes write ${is.said} like this.`, `Keep ${is.said}`, () => put(is.said)); } else sayName(same, `${is.said} may be ${is.name} in your notes.`, `Use ${is.name}`, () => put(is.name));
    };
    const touched = new Set<HTMLInputElement>(), chose = speaker && names && o.people ? offerPeople(speaker, names, o.people, false, () => { touched.add(speaker); same?.empty(); }) : null;
    speaker?.addEventListener('input', () => same?.empty()); settle();
    let box: HTMLInputElement | null = null;
    if (o.whisper === 'ask') { const r = el.createEl('label', { cls: 'pdfr-field pdfr-whisper' }); r.createSpan({ text: 'Use Whisper' }); box = r.createEl('input', { type: 'checkbox' }); r.createEl('small', { text: 'For many names or foreign words. Slower.' }); }
    const terms = o.whisper === 'no' ? null : field('Names and terms', o.terms, 'Hippocampus, Ramón y Cajal'), says = o.link ? null : el.createEl('p', { cls: 'pdfr-there' });
    const shows = (): void => { const on = !box || box.checked; terms?.parentElement?.toggle(on); says?.setText(`${terms && on ? 'Words that are hard to hear are then more often spelled right. ' : ''}The talk has to be in English.`); };
    box?.addEventListener('change', () => { shows(); if (box.checked) terms?.focus(); }); shows();
    const why = el.createEl('p', { cls: 'pdfr-wrong', attr: { role: 'alert' } }), foot = el.createDiv({ cls: 'pdfr-foot' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    const add = foot.createEl('button', { cls: 'mod-cta', text: 'Add' });
    const done = async (): Promise<void> => {
      if (this.busy) return;
      if (title && !title.value.trim()) { why.setText(o.link ? 'The lecture needs a title.' : 'A recording needs a title.'); title.focus(); return; }
      if (year && !/^(?:\d{4})?$/.test(year.value.trim())) { why.setText('The year has four digits, such as 1998.'); year.focus(); return; }
      this.busy = true; why.setText(''); add.disabled = true;
      const far = (part: number): boolean => { if (this.gone) return false; add.setText(`Copying, ${Math.floor(part * 100)} %`); return true; };
      try { await o.save({ title: title?.value.trim() ?? '', speaker: unlinked(speaker?.value ?? '').trim(), year: year?.value.trim() ?? '', terms: box && !box.checked ? '' : terms?.value.trim() ?? '', whisper: !!box?.checked, order }, far); this.close(); } catch (e) { if (this.gone) new Notice((e as Error).message, 10000); else why.setText((e as Error).message); } finally { this.busy = false; add.disabled = false; add.setText('Add'); }
    };
    for (const f of [title, speaker, year, terms]) { f?.addEventListener('input', () => touched.add(f)); f?.addEventListener('keydown', (e) => { if (e.isComposing || (f === speaker && chose?.(e))) return; if (e.key === 'Enter') { e.preventDefault(); void done(); } }); }
    add.addEventListener('click', () => void done());
    // On a phone the keyboard would lie over the button, and a good guess needs only that.
    if (o.link && Platform.isMobile) add.focus(); else { (title ?? (box ? null : terms) ?? add).focus(); title?.select(); }
    void o.link?.guess.then((g) => {
      if (!there.isConnected) return;
      there.setText(g.say ?? 'Check these three: they are guessed from the title of the video.');
      for (const [f, v] of [[title, g.title], [speaker, g.speaker], [year, g.year]] as const) if (f && v && !touched.has(f)) { f.value = v; if (f === speaker) settle(); }
      if (title && !touched.has(title) && title.ownerDocument.activeElement === title) title.select();
    });
  }
  /** The files, each with a way up and down. */
  private list(into: HTMLElement, order: number[]): void {
    const draw = (focus = -1, up = true): void => {
      into.empty();
      order.forEach((f, i) => {
        const row = into.createEl('li'), name = this.o.files[f]; row.createSpan({ text: name });
        const move = (by: number, icon: string, label: string): void => {
          const b = row.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': `${label}: ${name}` } }); setIcon(b, icon);
          b.disabled = !(i + by in order);
          b.addEventListener('click', () => { [order[i], order[i + by]] = [order[i + by], order[i]]; draw(i + by, by < 0); });
          if (focus === i && up === by < 0) (b.disabled ? row.querySelector<HTMLElement>('button:not(:disabled)') : b)?.focus();
        };
        move(-1, 'chevron-up', 'Play earlier'); move(1, 'chevron-down', 'Play later');
      });
    };
    draw();
  }
  onClose(): void { this.gone = true; this.contentEl.empty(); }
}
