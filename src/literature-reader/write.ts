/** Every change to a note goes through here: one after the other, into the open editor if there is one. */
import type { App, Editor, MarkdownView, TFile } from 'obsidian';
import { again, findCallouts, writeCallout, type Capture, type Change, type Found, type IsPdf } from '../core/pdf-callout.ts';
import { insertAt, insertIn } from '../core/pdf-place.ts';
import { formatReference, type PdfLink } from '../core/pdf-link.ts';
import { paragraph } from '../core/pdf-words.ts';
import { isBlank, linesOf, propertiesEnd } from '../core/pdf-lines.ts';
import { addComment, chapterFor, chapters, foldsAfter, headLine, storeAt, type Folds, type Place } from '../core/pdf-store.ts';

/** Where a callout went: `view` is the open note, if it is one you can type in. */
export interface Written { found: Found; view: MarkdownView | null; /** The callout as it stands there. */ text: string }

/** A note after a change, and where the change began; `view` as in `Written`. */
export interface Put { after: string; from: number; view: MarkdownView | null }

/** The parts of Obsidian that remember which headings are closed. They are not documented: without them nothing is folded. */
interface FoldMode { getFoldInfo?(): Folds | null; applyFoldInfo?(f: Folds): void }
type Folding = MarkdownView & { currentMode?: FoldMode; onMarkdownFold?(): void };
interface FoldManager { load(f: TFile): Folds | null; save(f: TFile, i: Folds): void }

export class NoteWriter {
  private app: App;
  private queues = new Map<TFile, Promise<unknown>>();
  /** Open notes you have put the cursor in yourself, and which note it was. */
  private placed = new WeakMap<object, TFile>();

  /** When you were last in an open note, as a count. */
  private last = new WeakMap<object, number>();
  private count = 0;

  /** What came in below a paragraph you are typing in: the next goes below it. */
  private below = new WeakMap<object, Set<string>>();

  constructor(app: App) { this.app = app; }

  /** Every click and key in the window passes here: Obsidian putting the cursor somewhere is not you doing it. */
  touched(e: Event): void {
    const el = e.target as HTMLElement | null, at = el ? this.views().find((x) => x.contentEl.contains(el)) : undefined;
    if (at) this.was(at);
    if (!el?.closest?.('.cm-content')) return;
    if (e.type === 'keydown') {
      const k = e as KeyboardEvent, only = ['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'Escape'].includes(k.key);
      if (only || ((k.metaKey || k.ctrlKey) && !k.key.startsWith('Arrow') && k.key !== 'v')) return;
    }
    if (at?.file) this.placed.set(at, at.file);
  }
  /** You are in this tab now. */
  was(view: object | undefined): void { if (view) this.last.set(view, ++this.count); }
  /**
   * The note your words go into: the one that stands beside the PDF on its side for notes; of several there the one you were in
   * last. If only the literature note stands there, that is meant: null. With nothing there, any other you see, the last first.
   */
  writing(literature: TFile | null, pdf?: { el: HTMLElement; side: 'left' | 'right' }): TFile | null {
    const main = this.app.workspace.rootSplit, side = (v: MarkdownView): number => Number(v.leaf.getRoot() !== main), at = (v: MarkdownView): number => this.last.get(v) ?? 0;
    // The note of a word is its card: a paragraph there would be read as its meaning.
    const word = (v: MarkdownView): boolean => this.app.metadataCache.getFileCache(v.file!)?.frontmatter?.cards === 'vocab';
    const p = pdf?.el.getBoundingClientRect(), next = (v: MarkdownView): boolean => {
      const n = v.containerEl.getBoundingClientRect();
      return !!p?.width && !!n.width && v.containerEl.ownerDocument === pdf!.el.ownerDocument && (pdf!.side === 'right' ? n.left >= p.right - 4 : n.right <= p.left + 4);
    };
    // A note in the sidebar is there whatever you read.
    const seen = this.views().filter((v) => v.containerEl.isShown() && !word(v)), beside = seen.filter((v) => !side(v) && next(v));
    return (beside.length ? beside : seen).filter((v) => v.file !== literature).sort((a, b) => at(b) - at(a) || side(a) - side(b))[0]?.file ?? null;
  }

  private views(): MarkdownView[] { return this.app.workspace.getLeavesOfType('markdown').map((l) => l.view as MarkdownView).filter((v) => v.editor && v.file); }
  /** The open note; one you see before one behind another tab, one you can type in before one you read. */
  view(note: TFile): MarkdownView | null {
    const worth = (v: MarkdownView): number => (v.containerEl.isShown() ? 2 : 0) + (v.getMode() === 'source' ? 1 : 0);
    return this.views().filter((v) => v.file === note).sort((a, b) => worth(b) - worth(a))[0] ?? null;
  }
  /** As it is now, saved or not. In reading view the editor behind it is not kept up to date. */
  text(note: TFile): Promise<string> { const v = this.view(note); return v?.getMode() === 'source' ? Promise.resolve(v.editor.getValue()) : this.app.vault.cachedRead(note); }
  /** Whether a link in this note leads to this PDF: Obsidian says so. */
  leads(note: TFile, pdf: TFile): IsPdf { return (link) => this.app.metadataCache.getFirstLinkpathDest(link, note.path) === pdf; }

  private queue<T>(note: TFile, run: () => Promise<T>): Promise<T> {
    const p = (this.queues.get(note) ?? Promise.resolve()).then(run, run);
    this.queues.set(note, p.catch(() => {}));
    return p;
  }

  /** The callout as it will stand in this note. */
  callout(note: TFile, pdf: TFile, c: Capture): string {
    const path = this.app.metadataCache.fileToLinktext(pdf, note.path);
    return writeCallout({ ...c, links: c.links.map((l) => ({ ...l, path })) });
  }

  /** The passage as a link in a sentence of this note; without a note, as it would stand anywhere. */
  reference(note: TFile | null, pdf: TFile, link: PdfLink, label: string): string { return formatReference({ ...link, path: this.app.metadataCache.fileToLinktext(pdf, note?.path ?? '') }, label); }
  /** Your words, ending in the reference to the passage. */
  said(note: TFile, pdf: TFile, link: PdfLink, label: string, words: string): string { return paragraph(words, this.reference(note, pdf, link, label)); }
  /** The callout and, if you wrote something, your words below it. */
  both(note: TFile, pdf: TFile, c: Capture, words = ''): string { return [this.callout(note, pdf, c), ...(words.trim() ? [this.said(note, pdf, c.links[0], c.label, words)] : [])].join('\n\n'); }

  /** Under # Highlights, wherever you are in the note. Throws, and writes nothing, if the callout could not be read there afterwards. */
  store(note: TFile, pdf: TFile, c: Capture): Promise<Written> {
    return this.queue(note, async () => {
      const isPdf = this.leads(note, pdf), text = this.callout(note, pdf, c), { after, from, view } = await this.section(note, (t) => storeAt(t, isPdf, text, c.links[0]), (t, at) => void written(t, isPdf, text, at, null));
      return written(after, isPdf, text, from, view);
    });
  }
  /** One change that may lie in the closed section: it stays closed, and covers what was added. */
  private async section(note: TFile, put: (t: string) => ReturnType<typeof storeAt>, check: Check = () => {}): Promise<Put> {
    const v = this.view(note);
    if (v?.getMode() === 'source') {
      const before = v.editor.getValue(), was = quietly(() => (v as Folding).currentMode?.getFoldInfo?.()), r = put(before);
      check(changed(before, [r.change]), r.change.from);
      apply(v.editor, [r.change]);
      const after = v.editor.getValue(), folds = foldsAfter(was, before, after, r);
      // The editor moves folds along by itself, but what is added at the end of a closed section would stand below it.
      if (folds?.folds.some((f) => f.from === headLine(after))) this.fold(v, folds);
      return { after, from: r.change.from, view: v };
    }
    await v?.save();
    let from = 0;
    const after = await this.closed(note, (t) => { const r = put(t); from = r.change.from; check(changed(t, [r.change]), from); return r; });
    return { after, from, view: null };
  }
  /** Every change of a note that is not open to type in goes through here. Obsidian forgets the folds of a note whose number of lines has changed, so they move along. */
  private async closed(note: TFile, make: (t: string) => { change: Change | Change[]; made?: boolean }): Promise<string> {
    let before = '', made = false, all: Change[] = [];
    const after = await this.app.vault.process(note, (t) => { const r = make(t); before = t; made = !!r.made; all = [r.change].flat(); return changed(t, all); });
    quietly(() => {
      const m = (this.app as unknown as { foldManager?: FoldManager }).foldManager;
      let folds = m && all.length ? m.load(note) : null, t = before;
      // From the last to the first: the places of the others stay right.
      for (const change of [...all].sort((a, b) => b.from - a.from)) { const now = changed(t, [change]); folds = foldsAfter(folds, t, now, { change, made }); t = now; }
      if (folds) m?.save(note, folds);
    });
    return after;
  }
  private fold(v: MarkdownView, folds: Folds): void { quietly(() => { (v as Folding).currentMode?.applyFoldInfo?.(folds); (v as Folding).onMarkdownFold?.(); }); }
  /** Whether a place in an open note is hidden in a closed section. */
  hidden(v: MarkdownView, at: number): boolean { return this.over(v, at).length > 0; }
  /** The closed sections over a place. The properties are none. */
  private over(v: MarkdownView, at: number): Folds['folds'] {
    const line = v.editor.offsetToPos(at).line;
    return quietly(() => (v as Folding).currentMode?.getFoldInfo?.())?.folds.filter((f) => f.from > 0 && f.from < line && line <= f.to) ?? [];
  }
  /** Opens what hides a place you asked to see. */
  unfold(v: MarkdownView, at: number): void {
    const over = this.over(v, at), now = over.length ? quietly(() => (v as Folding).currentMode?.getFoldInfo?.()) : null;
    if (now) this.fold(v, { ...now, folds: now.folds.filter((f) => !over.some((o) => o.from === f.from && o.to === f.to)) });
  }

  /** At your cursor, or at the end of your text; your words below it, in one step. Throws, and writes nothing, if the callout could not be read there afterwards. */
  add(note: TFile, pdf: TFile, c: Capture, words = ''): Promise<Written & Put> {
    return this.queue(note, async () => {
      const isPdf = this.leads(note, pdf), text = this.both(note, pdf, c, words), { after, from, view } = await this.atCursor(note, text, (t, at) => void written(t, isPdf, text, at, null));
      return { ...written(after, isPdf, text, from, view), after, from };
    });
  }
  /** A paragraph of yours, at your cursor or at the end of your text. Throws if it is not in the note afterwards. */
  words(note: TFile, text: string): Promise<Put> {
    return this.queue(note, async () => {
      const put = await this.atCursor(note, text);
      if (!has(put.after, text)) throw new Error('not written');
      return put;
    });
  }
  /** A paragraph of yours in the index, wherever your cursor is. `made`: the chapter that was not there before. */
  comment(note: TFile, pdf: TFile, place: Place, text: string): Promise<Put & { made?: string }> {
    return this.queue(note, async () => {
      let made: string | undefined;
      const put = await this.section(note, (t) => { const change = addComment(t, chapterFor(t, this.leads(note, pdf), place), place.later, text), had = chapters(t); made = chapters(changed(t, [change])).find((c) => !had.includes(c)); return { change, made: false }; }, (t) => { if (!has(t, text)) throw new Error('not written'); });
      return { ...put, ...(made ? { made } : {}) };
    });
  }
  private async atCursor(note: TFile, text: string, check: Check = () => {}): Promise<Put> {
    const v = this.view(note);
    if (v?.getMode() === 'source') {
      const ed = v.editor, t = ed.getValue(), typing = ed.hasFocus(), mine = (typing && this.below.get(v)) || new Set<string>();
      let r = insertAt(t, this.placed.get(v) === note ? ed.posToOffset(ed.getCursor()) : null, text);
      if (mine.size) for (let at = r.change.from; ;) {
        at += /^\s*/.exec(t.slice(at))![0].length;
        const one = [...mine].find((x) => t.startsWith(x, at));
        if (!one) break;
        at += one.length; r = insertAt(t, at, text);
      }
      check(changed(t, [r.change]), r.change.from);
      this.below.set(v, mine.add(text));
      apply(ed, [r.change]);
      const after = ed.getValue();
      if (after.includes(text) && !typing) ed.setCursor(ed.offsetToPos(r.cursor));
      return { after, from: r.change.from, view: v };
    }
    await v?.save();
    let from = 0;
    const after = await this.closed(note, (t) => { const r = insertAt(t, null, text); from = r.change.from; check(changed(t, [r.change]), from); return { change: r.change }; });
    return { after, from, view: null };
  }
  /** A reference in the middle of what you write, and the keyboard goes there. False: the note is not open to type in. */
  refer(note: TFile, text: string): Promise<boolean> {
    return this.queue(note, async () => {
      const v = this.view(note);
      if (v?.getMode() !== 'source') return false;
      const ed = v.editor, t = ed.getValue(), r = insertIn(t, this.placed.get(v) === note ? ed.posToOffset(ed.getCursor('to')) : null, text) ?? insertAt(t, null, text);
      apply(ed, [r.change]);
      ed.setCursor(ed.offsetToPos(r.cursor));
      this.placed.set(v, note);
      this.enter(v);
      return true;
    });
  }
  /** The keyboard goes into an open note. */
  enter(v: MarkdownView): void { this.was(v); this.app.workspace.setActiveLeaf(v.leaf, { focus: true }); v.editor.focus(); }

  /** One change in your text that may add lines; a closed # Highlights stays closed. False if there is nothing to change. */
  insert(note: TFile, make: (text: string) => Change | null): Promise<boolean> {
    return this.queue(note, async () => {
      if (!make(await this.text(note))) return false;
      await this.section(note, (t) => ({ change: make(t) ?? { from: 0, to: 0, insert: '' }, made: false }));
      return true;
    });
  }
  /** A note made just now: your cursor stands on the first free line under the properties, if there is one, and your next words go there. */
  begin(note: TFile): void {
    const v = this.view(note);
    if (!v) return;
    this.was(v);
    if (v.getMode() !== 'source') return;
    const lines = linesOf(v.editor.getValue()), top = propertiesEnd(lines) + 1, line = isBlank(lines[top]) && isBlank(lines[top + 1]) ? top + 1 : top;
    if (!isBlank(lines[line])) return;
    v.editor.setCursor({ line, ch: 0 });
    this.placed.set(v, note);
  }

  /** One change or several; false if `make` has nothing to change. */
  edit(note: TFile, make: (text: string) => Change | Change[] | null): Promise<boolean> {
    return this.queue(note, async () => {
      const v = this.view(note);
      if (v?.getMode() === 'source') { const c = [make(v.editor.getValue()) ?? []].flat(); apply(v.editor, c); return !!c.length; }
      await v?.save();
      let done = false;
      await this.closed(note, (t) => { const change = [make(t) ?? []].flat(); done = !!change.length; return { change }; });
      return done;
    });
  }

  /** Takes back one change of a callout: exactly, if the note is as that left it; else as well as it can be done. False: you have changed the callout since. */
  putBack(note: TFile, pdf: TFile, s: Step): Promise<boolean> {
    const isPdf = this.leads(note, pdf);
    return this.insert(note, (t) => {
      if (t === s.after) return between(t, s.before);
      if (s.now) { const f = findCallouts(t, isPdf).find((x) => t.slice(x.from, x.to) === s.now); return f ? { from: f.from, to: f.to, insert: s.was } : null; }
      const r = storeAt(t, isPdf, s.was, s.link);
      return r.made ? insertAt(t, null, s.was).change : r.change;
    });
  }

  /** Changes one callout; false if it is no longer there. */
  change(note: TFile, pdf: TFile, f: Found, edit: (text: string, f: Found) => Change[]): Promise<boolean> {
    return this.queue(note, async () => {
      const isPdf = this.leads(note, pdf), v = this.view(note);
      if (v?.getMode() === 'source') {
        const t = v.editor.getValue(), now = again(t, isPdf, f);
        if (now) apply(v.editor, edit(t, now));
        return !!now;
      }
      await v?.save();
      let there = false;
      await this.closed(note, (t) => { const now = again(t, isPdf, f); there = !!now; return { change: now ? edit(t, now) : [] }; });
      return there;
    });
  }
}

const has = (note: string, text: string): boolean => note.replace(/\r\n/g, '\n').includes(text);

/** Looks at a note as it would be, before it is written: throws if it must not be. */
type Check = (text: string, from: number) => void;
/** One change of a callout, for taking it back: the whole note and the callout, before and after. `now` is '' if it was removed. */
export interface Step { before: string; after: string; was: string; now: string; link: PdfLink }
/** `edit` changes the callout, or takes it out: `gone`. */
export function stepOf(t: string, f: Found, edit: Change[], gone: boolean): Step {
  const after = changed(t, edit);
  return { before: t, after, was: t.slice(f.from, f.to), now: gone ? '' : after.slice(f.from, f.to + after.length - t.length), link: f.links[0] };
}
/** The one change that makes `b` of `a`. */
function between(a: string, b: string): Change {
  const most = Math.min(a.length, b.length);
  let from = 0, end = 0;
  while (from < most && a[from] === b[from]) from++;
  while (end < most - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return { from, to: a.length - end, insert: b.slice(from, b.length - end) };
}

/** One step for undo, and one of its own: with a name, the editor does not join it to what you typed just before. */
function apply(ed: Editor, c: Change[]): void {
  if (!c.length) return;
  ed.transaction({ changes: c.map((x) => ({ from: ed.offsetToPos(x.from), to: ed.offsetToPos(x.to), text: x.insert })) }, 'literature-reader');
}
function changed(t: string, c: Change[]): string {
  return [...c].sort((a, b) => b.from - a.from).reduce((s, x) => s.slice(0, x.from) + x.insert + s.slice(x.to), t);
}
function written(after: string, isPdf: IsPdf, text: string, from: number, view: MarkdownView | null): Written {
  const found = findCallouts(after, isPdf).find((f) => f.from >= from);
  if (!found || !has(after, text)) throw new Error('not written');
  return { found, view, text: after.slice(found.from, found.to) };
}
/** For what Obsidian does not promise: if it fails, the heading stays as it is. */
function quietly<T>(run: () => T): NonNullable<T> | null { try { return run() ?? null; } catch (e) { console.error('Literature Reader', e); return null; } }
