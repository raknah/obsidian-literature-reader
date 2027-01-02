/** What you do with a comment and its page number, in any note: copy it into another note, and see or put in the passage it is about. */
import { getLinkpath, Notice, SuggestModal, type App, type MarkdownView, type TFile } from 'obsidian';
import { bodyOf, type Found } from '../core/pdf-callout.ts';
import { chapterAround } from '../core/pdf-chapters.ts';
import { ruleOf } from '../core/pdf-colors.ts';
import { samePlace, type PdfLink } from '../core/pdf-link.ts';
import { above, plainEnd, refAt, refsIn, relink, take, type Ref } from '../core/pdf-move.ts';
import { fit, rankNames, type Name } from '../core/pdf-names.ts';
import { insertAt } from '../core/pdf-place.ts';
import { DEFAULT_KINDS, fileName } from '../core/note-make.ts';
import type { Chapters } from './chapters.ts';
import { quoteInto } from './foot.ts';
import { namesOf, type Maker } from './make.ts';
import type { Marks } from './marks.ts';
import type { Pairs } from './pair.ts';
import type { Settings } from './settings.ts';
import type { NoteWriter } from './write.ts';

export interface CommentHost {
  prefs(): Settings; pairs: Pairs; marks: Marks; writer: NoteWriter; maker: Maker;
  literature(note: TFile): TFile | null;
  chapters: Pick<Chapters, 'chapterOf'>;
  /** A concept note, and its place in the index of its literature note; `chapter` null: found by the page. */
  noted(own: TFile, pdf: TFile | null, title: string, chapter: string | null, page: number): Promise<{ note: TFile; made: boolean }>;
}
/** A passage in the note that keeps it. */
interface Kept { pdf: TFile; found: Found; note: TFile }
/** A note there is, or the name of one to be made. */
type Choice = { note: TFile; text: string; small?: string } | { make: string };

const MOST = 30;
class Chooser extends SuggestModal<Choice> {
  private all: { f: TFile; n: Name }[] | null = null;
  private o: { but: TFile; first: Set<TFile>; there(name: string): boolean; chosen(c: Choice): void };
  constructor(app: App, o: Chooser['o']) {
    super(app); this.o = o;
    this.setPlaceholder('A note, or the title of a new concept note');
    this.setInstructions([{ command: '↑↓', purpose: 'to choose' }, { command: '↵', purpose: 'to copy the comments there' }, { command: 'esc', purpose: 'to leave' }]);
  }
  getSuggestions(query: string): Choice[] {
    const all = this.all ??= this.app.vault.getMarkdownFiles().filter((f) => f !== this.o.but).map((f) => ({ f, n: { ...namesOf(this.app, f), first: this.o.first.has(f) } })), q = query.trim();
    const row = ({ f, n }: { f: TFile; n: Name }): Choice => { const by = n.also.filter((a) => q && fit(a, q) < fit(n.name, q))[0] ?? f.parent?.path; return { note: f, text: n.name, ...(by && by !== '/' ? { small: by } : {}) }; };
    // With nothing typed: the notes this one leads to, the last changed first.
    if (!q) return all.filter((x) => x.n.first).sort((a, b) => (b.f.stat?.mtime ?? 0) - (a.f.stat?.mtime ?? 0)).slice(0, MOST).map(row);
    return [...rankNames(all.map((x) => x.n), q).slice(0, MOST).map((i) => row(all[i])), ...(this.o.there(q) ? [] : [{ make: q }])];
  }
  renderSuggestion(c: Choice, el: HTMLElement): void {
    el.addClass('pdfr-to-note');
    el.createSpan({ text: 'make' in c ? `New concept note: ${c.make}` : c.text });
    if (!('make' in c) && c.small) el.createEl('small', { text: c.small });
  }
  onChooseSuggestion(c: Choice): void { this.o.chosen(c); }
}

export class Comments {
  private app: App;
  private host: CommentHost;
  constructor(app: App, host: CommentHost) { this.app = app; this.host = host; }

  /** The marked comments, or the paragraph at your cursor, to a note you choose. They stay where they are too. Null: there is nothing to copy. */
  copy(v: MarkdownView): Chooser | null {
    const note = v.file!, ed = v.editor, text = ed.getValue(), got = take(text, ed.posToOffset(ed.getCursor('from')), ed.posToOffset(ed.getCursor('to')));
    if (!got) { new Notice('Mark the comments to copy, or put the cursor in one.'); return null; }
    const first = new Set(Object.keys(this.app.metadataCache.resolvedLinks[note.path] ?? {}).map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => f?.extension === 'md' && !this.host.pairs.pdfOf(f)));
    const w = new Chooser(this.app, { but: note, first, there: (name) => !!(this.host.maker.exists(name) ?? this.host.maker.exists(fileName(name, 'hyphens'))), chosen: (c) => void this.into(c, note, text, got).catch((e) => { console.error('Literature Reader', e); new Notice(`The comments could not be copied: ${(e as Error).message}`, 10000); }) });
    w.open();
    return w;
  }
  private async into(c: Choice, from: TFile, was: string, got: { from: number; text: string }): Promise<void> {
    let to: TFile, isNew = false;
    if ('make' in c) {
      const ref = refsIn(got.text)[0], pdf = ref ? this.host.pairs.target(ref.link.path, from.path) : null, own = this.host.literature(from) ?? (pdf && this.host.pairs.noteOf(pdf));
      const kind = [...this.host.maker.kinds(), ...DEFAULT_KINDS].find((k) => k.id === 'concept')!, chapter = !own ? null : own === from ? chapterAround(was, got.from) : (await this.host.chapters.chapterOf(from, own))?.c;
      const m = own ? await this.host.noted(own, pdf ?? this.host.pairs.pdfOf(own), c.make, chapter?.name ?? null, ref?.link.page ?? 0) : await this.host.maker.make(kind, c.make, null);
      to = m.note; isNew = m.made;
    } else to = c.note;
    const cache = this.app.metadataCache, text = relink(got.text, (path) => { const f = cache.getFirstLinkpathDest(getLinkpath(path), from.path); return f ? cache.fileToLinktext(f, to.path, true) : path; });
    await this.host.writer.insert(to, (t) => insertAt(t, null, text).change);
    const called = 'make' in c ? c.make : c.text, n = new Notice(isNew ? `The new note ${called} begins with your comments. Click to open it.` : `Your comments are at the end of ${called}. Click to open it.`, 8000) as Notice & { messageEl?: HTMLElement };
    n.messageEl?.addEventListener('click', () => void this.app.workspace.getLeaf('tab').openFile(to));
  }

  /** The highlight a page number leads to; null if there is none, only a place in the PDF. */
  async passage(link: PdfLink, from: TFile): Promise<Kept | null> {
    const pdf = this.host.pairs.target(link.path, from.path);
    const hit = pdf && (await this.host.marks.found(pdf, this.host.pairs.noteOf(pdf))).find((m) => m.found.links.some((l) => samePlace(l, link)));
    return hit ? { pdf, ...hit } : null;
  }
  /** The change that puts the passage above the comment at `at`; null if it stands there. */
  private quoting(note: TFile, { pdf, found }: Kept, link: PdfLink, at: number): (t: string) => ReturnType<typeof above> {
    const { from: _from, to: _to, quoted: _quoted, ...c } = found, body = plainEnd(c.body ?? ''), text = this.host.writer.callout(note, pdf, { ...c, body, ...bodyOf(body) });
    return (t) => { const r = refsIn(t).filter((x) => samePlace(x.link, link)).sort((a, b) => Math.abs(a.from - at) - Math.abs(b.from - at))[0]; return r ? above(t, r.from, text, link) : null; };
  }
  async canQuote(note: TFile, k: Kept, link: PdfLink, at: number): Promise<boolean> { return !!this.quoting(note, k, link, at)(await this.host.writer.text(note)); }
  quote(note: TFile, k: Kept, link: PdfLink, at: number): Promise<boolean> { return this.host.writer.insert(note, this.quoting(note, k, link, at)); }

  /** The page number at the cursor of an open note. */
  at(v: MarkdownView): Ref | null { return refAt(v.editor.getValue(), v.editor.posToOffset(v.editor.getCursor())); }
  /** The same by a command. */
  async quoteHere(v: MarkdownView): Promise<void> {
    const note = v.file!, r = this.at(v);
    try {
      const k = r && await this.passage(r.link, note);
      if (!r) new Notice('There is no page number in this comment.');
      else if (!k) new Notice(`There is no highlight at ${r.label}, only a link to the page.`);
      else if (!await this.quote(note, k, r.link, r.from)) new Notice('The highlight stands above this comment already.');
    } catch (e) { console.error('Literature Reader', e); new Notice(`The highlight could not be put in: ${(e as Error).message}`, 10000); }
  }

  /** The passage as it is shown beside the pointer. */
  draw(el: HTMLElement, { found, note }: Kept): void {
    const row = el.createDiv({ cls: 'pdfr-passage' });
    row.style.borderColor = ruleOf(this.host.prefs().colors, found);
    row.createSpan({ cls: 'pdfr-where', text: found.label.replace(/^p /, '') });
    quoteInto(this.app, row.createDiv({ cls: 'pdfr-side' }).createDiv({ cls: 'pdfr-quote' }), found, note);
  }
}
