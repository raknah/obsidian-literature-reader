/** One form for a reference: filled in by hand, or changed. It gives back the whole record; who asked writes it. */
import { Modal, type App } from 'obsidian';
import { isbn13 } from '../core/pdf-identify.ts';
import { lines, typed, yearOf, type Csl } from '../core/reference.ts';
import { unlinked, type Person } from '../core/people.ts';
import { offerPeople, otherwise, sayName } from './people.ts';

const KINDS: Record<string, string> = { 'article-journal': 'Article', book: 'Book', chapter: 'Chapter', 'paper-conference': 'Conference paper', article: 'Preprint', thesis: 'Thesis', report: 'Report', webpage: 'Web page', speech: 'Lecture' };
type Field = 'title' | 'author' | 'year' | 'container-title' | 'volume' | 'issue' | 'page' | 'publisher' | 'publisher-place' | 'edition' | 'DOI' | 'ISBN' | 'URL';
const NAMES: Record<Field, string> = { title: 'Title', author: 'Authors', year: 'Year', 'container-title': 'Journal', volume: 'Volume', issue: 'Issue', page: 'Pages', publisher: 'Publisher', 'publisher-place': 'Place', edition: 'Edition', DOI: 'DOI', ISBN: 'ISBN', URL: 'Link' };
const ARTICLE: Field[] = ['title', 'author', 'year', 'container-title', 'volume', 'issue', 'page', 'DOI', 'URL'];
const FIELDS: Record<string, Field[]> = {
  'article-journal': ARTICLE, 'paper-conference': ARTICLE, book: ['title', 'author', 'year', 'publisher', 'publisher-place', 'edition', 'ISBN'], chapter: ['title', 'author', 'year', 'container-title', 'page', 'publisher', 'publisher-place', 'ISBN', 'DOI'],
  article: ['title', 'author', 'year', 'publisher', 'DOI', 'URL'], thesis: ['title', 'author', 'year', 'publisher', 'URL'], report: ['title', 'author', 'year', 'publisher', 'URL', 'DOI'], webpage: ['title', 'author', 'year', 'container-title', 'URL'], speech: ['title', 'author', 'year', 'publisher', 'URL'],
};
const short = (v: string): string | number | undefined => (/^\d{1,9}$/.test(v) ? Number(v) : v || undefined);

export class ReferenceForm extends Modal {
  private csl: Csl;
  private heading: string;
  private save: (csl: Csl) => Promise<unknown>;
  /** What stands in the fields, also in those the kind you chose does not show. */
  private said: Partial<Record<Field, string>> = {};
  /** Whom your notes know. */
  private people: (() => Person[]) | null;
  constructor(app: App, heading: string, csl: Csl, save: (csl: Csl) => Promise<unknown>, people: (() => Person[]) | null = null) { super(app); this.heading = heading; this.csl = csl; this.save = save; this.people = people; }

  onOpen(): void {
    const c = this.csl;
    this.said = { title: c.title, author: lines(c.author), year: String(yearOf(c) ?? ''), ...Object.fromEntries((['container-title', 'volume', 'issue', 'page', 'publisher', 'publisher-place', 'edition', 'DOI', 'ISBN', 'URL'] as const).map((k) => [k, String(c[k] ?? '')])) };
    this.modalEl.addClass('pdfr-window'); this.setTitle(this.heading);
    this.draw(c.type);
  }

  private draw(type: string): void {
    const el = this.contentEl; el.empty(); el.addClass('pdfr-form');
    const row = (name: string): HTMLElement => { const r = el.createEl('label', { cls: 'pdfr-field' }); r.createSpan({ text: name }); return r; };
    const kinds = row('Kind').createEl('select');
    for (const [k, name] of Object.entries(KINDS[type] ? KINDS : { ...KINDS, [type]: type })) kinds.createEl('option', { text: name, value: k });
    kinds.value = type;
    kinds.addEventListener('change', () => this.draw(kinds.value));
    for (const f of FIELDS[type] ?? [...ARTICLE, 'publisher', 'ISBN'] as Field[]) {
      const r = row(f === 'container-title' ? (type === 'chapter' ? 'In' : type === 'webpage' ? 'Site' : NAMES[f]) : f === 'publisher' && type === 'thesis' ? 'University' : f === 'publisher' && type === 'speech' ? 'Source' : NAMES[f]);
      const input = f === 'author' ? r.createEl('textarea', { attr: { rows: '3', placeholder: 'One to a line', spellcheck: 'false' } }) : r.createEl('input', { type: 'text', attr: { spellcheck: f === 'title' ? 'true' : 'false', ...(f === 'year' ? { inputmode: 'numeric' } : {}) } });
      input.value = this.said[f] ?? '';
      input.dataset.field = f;
      input.addEventListener('input', () => { this.said[f] = input.value; input.removeClass('is-wrong'); });
      const chose = f === 'author' && this.people ? this.names(input) : null;
      input.addEventListener('keydown', (ev) => { const e = ev as KeyboardEvent; if (!e.isComposing && chose?.(e)) return; if (e.key === 'Enter' && !e.isComposing && (f !== 'author' || e.metaKey)) { e.preventDefault(); void this.done(type); } });
    }
    this.why = el.createEl('p', { cls: 'pdfr-wrong', attr: { role: 'alert' } });
    const foot = el.createDiv({ cls: 'pdfr-foot' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    foot.createEl('button', { cls: 'mod-cta', text: 'Save' }).addEventListener('click', () => void this.done(type));
    // Obsidian puts the cursor into the first field once this is done, and that is the kind.
    if (!this.said.title) window.setTimeout(() => el.querySelector('input')?.focus());
  }
  /** Under the authors: names of your notes while you type, and which of these your notes write otherwise. */
  private names(field: HTMLInputElement | HTMLTextAreaElement): (e: KeyboardEvent) => boolean {
    const el = this.contentEl, under = el.createDiv({ cls: 'pdfr-names' }), same = el.createDiv(), people = this.people!;
    const say = (): void => {
      same.empty();
      for (const x of otherwise(field.value.split('\n'), people()).slice(0, 3)) sayName(same, `${x.said} may be ${x.name} in your notes.`, `Use ${x.name}`, () => { field.value = field.value.split('\n').map((l) => (unlinked(l).trim() === x.said ? x.name : l)).join('\n'); this.said.author = field.value; say(); });
    };
    say(); field.addEventListener('blur', say);
    return offerPeople(field, under, people, true, () => { this.said.author = field.value; say(); });
  }
  private why!: HTMLElement;
  private wrong(f: Field, text: string): void { const i = this.contentEl.querySelectorAll('input'); for (const x of Array.from(i)) if (x.dataset.field === f) { x.addClass('is-wrong'); x.focus(); } this.why.setText(text); }

  private busy = false;
  private async done(type: string): Promise<void> {
    if (this.busy) return;
    const v = (f: Field): string => (this.said[f] ?? '').trim(), year = v('year'), isbn = v('ISBN'), was = this.csl;
    if (!v('title')) { this.wrong('title', 'A reference needs a title.'); return; }
    if (year && !/^\d{3,4}$/.test(year)) { this.wrong('year', 'The year is a number, such as 1936.'); return; }
    if (isbn && isbn !== (was.ISBN ?? '') && !isbn13(isbn)) { this.wrong('ISBN', 'This ISBN has a digit wrong.'); return; }
    const c: Csl = { ...was, type, title: v('title'), author: v('author') === lines(was.author) ? was.author : typed(unlinked(v('author'))) };
    // The month stays while the year does.
    if (year !== String(yearOf(was) ?? '')) { if (year) c.issued = { 'date-parts': [[Number(year)]] }; else delete c.issued; }
    for (const k of ['container-title', 'page', 'publisher', 'publisher-place', 'edition', 'URL'] as const) if (v(k) !== String(was[k] ?? '')) c[k] = v(k) || undefined;
    for (const k of ['volume', 'issue'] as const) if (v(k) !== String(was[k] ?? '')) c[k] = short(v(k));
    if (isbn !== (was.ISBN ?? '')) c.ISBN = isbn13(isbn) ?? undefined;
    if (v('DOI') !== (was.DOI ?? '')) c.DOI = v('DOI').replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '') || undefined;
    this.busy = true;
    try { await this.save(c); this.close(); } catch (e) { this.why.setText(`It could not be saved: ${(e as Error).message}`); } finally { this.busy = false; }
  }
}
