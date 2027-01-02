/**
 * Literature Reader: a PDF beside its note; a marked passage becomes a callout in the same colour. This plugin never writes into a PDF. It keeps the place you stopped at, corrected
 * page numbers, and marks that are not in a note yet; the highlights are read from your notes.
 */
import type { Extension } from '@codemirror/state';
import { debounce, getLinkpath, normalizePath, Notice, Platform, Plugin, type Command, type MarkdownView, type TAbstractFile, type TFile, type WorkspaceLeaf } from 'obsidian';
import { addConcept, paragraphs, recolour, removeCallout, removeConcept, requote, type Capture, type Found } from '../core/pdf-callout.ts';
import { colourCss, colourOf, inUse, keptCss } from '../core/pdf-colors.ts';
import { SharedFile } from '../core/settings-merge.ts';
import { isEpub, isTape, samePlace, SOURCE, type PdfLink } from '../core/pdf-link.ts';
import { fit, rankNames, type Name } from '../core/pdf-names.ts';
import { sentence } from '../core/pdf-select.ts';
import { wordsOf, type Words } from '../core/words.ts';
import { askable, cutOff, removeWords } from '../core/pdf-words.ts';
import { addToIndex, chapterAt, chapterFor, chapterHead, chapterLinked, chapters, emptyChapter, laterThan, linkChapter, listed, numberedAs, type Place } from '../core/pdf-store.ts';
import { ConceptWindow } from './concept.ts';
import { kindOf } from '../core/note-complete.ts';
import { DEFAULT_KINDS, fileName, MOST_KINDS, sameName, type Kind } from '../core/note-make.ts';
import { chapterAround } from '../core/pdf-chapters.ts';
import { chapterOver } from '../core/pdf-move.ts';
import { asksFor, leadsTo, linkAt, pointTo } from '../core/note-link.ts';
import { openRow } from './row.ts';
import type { Span, Spot } from '../core/pdf-text.ts';
import { locator, printed, type Printed } from '../core/pdf-pages.ts';
import { Adding, Unanswered, WHICH, WhichView } from './add.ts';
import { Bibliography } from './bibliography.ts';
import { CiteSuggest } from './cite.ts';
import { fingerprint, missing, type Doc, type Source as Opened } from './engine.ts';
import { Exporting, type Exported } from './export.ts';
import { show } from './fly.ts';
import { Chapters } from './chapters.ts';
import { Comments } from './comments.ts';
import { Foot } from './foot.ts';
import { keptLook, keptRendered } from './kept.ts';
import { Peek } from './peek.ts';
import { Heads, quietHeading, quietRendered } from './heads.ts';
import { quietLinks, quietRefs } from './refs.ts';
import { join, Library, today } from './library.ts';
import { Marks } from './marks.ts';
import { Pairs } from './pair.ts';
import type { PanelState } from './panel.ts';
import { aliasesOf, Maker, templateOf } from './make.ts';
import { MOD } from '../shared/device.ts';
import { onThis, howToGet } from '../shared/programs.ts';
import { ALL, name, type Marking, type Named, type PenOptions, type Picked, type Quoting, type Tag } from './pen.ts';
import { DEFAULTS, ReaderSettings, type Settings } from './settings.ts';
import { openSource } from './epub-engine.ts';
import { EpubView } from './epub-view.ts';
import { Tapes } from './tapes.ts';
import { tapeOf } from './corrections.ts';
import { Tongues } from './tongues.ts';
import { TapeView } from './tape-view.ts';
import { SOUND } from '../core/tape.ts';
import type { Sound } from '../core/tape-sound.ts';
import { sheetIn } from './sheet.ts';
import { BOOK, ReaderView, TAPE, VIEW, VIEWS, type OnWay } from './view.ts';
import { around, isScan, scanWords } from '../core/pdf-scan.ts';
import { rows } from '../core/pdf-shape.ts';
import { chapterOf, placeOf as whereIn, sourceNote, spellOut, type Reference } from '../core/pdf-source.ts';
import { Scans } from './scans.ts';
import type { BookLook, Fit, Paper } from '../core/reading-look.ts';
import { Sitting } from './sitting.ts';
import { SourceWindow } from './source.ts';
import { NoteWriter, stepOf, type Put, type Step, type Written } from './write.ts';

const glowCss = (n: number): string => (n > 0 ? `\n:is(.theme-dark .pdfr:not(.pdfr-light, .pdfr-original), .pdfr-night:not(.pdfr-original)) .pdfr-glow { display: block; opacity: ${Math.min(n, 100) / 100}; }` : '');
/** For a day it was a switch. */
const SWITCHED = 40;

/** What is kept for one PDF: where you stopped, how you look at it, page numbers you corrected; `asked`: you closed the question which work it is.
    `file`, `pages` and `label` are for its note: which PDF this is, how long, and the number on the page you are on. */
export interface Reading { page: number; y: number; file?: string; pages?: number; label?: string; original?: boolean; /** How large this one stands, if not as all. */ fit?: Fit; asked?: boolean; /** You do not want its pages read. */ unread?: boolean; /** The chapter your last concept note went under. */ chapter?: string; set?: { page: number; value: number }[]; /** Of a recording: the second you stopped at, and how you set its sound. */ at?: number; sound?: Partial<Sound>; /** Corrections that have no sure place in its transcript, and that you have seen. */ loose?: string[]; /** So many that belong to another recording; you were told. */ others?: number; /** Lines of your corrections that cannot be read; you were told. */ broken?: number }
/** A mark that is not in the note yet; `pdf` is a path, `quote` the words as read when you marked them. */
export interface Waiting { pdf: string; picked: Picked; color: string; concepts?: string[]; quote: string; /** Its paragraphs that the author quotes. */ quoted?: number[]; /** Of a recording: its places as a link counts them, in the letters that were heard. */ heard?: { page: number; range?: Span }[]; /** Tags without a note yet, by their link. */ fresh?: Record<string, { kind: string; title: string }>; /** What you wrote about it. */ words?: string; /** The note your words are for, a path; none: the index of the literature note, at this chapter. */ into?: string; index?: Place; /** A copy of the passage goes there too, above them. */ above?: boolean;
    /** The highlight is in its note already; missing are your words, or the copy: what they need for their reference. */ written?: { note: string; link: PdfLink; label: string };
    /** The copy of the passage for the other note: as it stands in the first, with its tags. */ copy?: Pick<Capture, 'label' | 'links' | 'quote' | 'quoted' | 'picture'> & { concepts?: string[] };
    /** What is on the disk from before 2026-12-26 had one tag. */ concept?: string }
/** What a mark needs from its PDF. */
type Rect = [number, number, number, number];
interface Source { label(page: number, at?: Spot): Printed; quote: string; quoted?: number[]; /** For each part of a passage on a scan: the box around it. */ rects?: (Rect | undefined)[]; rect?: Rect; picture?: Promise<ArrayBuffer>; /** The places its label counts from, if not those you picked. */ parts?: { page: number; range?: Span }[] }
/** `panel`: the contents and pictures beside the page, the same for all PDFs. `notes`: the note you chose for a PDF that several name. `size` is the reading size for all PDFs, 1 = like the note's text; `files` goes by fingerprint; `folded`: notes whose properties were folded once; `color`: the type you used last. */
export interface Saved { settings?: Partial<Settings>; /** Installed when books were already named by their title. */ titled?: boolean; size?: number; /** The paper of PDFs, and how EPUBs are set; both the same for all. */ paper?: Paper; book?: Partial<BookLook>; /** How the last recording was set, and the names and terms you gave for it: a new one begins with them. */ sound?: Partial<Sound>; /** False: you have hidden the curve under the slider of the noise. */ curve?: boolean; terms?: string; speaker?: string; files?: Record<string, Reading>; waiting?: Waiting[]; notes?: Record<string, string>; folded?: string[]; color?: string; panel?: PanelState; /** The style, the file and the folder of your last export. */ export?: Exported; /** Properties you left empty, by the path of their note: they are not asked for again. */ left?: Record<string, string[]>; /** What an abbreviation stands for, by the fingerprint of the PDF that has it. */ short?: Record<string, Record<string, string>> }

/** The kind of tab this was until 2026-12-25; one may still be open under that name. */
const OLD = 'pdf-reader';

/** A new mark, or anything else you did on the page, which tells you itself what it takes back or why it does not. */
/** What followed a highlight: your words, or a copy with them, and the note they are in. `made`: the chapter that was made for them. */
interface Said { at: TFile; text: string; made?: string }
type Done = { note: TFile; found: Found; text: string; said?: Said } | { undo(): Promise<void> };

/** Icons of the commands: without one a phone draws a question mark in its bars. */
const ICONS: Readonly<Record<string, string>> = {
  'add-pdf': 'file-plus', 'add-pdf-here': 'file-plus', search: 'search', back: 'undo-2', contents: 'list-tree', recognise: 'scan-text', panel: 'highlighter', larger: 'zoom-in', smaller: 'zoom-out',
  options: 'settings-2', 'find-reference': 'text-search', add: 'book-plus', 'edit-reference': 'pencil', 'new-concept-note': 'file-plus-2', 'chapter-note': 'file-text', 'new-idea-note': 'lightbulb',
  'copy-comments': 'copy', 'tape-play': 'play', 'tape-back': 'rewind', 'tape-mark': 'highlighter', 'tape-correct': 'pencil', 'insert-highlight': 'quote', 'make-this-note': 'file-plus-2', 'complete-notes': 'list-checks', 'link-chapters': 'link', bibliography: 'library', 'export-article': 'share',
};

export default class LiteratureReaderPlugin extends Plugin {
  addCommand(c: Command): Command { return super.addCommand({ icon: ICONS[c.id] ?? 'book-open', ...c }); }

  data: Saved = {};
  writer!: NoteWriter;
  marks!: Marks;
  pairs!: Pairs;
  library!: Library;
  bibliography!: Bibliography;
  adding!: Adding;
  heads!: Heads;
  foot!: Foot;
  comments!: Comments;
  chapters!: Chapters;
  peek!: Peek;
  scans!: Scans;
  tapes!: Tapes;
  /** Not on a phone. */
  exporting: Exporting | null = null;
  maker!: Maker;
  sitting!: Sitting;
  private taken = false;
  /** Tabs are changing over by themselves; no note opens beside them. */
  private quiet = false;
  /** What you marked in each PDF, one after the other. */
  private jobs = new Map<TFile, Promise<void>>();
  private refreshing = new Set<Promise<void>>();
  /** Waiting marks that are being written now. */
  private going = new Set<Waiting>();
  /** What you did in each PDF since it was opened, for Cmd+Z on the page. */
  private made = new Map<TFile, Done[]>();
  /** What went to the clipboard last: one more goes below it, not over it. */
  private copied: { at: number; all: string[] } = { at: 0, all: [] };

  prefs(): Settings {
    const p = { ...DEFAULTS, ...this.data.settings }, glow = p.glow as unknown;
    // Up to 0.4.1 an empty field was the default: whoever has it keeps your books where they are.
    if (!this.data.titled && this.data.settings?.books === undefined) p.books = '';
    return typeof glow === 'number' ? p : { ...p, glow: glow === true ? SWITCHED : 0 };
  }
  /** One or more settings, in force at once. */
  async set(change: Partial<Settings>): Promise<void> {
    this.data.settings = { ...this.data.settings, ...change };
    await this.file.save(this.data);
    if (change.glow !== undefined) this.paint();
    if (change.bottom !== undefined) this.bottom();
    if (change.pageOnTop !== undefined) this.above();
    if (change.colors) { this.paint(); for (const v of this.readers()) v.marked = this.refresh(v); }
    if (change.colors || change.head !== undefined || change.passages !== undefined || change.folder || change.books !== undefined) this.look();
    if (change.folder || change.books !== undefined || change.bibliography) void this.bibliography.update();
    if (change.opens === 'obsidian') this.giveBack(); else if (change.opens) this.takeOver();
  }
  /** Callouts in colours the theme does not have, and the glow when it is on. A theme may know none: each window is asked what it knows. */
  private styles = new Map<Document, CSSStyleSheet | null>();
  paint(glow = this.prefs().glow): void {
    const { colors } = this.prefs(), same = `${keptCss(colors)}\n${glowCss(glow)}`;
    for (const [d, s] of this.styles) s?.replaceSync(`${colourCss(colors, DEFAULTS.colors.filter((c) => themeSays(d, `--hl-rule-${c.id}`)))}\n${same}`);
  }
  /** After the theme has come or changed. One that does not draw highlights leaves that to the reader. */
  dressed(): void { this.paint(); for (const d of this.styles.keys()) d.body.toggleClass('pdfr-own-hl', !themeSays(d, '--hl-rule-width')); }
  /** Whether the bottom of notes has one look. */
  private bottom(): void { for (const d of this.styles.keys()) d.body.toggleClass('pdfr-bottom', this.prefs().bottom); }
  /** Whether the page and tags of a highlight stand above its words. */
  private above(): void { for (const d of this.styles.keys()) d.body.toggleClass('pdfr-page-top', this.prefs().pageOnTop); }
  private dress(d: Document): void { this.styles.set(d, sheetIn(d)); this.dressed(); this.bottom(); this.above(); }
  private undress(): void { for (const [d, s] of this.styles) { if (s) d.adoptedStyleSheets = d.adoptedStyleSheets.filter((x) => x !== s); d.body.removeClass('pdfr-bottom'); d.body.removeClass('pdfr-page-top'); d.body.removeClass('pdfr-own-hl'); } }

  /** Keeps `data`, soon: scrolling asks for this all the time. */
  later = debounce(() => { this.save(); this.look(); }, 1500, true);
  /** The top and the foot of open notes, as things are now. */
  private look(): void { for (const v of this.readers()) v.aim(); for (const part of [this.heads, this.foot]) part.update().catch((e) => { console.error('Literature Reader', e); }); }
  remember(): void { this.save(); }

  async onload(): Promise<void> {
    this.data = await this.file.load<Saved>() ?? { titled: true };
    this.wire();
    this.registerView(VIEW, (leaf) => new ReaderView(leaf, this));
    this.registerView(BOOK, (leaf) => new EpubView(leaf, this));
    this.registerView(TAPE, (leaf) => new TapeView(leaf, this));
    this.registerView(WHICH, (leaf) => this.whichView(leaf));
    const here = (id: string, name: string, run: (v: ReaderView) => void, pdf = false): void => {
      this.addCommand({ id, name, checkCallback: (checking) => {
        const v = this.app.workspace.getActiveViewOfType(ReaderView), is = !!v && !(pdf && v instanceof EpubView);
        if (is && !checking) run(v);
        return is;
      } });
    };
    this.addCommand({ id: 'add-pdf', name: 'Add a PDF, EPUB or recording', callback: () => this.adding.pick() });
    this.addCommand({ id: 'add-pdf-here', name: 'Add a PDF, EPUB or recording to this note', checkCallback: (checking) => {
      const note = this.app.workspace.getActiveFile(), is = note?.extension === 'md' && this.library.holds(note.path) && !this.pairs.pdfOf(note);
      if (is && !checking) this.adding.pickFor(note);
      return is;
    } });
    this.addCommand({ id: 'read-this-pdf', name: 'Read this PDF, EPUB or recording', checkCallback: (checking) => {
      const leaf = this.app.workspace.getMostRecentLeaf(), note = this.app.workspace.getActiveFile(), has = note?.extension === 'md' ? this.pairs.pdfOf(note) : null, pdf = Platform.isMobile ? has : this.reads(has);
      if (pdf && !checking) void this.pairs.read(pdf, leaf);
      return !!pdf;
    } });
    here('search', 'Search in this PDF, EPUB or recording', (v) => v.find());
    here('back', 'Back to where I was reading', (v) => { v.back(); });
    here('contents', 'Contents and page number', (v) => v.contents());
    here('recognise', 'Recognise text', (v) => void this.recognise(v), true);
    here('panel', 'Contents and pages', (v) => v.togglePanel());
    here('fit-column', 'Fit the column under the pointer', (v) => v.fitColumn(), true);
    here('larger', 'Larger', (v) => v.larger(1));
    here('smaller', 'Smaller', (v) => v.larger(-1));
    here('usual-size', 'The usual size', (v) => v.usual());
    here('fit-width', 'Fit the page to the width', (v) => v.setFit('width'), true);
    here('fit-page', 'Fit the whole page', (v) => v.setFit('page'), true);
    here('options', 'Reading options', (v) => v.toggleOptions());
    const heard = (id: string, name: string, run: (v: TapeView) => void): void => { this.addCommand({ id, name, checkCallback: (checking) => { const v = this.app.workspace.getActiveViewOfType(TapeView) ?? this.beside(), is = !!v?.audio; if (is && !checking) run(v); return is; } }); };
    heard('tape-play', 'Play or pause the recording', (v) => v.toggle());
    heard('tape-back', 'Recording: back 15 seconds', (v) => v.nudge(-15));
    heard('tape-mark', 'Recording: mark what was just said', (v) => v.take());
    heard('tape-correct', 'Recording: correct the transcript', (v) => { this.app.workspace.setActiveLeaf(v.leaf, { focus: true }); v.correct(); });
    this.addCommand({ id: 'find-reference', name: 'Find the reference', checkCallback: (checking) => {
      const v = this.reading() ?? this.onPhone();
      if (v && !checking) this.adding.find(v).catch((e) => { console.error('Literature Reader', e); new Notice(`The reference could not be filled in: ${(e as Error).message}`, 10000); });
      return !!v;
    } });
    this.addCommand({ id: 'add', name: 'Add a book or paper', callback: () => this.adding.window() });
    this.addCommand({ id: 'edit-reference', name: 'Edit the reference', checkCallback: (checking) => {
      const f = this.app.workspace.getActiveFile(), pdf = this.app.workspace.getActiveViewOfType(ReaderView)?.file, note = f?.extension === 'md' ? f : pdf ? this.pairs.noteOf(pdf) : null;
      const is = !!note && (this.library.holds(note.path) || !!this.pairs.pdfOf(note));
      if (is && !checking) this.adding.edit(note);
      return is;
    } });
    this.addCommand({ id: 'new-concept-note', name: 'New concept note', checkCallback: (checking) => {
      const v = this.app.workspace.getActiveViewOfType(ReaderView), f = v ? null : this.app.workspace.getActiveFile(), note = f?.extension === 'md' && (this.library.holds(f.path) || this.pairs.pdfOf(f)) ? f : null;
      if ((v?.doc || note) && !checking) void this.newConcept(v, note);
      return !!(v?.doc || note);
    } });
    this.addCommand({ id: 'chapter-note', name: 'Chapter note', checkCallback: (checking) => this.chapterHere(checking) });
    this.addCommand({ id: 'new-idea-note', name: 'New idea from this tag', checkCallback: (checking) => this.ideaHere(checking) });
    const inNote = (id: string, name: string, icon: string, run: (v: MarkdownView) => void, menu: (v: MarkdownView) => boolean): void => {
      this.addCommand({ id, name, editorCheckCallback: (checking, _ed, v) => { if (!checking && v.file) run(v as MarkdownView); return !!v.file; } });
      this.registerEvent(this.app.workspace.on('editor-menu', (m, _ed, v) => { if (v.file && menu(v as MarkdownView)) m.addItem((i) => i.setTitle(name).setIcon(icon).setSection('selection').onClick(() => run(v as MarkdownView))); }));
    };
    inNote('copy-comments', 'Copy my comments to a note', 'copy-plus', (v) => { this.comments.copy(v); }, (v) => v.editor.somethingSelected());
    inNote('insert-highlight', 'Insert the highlight above this comment', 'text-quote', (v) => void this.comments.quoteHere(v), (v) => !!this.comments.at(v));
    this.addCommand({ id: 'make-this-note', name: 'Make this note', checkCallback: (checking) => this.makeHere(checking) });
    this.addCommand({ id: 'complete-notes', name: 'Complete the notes of this book', checkCallback: (checking) => this.sitting.here(checking) });
    this.addCommand({ id: 'link-chapters', name: 'Link concept notes to their chapters', checkCallback: (checking) => this.chapters.here(checking) });
    this.addCommand({ id: 'bibliography', name: 'Write the bibliography', callback: () => void this.bibliography.now() });
    this.addCommand({ id: 'export-article', name: 'Export article', checkCallback: (checking) => {
      const note = this.app.workspace.getActiveFile(), is = !!this.exporting && note?.extension === 'md';
      if (is && !checking) this.exporting!.open(note);
      return is;
    } });
    // The menu of the note itself and of its name in the files, not that of a link to it.
    this.registerEvent(this.app.workspace.on('file-menu', (m, f, source) => { const note = this.app.vault.getFileByPath(f.path); if (this.exporting && note?.extension === 'md' && !source.startsWith('link')) m.addItem((i) => i.setTitle('Export article').setIcon('file-output').setSection('action').onClick(() => this.exporting!.open(note))); }));
    if (!Platform.isMobile) this.registerEditorSuggest(new CiteSuggest(this.app, () => this.bibliography.entries(), () => !this.othersCite()));
    this.addRibbonIcon('book-plus', 'Add a book or paper', () => this.adding.window());
    this.registerEditorExtension(quietHeading() as Extension);
    this.registerMarkdownPostProcessor((el, ctx) => quietRendered(el, ctx));
    this.registerEditorExtension(keptLook() as Extension); this.registerMarkdownPostProcessor((el, ctx) => keptRendered(el, ctx));
    this.registerEditorExtension(quietLinks() as Extension); this.registerMarkdownPostProcessor((el) => quietRefs(el));
    this.addSettingTab(new ReaderSettings(this.app, this));
    this.dress(document);
    this.registerEvent(this.app.workspace.on('css-change', () => this.dressed()));
    this.registerEvent(this.app.workspace.on('window-open', (_w, win) => this.dress(win.document)));
    this.registerEvent(this.app.workspace.on('window-close', (_w, win) => { this.styles.delete(win.document); }));
    this.register(() => this.undress());
    this.app.workspace.onLayoutReady(() => { this.follow(); this.takeOver(); this.takeBooks(); this.resume(); this.look(); void this.tapes.arrived(); void this.tapes.tidy(); });
    this.register(() => { for (const l of this.app.workspace.getLeavesOfType(WHICH)) (l.view as WhichView).done = true; this.scans.stop(); this.tapes.stop(); this.tongues.end(); this.giveBack(); this.later.run(); this.heads.clear(); this.foot.clear(); this.peek.close(); });
  }

  /** The parts that read and write notes, and what they listen to. */
  wire(): void {
    this.writer = new NoteWriter(this.app);
    this.marks = new Marks(this.app, this.writer);
    this.library = new Library(this.app, () => this.prefs());
    this.bibliography = new Bibliography(this.app, this.library, () => this.prefs().bibliography);
    this.pairs = new Pairs(this.app, () => this.prefs().noteSide, () => this.library.folder);
    this.adding = new Adding(this.app, this.pairs, this.writer, this.library);
    if (!Platform.isMobile) this.exporting = new Exporting(this.app, { library: this.library, pairs: this.pairs, bibliography: this.bibliography, writer: this.writer, adding: this.adding, saved: () => this.data.export ?? {}, keep: (e) => { this.data.export = e; this.save(); } });
    this.heads = new Heads(this.app, this);
    this.foot = new Foot(this.app, this);
    this.maker = new Maker(this.app, () => this.prefs());
    this.comments = new Comments(this.app, this);
    this.chapters = new Chapters(this.app, this);
    this.peek = new Peek(this.app, this.comments);
    this.sitting = new Sitting(this.app, this);
    for (const e of ['changed', 'resolved'] as const) this.registerEvent(this.app.metadataCache.on(e as 'changed', () => this.sitting.stale()));
    for (const e of ['create', 'delete', 'rename'] as const) this.registerEvent(this.app.vault.on(e as 'create', () => this.sitting.stale()));
    this.scans = new Scans(this.app, () => this.prefs().read);
    this.tapes = new Tapes(this.app, () => this.prefs().hears);
    // From another device: an order or its sound, and then the transcript and the cleaned sound, in whatever order they come.
    const came = (f: { path: string }): void => {
      const of = tapeOf(f.path);
      // Under another name too: the other device may not know yet what the recording is called now.
      if (of) { for (const l of this.app.workspace.getLeavesOfType(TAPE)) if (l.view instanceof TapeView) l.view.reread().catch((e) => { console.error('Literature Reader', e); }); return; }
      if (!isTape(f.path) && !SOUND.test(f.path)) return;
      if (this.tapes.going.has(f.path)) return; // made here, and told when it is done
      const tape = f.path.replace(/\.m4a$/i, '.tape');
      for (const l of this.app.workspace.getLeavesOfType(TAPE)) { const v = l.view as TapeView; if (v.file?.path === tape && v.wants) void v.again(); }
      if (this.app.workspace.layoutReady) void this.tapes.arrived();
    };
    for (const e of ['create', 'modify'] as const) this.registerEvent(this.app.vault.on(e as 'create', came));
    this.registerEvent(this.app.vault.on('delete', (f) => this.tapes.deleted(f.path)));
    this.tapes.done = (f) => { for (const l of this.app.workspace.getLeavesOfType(TAPE)) { const v = l.view as TapeView; if (v.file === f) void v.again(); } };
    this.adding.tapes = this.tapes; this.adding.last = { get: () => ({ terms: this.data.terms ?? '', speaker: this.data.speaker ?? '' }), set: (terms, speaker) => { this.data.terms = terms; this.data.speaker = speaker; this.save(); } };
    this.pairs.chosen = this.data.notes ??= {};
    this.adding.save = () => this.save();
    this.registerEvent(this.app.vault.on('rename', (f, old) => this.moved(f, old)));
    // A new note names its book's tab at once; Obsidian says some seconds later that all links are read, and the rest waits for that.
    this.registerEvent(this.app.metadataCache.on('changed', (f) => { void this.adding.noticed(); for (const v of this.readers()) if (!v.isCalled && this.pairs.noteOf(v.file!) === f) this.name(v, f); }));
    const cite = debounce((): void => { void this.bibliography.update(); }, 3000, true), mine = (f: { path: string }): void => { if (this.library.holds(f.path)) cite(); };
    this.registerEvent(this.app.metadataCache.on('changed', mine));
    this.registerEvent(this.app.vault.on('delete', mine));
    this.registerEvent(this.app.vault.on('rename', (f, old) => { mine(f); mine({ path: old }); }));
    const again = debounce(() => { for (const v of this.readers()) v.marked = this.refresh(v); this.look(); }, 250, true);
    for (const e of ['layout-change', 'file-open'] as const) this.registerEvent(this.app.workspace.on(e as 'layout-change', () => this.look()));
    this.registerEvent(this.app.workspace.on('active-leaf-change', (l) => { this.writer.was(l?.view); for (const v of this.readers()) v.aim(); }));
    for (const e of this.marks.watch(() => again())) this.registerEvent(e);
    // A new tag leads to its note only once Obsidian has followed the links, a moment after it has read the note.
    this.registerEvent(this.app.metadataCache.on('resolved', debounce(() => this.look(), 250, true)));
    const listen = (d: Document): void => { for (const t of ['pointerdown', 'keydown'] as const) this.registerDomEvent(d, t, (e) => { this.pressed = e; this.writer.touched(e); this.peek.other(e); }, { capture: true }); this.registerDomEvent(d, 'wheel', (e) => this.peek.other(e), { capture: true, passive: true }); if (!Platform.isMobile) this.registerDomEvent(d, 'mouseover', (e) => this.peek.over(e), { capture: true }); };
    listen(document);
    this.registerEvent(this.app.workspace.on('window-open', (_w, win) => listen(win.document)));
  }
  /** The plugin Reference List suggests keys itself, and is asked to. Two lists would lie over each other. */
  private othersCite(): boolean { return !!(this.app as unknown as { plugins?: { plugins?: Record<string, { settings?: { enableCiteKeyCompletion?: boolean } } | undefined> } }).plugins?.plugins?.['obsidian-pandoc-reference-list']?.settings?.enableCiteKeyCompletion; }
  /** Only what was changed on this device; the rest stays as another device saved it. */
  private file = new SharedFile(() => this.loadData(), (d) => this.saveData(d));
  /** Obsidian: data.json came from another device. Open tabs hold parts of `data`, so those are changed, not replaced. */
  async onExternalSettingsChange(): Promise<void> {
    await this.file.changed(this.data, (next) => this.take(next));
    this.paint(); this.bottom(); this.above(); this.look();
    for (const v of this.readers()) v.relook();
  }
  /** The other tabs of its kind follow a change that holds for all. */
  relook(view: ReaderView): void { for (const v of this.readers()) if (v !== view && v.getViewType() === view.getViewType()) v.relook(); }
  private take(next: Saved): void {
    const now = this.data, files = now.files ??= {}, said = (w: Waiting): string => JSON.stringify({ ...w, written: undefined });
    Object.assign(now, { settings: next.settings, size: next.size, paper: next.paper, book: next.book, sound: next.sound, curve: next.curve, terms: next.terms, speaker: next.speaker, folded: next.folded, left: next.left, short: next.short, panel: next.panel, export: next.export });
    for (const [k, r] of Object.entries(next.files ?? {})) {
      const f = (files[k] ??= r) as unknown as Record<string, unknown>;
      for (const x of Object.keys(f)) if (!(x in r)) delete f[x];
      Object.assign(f, r);
    }
    const notes = now.notes ??= {};
    for (const k of Object.keys(notes)) delete notes[k];
    Object.assign(notes, next.notes);
    const there = new Set((next.waiting ?? []).map(said)), here = new Set((now.waiting ?? []).map(said));
    if (now.waiting || next.waiting) now.waiting = [...(now.waiting ?? []).filter((w) => there.has(said(w)) || this.going.has(w)), ...(next.waiting ?? []).filter((w) => !here.has(said(w)))];
  }
  private save(): void { this.file.save(this.data).catch((e) => { console.error('Literature Reader', e); }); }
  /** What is kept by path goes with the file. */
  private moved(f: TAbstractFile, old: string): void {
    const by = this.data.notes!;
    for (const w of this.data.waiting ?? []) {
      if (w.pdf === old) w.pdf = f.path;
      if (w.into === old) w.into = f.path;
      if (w.written?.note === old) w.written.note = f.path;
    }
    for (const k of Object.keys(by)) if (by[k] === old) by[k] = f.path;
    if (by[old]) { by[f.path] = by[old]; delete by[old]; }
    for (const r of Object.values(this.data.files ?? {})) if (r.file === old) r.file = f.path;
    if (this.data.left?.[old]) { this.data.left[f.path] = this.data.left[old]; delete this.data.left[old]; }
    if (this.data.folded) this.data.folded = this.data.folded.map((p) => (p === old ? f.path : p));
    this.save();
    const pdf = this.app.vault.getFileByPath(f.path);
    if (!pdf || !SOURCE.test(pdf.name)) return;
    this.adding.renamed(pdf);
    if (isTape(pdf.path)) { this.tapes.moved(pdf, old).catch((e) => { console.error('Literature Reader', e); }); return; }
    this.scans.moved(pdf, old).catch((e) => { console.error('Literature Reader', e); });
  }
  whichView(leaf: WorkspaceLeaf): WhichView { return new WhichView(leaf, this.adding); }
  /** A file that opens here: any EPUB or recording, and PDFs unless you left them to Obsidian. */
  private reads(f: TFile | null): TFile | null { return f && (this.taken || isEpub(f.path) || isTape(f.path)) ? f : null; }
  /** The PDF you are in, or the open one of the note you are in. */
  reading(): ReaderView | null {
    const v = this.app.workspace.getActiveViewOfType(ReaderView), note = v ? null : this.app.workspace.getActiveFile(), pdf = note?.extension === 'md' ? this.reads(this.pairs.pdfOf(note)) : null;
    return v ?? (pdf ? this.readers().find((r) => r.file === pdf) ?? null : null);
  }
  /** On a phone: the PDF in Obsidian's viewer, or that of the note you are in. */
  private onPhone(): { file: TFile; leaf: WorkspaceLeaf } | null {
    const f = Platform.isMobile ? this.app.workspace.getActiveFile() : null, file = f && SOURCE.test(f.name) ? f : f?.extension === 'md' ? this.pairs.pdfOf(f) : null, leaf = this.app.workspace.getMostRecentLeaf();
    return file && leaf ? { file, leaf } : null;
  }
  /** The recording that stands open while you are in a note. */
  private beside(): TapeView | null { return this.app.workspace.getLeavesOfType(TAPE).map((l) => l.view as TapeView).find((v) => v.audio && (v.audio.playing || v.containerEl.isShown())) ?? null; }
  private readers(): ReaderView[] { return VIEWS.flatMap((t) => this.app.workspace.getLeavesOfType(t)).map((l) => l.view as ReaderView).filter((v) => v.doc && v.file); }

  /** A book's tab has the name of its note. */
  private name(v: ReaderView, note: TFile | null): void {
    // The note of a talk has a file name in hyphens; its title is what you know it by.
    const title = note && v instanceof TapeView ? (this.app.metadataCache.getFileCache(note)?.frontmatter as { title?: unknown } | undefined)?.title : null;
    v.setCalled(typeof title === 'string' && title.trim() ? title.trim() : note && !note.basename.startsWith('@') ? note.basename : '');
  }

  /** Reads the highlights of an open PDF from the notes again. */
  refresh(v: ReaderView): Promise<void> {
    const run = (async (): Promise<void> => {
      const doc = v.doc, colors = this.prefs().colors;
      if (!doc || !v.file) return;
      const note = this.pairs.noteOf(v.file);
      this.name(v, note);
      const list = await this.marks.of(v.file, doc, note), wrote = await this.marks.words(v.file);
      if (doc !== v.doc) return;
      v.wrote = wrote;
      v.setWaiting(this.onWay(v.file));
      v.setHighlights(list.map((h) => ({ ...h, hex: colourOf(colors, h.found.color)?.hex ?? 'var(--text-faint)' })));
    })().catch((e) => { console.error('Literature Reader', e); }).finally(() => this.refreshing.delete(run));
    this.refreshing.add(run);
    return run;
  }

  /** A PDF has opened: its marks, and its note beside it. */
  async opened(v: ReaderView): Promise<void> {
    v.marked = this.refresh(v);
    const ws = this.app.workspace;
    this.adding.tidy();
    if (v.file) this.made.delete(v.file);
    if (v.file) { this.adding.again(v.file); this.resume(v.file); }
    if (this.quiet || !ws.layoutReady || !v.file || (v.leaf.getRoot() !== ws.rootSplit && v.leaf.getRoot() !== v.leaf.getContainer?.())) return;
    const note = this.pairs.noteOf(v.file);
    // A phone has room for one page: the note is one press away (ReaderView.onOpen).
    if (note && Platform.isPhone) return;
    if (note) await this.pairs.open(v.leaf, note); else await this.adding.opened(v.leaf, v.file);
  }

  // ---- scans ---------------------------------------------------------------------------------------

  private async attach(doc: Opened, pdf: TFile, key: string): Promise<void> {
    for (const [p, lines] of Object.entries((await this.scans.load(pdf, key))?.pages ?? {})) doc.attach(Number(p), lines);
  }
  known(_v: ReaderView, pdf: TFile, key: string, doc: Opened): Promise<void> { return this.attach(doc, pdf, key); }

  /** Every page has been looked at. A scan nobody has read yet: you are asked once. */
  async looked(v: ReaderView): Promise<void> {
    const doc = v.doc, pdf = v.file;
    if (!doc || !pdf || doc.deep) return;
    if (this.scans.going.has(pdf.path)) { this.progress(pdf); return; }
    const left = unread(doc);
    if (v.state.unread || !isScan(left.length, doc.pages) || !await this.scans.tesseract() || v.doc !== doc) return;
    v.say(left.length === doc.pages ? 'This is a scan: its pages have no text.' : `${left.length} of ${doc.pages} pages have no text.`,
      { name: 'Recognise text', act: () => void this.recognise(v) }, { name: 'Not now', act: () => { v.state.unread = true; this.later(); v.say(null); } });
  }

  /** The pages without text, those near you first. */
  async recognise(v: ReaderView): Promise<void> {
    const doc = v.doc, pdf = v.file;
    if (!doc || !pdf || this.scans.going.has(pdf.path)) return;
    await v.numbered;
    if (v.doc !== doc) return;
    if (!await this.scans.tesseract()) { new Notice(`Reading a scan needs Tesseract, which is not installed ${onThis()}. ${howToGet('tesseract')}`, 12000); return; }
    const here = v.current(), left = unread(doc).sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
    if (!left.length) { new Notice(doc.bare.size ? 'The pages without text have been read. No more text was found on them.' : 'Every page of this PDF has text.'); return; }
    delete v.state.unread;
    const open = (): ReaderView[] => this.readers().filter((r) => r.file === pdf);
    v.say('Reading the pages…');
    try {
      const g = await this.scans.read(pdf, v.fingerprint, left, (page, lines) => {
        for (const r of open()) void r.reread(page, lines).catch((e) => { console.error('Literature Reader', e); });
        this.progress(pdf);
      });
      for (const r of open()) { r.say(null); if (g.done) { await r.rereadAll(); r.marked = this.refresh(r); } }
      if (g.failed) new Notice(`${g.failed === 1 ? 'One page' : `${g.failed} pages`} of ${pdf.basename} could not be read. The command Recognise text tries again.`, 10000);
      else if (!g.stopped && !open().length) new Notice(`The text of ${pdf.basename} has been read.`);
    } catch (e) {
      console.error('Literature Reader', e);
      for (const r of open()) r.say(null);
      new Notice(`The pages could not be read: ${(e as Error).message}. What was read before is kept.`, 10000);
    }
  }
  private progress(pdf: TFile): void {
    const g = this.scans.going.get(pdf.path);
    if (g) for (const r of this.readers()) if (r.file === pdf) r.say(g.stopped ? 'Stopping…' : `${g.done} of ${g.all} pages read`, ...(g.stopped ? [] : [{ name: 'Stop', act: () => { this.scans.stop(pdf); this.progress(pdf); } }]));
  }

  /** Names of your notes, tags before others; with nothing typed, the tags you have used in this PDF. The notes are read once for each pen. */
  names(v: ReaderView): (query: string) => Named[] {
    let all: { f: TFile; n: Name }[] | null = null;
    const link = (f: TFile): string => this.app.metadataCache.fileToLinktext(f, '', true);
    const read = (): { f: TFile; n: Name }[] => {
      const first = this.maker.kinds().filter((k) => k.id === 'tag' && k.folder).map((k) => `${k.folder}/`), seen = new Set<string>();
      const notes = this.app.vault.getMarkdownFiles().filter((f) => !f.basename.startsWith('@')).map((f) => ({ f, n: { name: f.basename, also: aliasesOf(this.app, f), first: first.some((p) => f.path.startsWith(p)) } }));
      // Of two with one name, the tag.
      return notes.sort((a, b) => Number(b.n.first) - Number(a.n.first)).filter((x) => !seen.has(x.n.name) && !!seen.add(x.n.name));
    };
    return (query) => {
      if (!query.trim()) return [...new Set([...v.highlights].reverse().flatMap((h) => h.found.concepts))].map((c) => ({ link: c, text: name(c) }));
      all ??= read();
      return rankNames(all.map((x) => x.n), query).slice(0, 12).map((i): Named => {
        const { f, n } = all![i], best = fit(n.name, query), by = n.also.filter((a) => fit(a, query) < best).sort((a, b) => fit(a, query) - fit(b, query))[0];
        const exact = sameName(n.name, query) || n.also.some((a) => a.normalize('NFC') === query.trim().normalize('NFC'));
        return { link: link(f), text: n.name, ...(by ? { small: by } : {}), ...(exact ? { exact } : {}) };
      });
    };
  }

  concept(v: ReaderView): void { void this.newConcept(v, null); }
  chapter(v: ReaderView, title: string): void { void this.chapterNote(v, null, title); }
  /** From the PDF, or from its literature note. Null: no window. */
  async newConcept(from: ReaderView | null, note: TFile | null): Promise<ConceptWindow | null> {
    try {
      const pdf = from?.file ?? (note && this.pairs.pdfOf(note)), v = from ?? this.readers().find((r) => r.file === pdf) ?? null, page = v?.current() ?? 0;
      const own = note ?? await this.adding.noteFor(pdf!), state = v?.state ?? Object.values(this.data.files ?? {}).find((r) => pdf && r.file === pdf.path), text = await this.writer.text(own), there = chapters(text), outline = chaptersOf(v?.doc);
      const find = (title: string, file: string): TFile | null => this.maker.exists(title) ?? this.maker.exists(file);
      // In the literature note you mean the chapter your cursor is under, whatever page you read last.
      const here = note && this.writer.view(note), under = here?.getMode() === 'source' ? chapterAround(text, here.editor.posToOffset(here.editor.getCursor()))?.name : undefined;
      const w = new ConceptWindow(this.app, {
        chapter: under ?? chapterFor(text, (l) => !!pdf && this.writer.leads(own, pdf)(l), this.placeOf(outline, page, state?.chapter)) ?? state?.chapter ?? '',
        chapters: [...new Set([...there, ...listed(outline).map((o) => o.title.replace(/\s+/g, ' ').trim())])],
        there: (title, file) => { const f = find(title, file); return f && f !== own ? f.basename : null; },
        save: async ({ title, file, chapter }) => {
          if (find(title, file) === own) throw new Error('That is the name of the literature note itself.');
          const { note: made, made: isNew } = await this.indexed(own, pdf, title, { chapter, later: laterThan(outline, chapter) }, { file });
          if (state) state.chapter = chapter;
          this.save();
          if (isNew && v && pdf) this.stays(pdf, made);
          await this.enterNew(v, made, isNew);
        },
      });
      w.open();
      return w;
    } catch (e) {
      if (!(e instanceof Unanswered)) { console.error('Literature Reader', e); new Notice(`No concept note could be made: ${(e as Error).message}`, 10000); }
      return null;
    }
  }
  /** The command: the note of the chapter you read, or whose heading you are under in the literature note. */
  chapterHere(checking: boolean): boolean {
    if (Platform.isMobile) return false;
    const v = this.app.workspace.getActiveViewOfType(ReaderView), f = v ? null : this.app.workspace.getActiveFile(), note = f?.extension === 'md' && this.literature(f) === f ? f : null;
    if (!v?.file && !note) return false;
    if (!checking) void this.chapterNote(v, note);
    return true;
  }
  /** Opens the note of a chapter; if there is none, or an empty one, it is made from what the literature note says. `chapter`: one of the PDF's list. */
  async chapterNote(from: ReaderView | null, note: TFile | null, chapter?: string): Promise<TFile | null> {
    try {
      const pdf = from?.file ?? (note && this.pairs.pdfOf(note)), v = from ?? this.readers().find((r) => r.file === pdf) ?? null, own = note ?? await this.adding.noteFor(pdf!), text = await this.writer.text(own), outline = chaptersOf(v?.doc);
      const here = note && this.writer.view(note), name = chapter ?? (here ? chapterOver(text, here.editor.posToOffset(here.editor.getCursor())) : chapterFor(text, (l) => !!pdf && this.writer.leads(own, pdf)(l), this.placeOf(outline, v?.current() ?? 0, v?.state?.chapter)));
      if (!name) { new Notice(`Which chapter is not known. Write its heading in ${plain(own)}, such as ## 3. The title, and put the cursor there.`, 10000); return null; }
      const head = chapterHead(text, name), { number, title } = numberedAs(head?.text ?? name), file = head?.link ?? fileName(title, 'hyphens'), pages = v && this.pagesOf(v, name);
      const kind = [...this.maker.kinds(), ...DEFAULT_KINDS].find((k) => k.id === 'chapter')!, { note: at, made } = await this.chapters.one(async () => {
        const m = await this.maker.make(kind, title, own, { file, part: { ...(number === null ? {} : { chapter: number }), ...(pages ? { pages } : {}) } });
        if (m.note === own) throw new Error('That is the name of the literature note itself.');
        const led = await this.writer.insert(own, (t) => linkChapter(t, name, this.app.metadataCache.fileToLinktext(m.note, own.path, true), laterThan(outline, name)));
        // One that was there opens, and nothing is written.
        if (m.made || led) await this.chapters.adopt(own, m.note);
        return m;
      });
      if (made && v && pdf) this.stays(pdf, at);
      await this.enterNew(v, at, made);
      return at;
    } catch (e) {
      if (!(e instanceof Unanswered)) { console.error('Literature Reader', e); new Notice(`No chapter note could be made: ${(e as Error).message}`, 10000); }
      return null;
    }
  }
  /** The printed pages of a chapter of the PDF's own list, if both ends are known. */
  private pagesOf(v: ReaderView, chapter: string): string {
    const all = listed(chaptersOf(v.doc)), i = all.findIndex((o) => sameName(o.title.replace(/\s+/g, ' ').trim(), chapter)), end = (all[i + 1]?.page ?? (v.doc?.pages ?? 0) + 1) - 1;
    if (i < 0) return '';
    // In a book one chapter may end where the next begins, inside one section.
    if (v.doc?.deep) return '';
    const a = v.labels.of(all[i].page), b = v.labels.of(Math.max(all[i].page, end));
    return a.sure && b.sure ? (a.text === b.text ? a.text : `${a.text}–${b.text}`) : '';
  }
  /** The command: an idea of your own, on the page of a tag or concept, or wherever passages are shown. */
  ideaHere(checking: boolean): boolean {
    const f = Platform.isMobile ? null : this.app.workspace.getActiveFile(), note = f?.extension === 'md' ? f : null;
    const is = !!note && (this.foot.shows(note) || ['tag', 'concept'].includes(kindOf(this.maker.kinds(), note.path, this.app.metadataCache.getFileCache(note)?.frontmatter)?.id ?? ''));
    if (is && !checking) this.newIdea(note);
    return is;
  }
  /** Passages stay on the page of the tag; the idea only names it. */
  newIdea(tag: TFile): ConceptWindow {
    const find = (title: string, file: string): TFile | null => this.maker.exists(title) ?? this.maker.exists(file), leaf = this.app.workspace.getMostRecentLeaf()!;
    const w = new ConceptWindow(this.app, {
      heading: 'New idea',
      there: (title, file) => { const f = find(title, file); return f && f !== tag ? f.basename : null; },
      save: async ({ title, file }) => {
        if (find(title, file) === tag) throw new Error('That is the name of this note.');
        const kind = [...this.maker.kinds(), ...DEFAULT_KINDS].find((k) => k.id === 'idea')!, { note, made } = await this.maker.make(kind, title, null, { file, related: [this.app.metadataCache.fileToLinktext(tag, '', true)], keep: ['related'] });
        await this.pairs.show(leaf, note, made ? { mode: 'source' } : undefined);
        if (made) this.writer.begin(note);
        // The window gives the keyboard back to where it was, the tag's note, when it closes: your next words belong into the idea.
        w.shouldRestoreSelection = false;
        const v = this.writer.view(note);
        if (v) this.writer.enter(v);
      },
    });
    w.open();
    return w;
  }
  /** The same for a note made from your comments. */
  noted(own: TFile, pdf: TFile | null, title: string, chapter: string | null, page: number): Promise<{ note: TFile; made: boolean }> {
    const outline = chaptersOf(this.readers().find((r) => r.file === pdf)?.doc);
    return this.indexed(own, pdf, title, chapter === null ? this.placeOf(outline, page) : { chapter, later: laterThan(outline, chapter) });
  }
  /** A concept note, its place in the index of the literature note, and its chapter. */
  private indexed(own: TFile, pdf: TFile | null, title: string, place: Place, o: { file?: string; related?: string[] } = {}): Promise<{ note: TFile; made: boolean }> {
    return this.chapters.concept(own, title, o, (t) => chapterFor(t, (l) => !!pdf && this.writer.leads(own, pdf)(l), place), (made) => this.list(own, pdf, made, title, place));
  }
  /** A concept note into the index of the literature note. */
  private async list(own: TFile, pdf: TFile | null, made: TFile, title: string, place: Place): Promise<void> {
    await this.writer.insert(own, (t) => addToIndex(t, chapterFor(t, (l) => !!pdf && this.writer.leads(own, pdf)(l), place) ?? '', this.app.metadataCache.fileToLinktext(made, own.path, true), title, place.later)).catch((e) => {
      console.error('Literature Reader', e);
      new Notice(`${made.basename} is there, but could not be written into the index of ${plain(own)}.`, 10000);
    });
  }
  /** Beside the PDF the keyboard stays on the page; without one it goes into the note. */
  private async enterNew(v: ReaderView | null, note: TFile, isNew: boolean): Promise<void> {
    const state = isNew ? { mode: 'source' as const } : undefined;
    if (v) await this.pairs.show(v.leaf, note, state); else await this.app.workspace.getLeaf('tab').openFile(note, { active: true, ...(state ? { state } : {}) });
    const n = this.writer.view(note);
    if (isNew) this.writer.begin(note); else this.writer.was(n ?? undefined);
    if (n && !v) this.writer.enter(n);
  }
  browse(url: string): void { window.open(url, '_blank'); }
  /** The literature notes as they were when a pen last asked. */
  private read = new WeakMap<TFile, string>();
  /** The literature note, and the chapter of its index a comment on this passage goes under. A note that is not open is read first; then the pen is told. */
  home(v: ReaderView, picked: Picked): string | undefined {
    const pdf = v.file, note = pdf && this.pairs.noteOf(pdf);
    if (!note) return undefined;
    const known = this.read.get(note);
    void this.writer.text(note).then((t) => { if (t !== known) { this.read.set(note, t); v.aim(); } }, () => {});
    const place = this.place(v, picked), chapter = known === undefined ? null : chapterFor(known, this.writer.leads(note, pdf), place);
    return chapter ? `${note.basename} › ${chapter}` : note.basename;
  }
  writing(v: ReaderView): TFile | null { return v.file ? this.writer.writing(this.pairs.noteOf(v.file), { el: v.containerEl, side: this.prefs().noteSide }) : null; }
  own(v: ReaderView): TFile | null { return v.file && this.pairs.noteOf(v.file); }
  /** `L`: the passage as a link where you write, and no mark. `known`: that of a highlight. */
  refer(v: ReaderView, picked: Picked, known?: { link: PdfLink; label: string }): void {
    const pdf = v.file!, doc = v.doc!, labels = v.labels, numbered = v.numbered.catch(() => {}), own = this.pairs.noteOf(pdf), note = this.writing(v) ?? (own && this.writer.view(own)?.containerEl.isShown() ? own : null);
    const rects = known ? undefined : picked.kind === 'text' ? boxes(doc, picked) : doc.rect(picked.page, picked.box).then((r) => [r]);
    rects?.catch(() => {});
    const at = heardAt(doc, partsOf(picked));
    this.queue(pdf, async () => {
      try {
        if (!known) await numbered;
        const parts = partsOf(picked), { link, label } = known ?? { link: linksTo(at, await rects)[0], label: labelOf(parts, (p, at) => labels.of(p, at)) };
        if (note && await this.writer.refer(note, this.writer.reference(note, pdf, link, label))) return;
        await this.clipboard(this.writer.reference(note, pdf, link, label));
        new Notice('The reference is on the clipboard.');
      } catch (e) { console.error('Literature Reader', e); new Notice('The reference could not be written.', 10000); }
    });
  }
  /** A mark: what has to be seen now is taken now; the writing waits its turn. Until then it is on the disk. */
  capture(v: ReaderView, picked: Picked, m: Marking): void {
    const pdf = v.file!, doc = v.doc!, labels = v.labels, numbered = v.numbered.catch(() => {});
    const items = picked.kind === 'text' ? v.itemsOf(picked) : [], box = picked.kind === 'box' ? { rect: doc.rect(picked.page, picked.box), picture: doc.picture(picked.page, picked.box) } : null;
    box?.rect.catch(() => {}); box?.picture.catch(() => {});
    const rects = picked.kind === 'text' ? boxes(doc, picked) : undefined;
    rects?.catch(() => {});
    const { concepts, fresh } = linksOf(m.tags), into = this.writing(v)?.path;
    const w: Waiting = { pdf: pdf.path, picked, ...(doc.toLink ? { heard: heardAt(doc, partsOf(picked)) } : {}), color: m.color, concepts, ...(fresh ? { fresh } : {}), ...(m.words.trim() ? { words: m.words } : {}), ...(m.words.trim() || fresh ? { index: this.place(v, picked) } : {}), ...(into && (m.above || m.words.trim()) ? { into } : {}), ...(m.above ? { above: true } : {}), ...(picked.kind === 'text' ? v.quoteOf(picked, items, doc, m.quoted) : { quote: '' }) };
    this.data.color = m.color;
    this.adding.again(pdf);
    this.resume(pdf);
    this.wait(w);
    v.setWaiting(this.onWay(pdf));
    const source = async (): Promise<Source> => {
      await numbered;
      // With the whole text read, words divided at a line end are joined better.
      return { label: (p, at) => labels.of(p, at), ...(picked.kind === 'text' && v.doc === doc ? v.quoteOf(picked, items, doc, m.quoted) : { quote: w.quote, quoted: w.quoted }), rect: await box?.rect, rects: await rects, picture: box?.picture };
    };
    // The colour on the page is the answer: the note does not move and the keyboard stays here.
    this.queue(pdf, () => this.deliver(pdf, w, source, (m) => this.did(pdf, m)));
  }
  /** Where a passage belongs in the index. */
  private place(v: ReaderView, picked: Picked): Place { return this.placeOf(chaptersOf(v.doc), v.spot(picked), v.state.chapter); }
  /** `spot`: the page, and in a book without pages how far down its section. */
  private placeOf(list: Doc['outline'], spot: number, used?: string): Place {
    const outline = list.map((o) => ({ ...o, page: o.page + (o.y ?? 0) })), page = Math.floor(spot);
    const chapter = listed(outline).length ? chapterAt(outline, spot) ?? '' : null;
    return { chapter, later: laterThan(outline, chapter ?? ''), page, ...(used ? { used } : {}) };
  }
  // ---- a word you meet -----------------------------------------------------------------------------

  /** Custom SRS keeps the words; the reader needs nothing else of it, and works without it. Asked for each time: either plugin can be switched off. */
  get words(): Words | null { return wordsOf((this.app as unknown as { plugins?: { plugins?: Record<string, unknown> } }).plugins?.plugins?.['canvas-srs']); }
  /** For what you do with a word: the plugin that was there when the pen opened may be gone. */
  private get wordsNow(): Words { const w = this.words; if (!w) throw new Error('Custom SRS is off'); return w; }
  word(v: ReaderView, picked: Picked): PenOptions['word'] {
    const pdf = v.file, doc = v.doc;
    const { lookUp } = this.prefs();
    if (lookUp === 'never' || !this.words || !pdf || !doc || picked.kind !== 'text' || !picked.parts[0]?.range) return undefined;
    const text = askable(v.quoteOf(picked, v.itemsOf(picked), doc, 'none').quote), { page, range } = picked.parts[0], items = v.itemsOf(picked)[0], labels = v.labels;
    if (!text) return undefined;
    /** Where it was kept: your reading may come before the note is there. */
    let path = '';
    return {
      text, wait: lookUp === 'asked', look: async () => this.wordsNow.look(text),
      onWeb: () => this.browse(`https://www.onelook.com/?w=${encodeURIComponent(text)}`),
      have: (w) => { try { return this.words?.have(w) ?? null; } catch (e) { console.error('Literature Reader', e); return null; } },
      onKeep: (meaning, sense) => {
        const numbered = v.numbered.catch(() => {}), whole: Picked = { kind: 'text', parts: [{ page, range: sentence(items, range.from) }] }, said = cutOff(v.quoteOf(whole, [items], doc, 'none').quote), rects = boxes(doc, whole), at = heardAt(doc, whole.parts);
        rects.catch(() => {});
        return new Promise((done, failed) => this.queue(pdf, async () => {
          try {
            await numbered;
            const link = linksTo(at, await rects)[0], kept = await this.wordsNow.keep({ meaning, sense, sentence: { text: said, reference: this.writer.reference(null, pdf, link, labelOf(whole.parts, (p, at) => labels.of(p, at))) } });
            path = kept.path;
            this.did(pdf, { undo: () => kept.undo().then(() => void new Notice(`${meaning.word} is taken back.`), (e: Error) => void new Notice(`${meaning.word} stays: ${e.message}`, 8000)) });
            done();
          } catch (e) { console.error('Literature Reader', e); new Notice(`${meaning.word} was not kept: ${(e as Error).message}`, 10000); failed(e instanceof Error ? e : new Error(String(e))); }
        }));
      },
      onReading: (t) => this.queue(pdf, async () => {
        try { if (!path) throw new Error('the word was not kept'); await this.wordsNow.reading(path, t); } catch (e) { console.error('Literature Reader', e); const there = await this.clipboard(t).then(() => true, () => false); new Notice(`Your reading of ${text} could not be written${there ? '. It is on the clipboard.' : `: ${t}`}`, 0); }
      }),
      // After what you have kept and written before it.
      ...(this.words.details ? { onDetails: (at?: string) => this.queue(pdf, async () => { const note = at ?? path; if (note) this.words?.details?.(note); }) } : {}),
      onOpen: (at) => { const note = this.app.vault.getFileByPath(at); if (note) void this.pairs.show(v.leaf, note); },
    };
  }

  /** Whatever you do on the page goes on this list: Cmd+Z must never reach past the last thing to an older one. */
  private did(pdf: TFile, what: Done): void { this.made.set(pdf, [...(this.made.get(pdf) ?? []), what]); }
  /** A note made from the page is not taken back. */
  private stays(pdf: TFile, note: TFile): void { this.did(pdf, { undo: async () => { new Notice(`The note ${note.basename} stays: ${MOD()}+Z here takes back highlights, your words and kept words. Once more takes back the one before.`, 8000); } }); }

  /** Cmd+Z on the page: the last thing you did goes, after it the one before. What you have worked on since is yours. */
  canUndo(v: ReaderView): boolean { return !!v.file && !!this.made.get(v.file)?.length; }
  coverable(v: ReaderView): boolean { return !!this.pairs.noteOf(v.file!); }
  cover(v: ReaderView, page: number): void {
    const note = this.pairs.noteOf(v.file!), doc = v.doc;
    if (!note || !doc) return;
    doc.picture(page, { x: 0, y: 0, w: 1, h: 1 }).then(async (data) => { await this.library.setCover(note, data); new Notice(`Page ${page} is now the cover.`); })
      .catch((e: unknown) => { console.error('Literature Reader', e); new Notice(`The cover could not be set: ${(e as Error).message}`, 10000); });
  }
  /** A recording's words have changed: its marks are found again at their places. */
  corrected(v: ReaderView, undo?: () => Promise<void>): void { if (undo && v.file) this.did(v.file, { undo }); v.marked = this.refresh(v); }
  readonly tongues = new Tongues();
  suggests(): { tongues: Tongues; languages: string[] | null; own: string } { const { suggest, lists } = this.prefs(); return { tongues: this.tongues, languages: suggest, own: lists }; }
  undoMark(v: ReaderView, only?: () => Promise<void>): void {
    const pdf = v.file;
    if (!pdf) return;
    this.queue(pdf, async () => {
      const all = this.made.get(pdf) ?? [], i = only ? all.findIndex((d) => 'undo' in d && d.undo === only) : all.length - 1, m = i < 0 ? undefined : all.splice(i, 1)[0];
      if (!m) return;
      if ('undo' in m) { try { await m.undo(); } catch (e) { console.error('Literature Reader', e); new Notice(`This could not be taken back: ${(e as Error).message}`, 8000); } await this.refresh(v); return; }
      let same = false;
      const there = await this.writer.change(m.note, pdf, m.found, (t, f) => { same = t.slice(f.from, f.to) === m.text; return same ? [removeCallout(t, f)] : []; });
      if (!there) new Notice('The last highlight is no longer in the note.');
      else if (!same) new Notice('This highlight has been changed since. It stays.');
      else if (m.said) new Notice(await this.unsay(m.said) ? `The highlight ${m.found.label} is taken back, and your words with it.` : `The highlight ${m.found.label} is taken back. What you have changed since in ${plain(m.said.at)} stays.`, 8000);
      else if (Math.abs(m.found.links[0].page - v.current()) > 1) new Notice(`The highlight ${m.found.label} is taken back.`);
      await this.refresh(v);
    });
  }
  /** False: you have changed them since. A chapter made for them goes too, if nothing else has come under it. */
  private async unsay({ at, text, made }: Said): Promise<boolean> {
    const gone = await this.writer.edit(at, (t) => removeWords(t, text));
    if (gone && made) await this.writer.edit(at, (t) => emptyChapter(t, made));
    return gone;
  }
  /** Marks that did not reach their note, from before a restart too; of one PDF, or of all. */
  resume(only?: TFile): void {
    for (const w of this.data.waiting ?? []) {
      const pdf = this.app.vault.getFileByPath(w.pdf);
      if (!pdf || this.going.has(w) || (only && pdf !== only)) continue;
      this.going.add(w);
      this.queue(pdf, () => this.deliver(pdf, w, () => this.reread(pdf, w)));
    }
  }
  private async reread(pdf: TFile, w: Waiting): Promise<Source> {
    const data = await this.app.vault.readBinary(pdf), key = await fingerprint(data), set = this.data.files?.[key]?.set ?? [], doc = await openSource(pdf.name, data), p = w.picked;
    try {
      await this.attach(doc, pdf, key);
      const label = doc.label?.bind(doc) ?? printed({ pages: doc.pages, labels: doc.labels, edges: (await doc.edges())!, set });
      if (p.kind === 'text') return { label, quote: w.quote, quoted: w.quoted, rects: await boxes(doc, p), parts: w.heard };
      const picture = await doc.picture(p.page, p.box);
      return { label, quote: '', rect: await doc.rect(p.page, p.box), picture: Promise.resolve(picture) };
    } finally { doc.close(); }
  }

  /** Into the note; else to the clipboard; else it stays on the disk. You are told whenever it is not in the note. Gives what followed the highlight.
      The highlight first, and that is saved before your words or the copy follow: after a restart neither is written twice. */
  private async deliver(pdf: TFile, w: Waiting, source: () => Promise<Source>, arrived?: (m: Exclude<Done, { undo(): unknown }>) => void, live = !!arrived): Promise<Said | null> {
    if (!this.data.waiting?.includes(w)) return null;
    let got: { note: TFile; w: Written } | null = null, said: Said | null = null;
    try {
      if (!w.written) got = await this.highlight(pdf, w, source);
      if (w.written) said = await this.saying(pdf, w, w.written, live);
      if (w.written ? said : got) this.arrived(w);
    } finally { this.going.delete(w); }
    if (got) arrived?.({ note: got.note, found: got.w.found, text: got.w.text, ...(said ? { said } : {}) });
    await Promise.all(this.readers().filter((v) => v.file === pdf).map((v) => this.refresh(v)));
    return said;
  }
  /** The note your words are for, if it is still there. */
  private into(w: Waiting): TFile | null { return w.into ? this.app.vault.getFileByPath(w.into) : null; }
  /** Null: it is not in a note. If it went to the clipboard it is done with. */
  private async highlight(pdf: TFile, w: Waiting, source: () => Promise<Source>): Promise<{ note: TFile; w: Written } | null> {
    const { picked, color } = w, parts = partsOf(picked), at = w.heard ?? parts;
    const c: Capture = { color, concepts: w.concepts ?? (w.concept ? [w.concept] : []), quote: w.quote, quoted: w.quoted, label: labelOf(parts, (p) => ({ text: String(p), sure: false, ...(isEpub(w.pdf) ? { as: `section ${p}` } : {}) })), links: linksTo(at, undefined, color) };
    let near = pdf, why = 'The highlight could not be read from the file.';
    try {
      const s = await source();
      c.label = labelOf(s.parts ?? parts, (p, at) => s.label(p, at)); c.quote = s.quote; c.quoted = s.quoted; c.links = linksTo(at, s.rect ? [s.rect] : s.rects, color);
      why = 'It has no note, and none could be made.';
      const note = near = await this.adding.noteFor(pdf);
      await this.fresh(pdf, w, c, note);
      why = 'The picture could not be saved.';
      if (s.picture) c.picture = this.app.metadataCache.fileToLinktext(await this.keep(await s.picture, pdf, s.label(parts[0].page).text), '');
      why = `The highlight could not be written into ${plain(note)}.`;
      const done = await this.writer.store(note, pdf, c), to = this.into(w), copy = !!w.above && !!to && to !== note;
      if (w.words || copy) {
        w.written = { note: note.path, link: c.links[0], label: c.label };
        if (copy) w.copy = { label: c.label, links: c.links, quote: c.quote, ...(c.concepts.length ? { concepts: c.concepts } : {}), ...(c.quoted ? { quoted: c.quoted } : {}), ...(c.picture ? { picture: c.picture } : {}) };
        await this.file.save(this.data).catch((e) => { console.error('Literature Reader', e); });
      } else if (w.into && !to) this.gone(w);
      return { note, w: done };
    } catch (e) {
      if (!(e instanceof Unanswered)) { console.error('Literature Reader', e); if (await this.instead(this.writer.both(near, pdf, c, w.words), why)) this.arrived(w); }
      return null;
    }
  }
  /** What follows once the highlight is there: your words, with a copy of the passage above them if you asked for it, into the note you are writing; else your words into the index. */
  private async saying(pdf: TFile, w: Waiting, { note, link, label }: NonNullable<Waiting['written']>, live: boolean): Promise<Said | null> {
    const home = this.app.vault.getFileByPath(note), to = this.into(w), other = to && to !== home ? to : null, at = other ?? home;
    const c: Capture | null = other && w.copy ? { ...w.copy, color: w.color, concepts: w.copy.concepts ?? [] } : null, text = c ? this.writer.both(other!, pdf, c, w.words) : w.words ? this.writer.said(at ?? pdf, pdf, link, label, w.words) : '';
    if (w.into && !to) this.gone(w);
    if (!text) { this.arrived(w); return null; }
    try {
      if (!at) throw new Error('no note');
      const put: Put & { made?: string; } = c ? await this.writer.add(at, pdf, c, w.words) : other ? await this.writer.words(at, text) : await this.writer.comment(at, pdf, w.index ?? { chapter: null, later: [], page: link.page }, text), n = put.view;
      // It may stand where you do not look in that note.
      if (n && !n.editor.hasFocus()) { const from = n.editor.getValue().indexOf(text, put.from); if (from >= 0) show(n, from, from + text.length); }
      // Quoted without a word of yours: then you write there.
      if (n && c && live && !w.words) this.writer.enter(n);
      return { at, text, ...(put.made ? { made: put.made } : {}) };
    } catch (e) {
      console.error('Literature Reader', e);
      if (await this.instead(text, `${c ? 'The quotation' : 'Your words'} could not be written into ${at ? plain(at) : 'the note'}.`, c ? 'It is' : 'They are')) this.arrived(w);
      return null;
    }
  }
  private gone(w: Waiting): void { new Notice(`The note ${w.into!.split('/').pop()!.replace(/\.md$/, '')} is not there any more. ${w.words ? 'Your words are' : 'The highlight is'} in the note of this file.`, 10000); }
  /** The notes of new tags. One that cannot be made does not hold up the highlight. */
  private async fresh(pdf: TFile, w: Waiting, c: Capture, from: TFile | null): Promise<void> {
    // Tags first: a concept note names the others.
    for (const [link, t] of Object.entries(w.fresh ?? {}).sort(([, a], [, b]) => Number(a.kind === 'concept') - Number(b.kind === 'concept'))) {
      const at = c.concepts.indexOf(link), made = await this.tagNote(t.kind, t.title, from, c.concepts.filter((x) => x !== link), pdf, w.index);
      if (made && at >= 0) c.concepts[at] = made;
    }
    c.concepts = [...new Set(c.concepts)];
  }
  /** The link to the note of a tag or concept, which is made if there is none; a concept names the other tags and joins the index. Null: it could not be made, and you have been told. */
  private async tagNote(kind: string, title: string, from: TFile | null, others: string[], pdf: TFile, index: Place = { chapter: null, later: [] }): Promise<string | null> {
    try {
      const own = kind === 'concept', { note } = own && from ? await this.indexed(from, pdf, title, index, { related: others }) : await this.maker.make([...this.maker.kinds(), ...DEFAULT_KINDS].find((k) => k.id === kind)!, title, from, own ? { related: others } : {});
      return this.app.metadataCache.fileToLinktext(note, '', true);
    } catch (e) {
      console.error('Literature Reader', e);
      new Notice(`The note ${title} could not be made. Its link leads nowhere yet.`, 10000);
      return null;
    }
  }
  private wait(w: Waiting): void { (this.data.waiting ??= []).push(w); this.going.add(w); this.save(); }
  private arrived(w: Waiting): void { this.data.waiting = this.data.waiting!.filter((x) => x !== w); this.save(); }
  private onWay(pdf: TFile): OnWay[] {
    return (this.data.waiting ?? []).filter((w) => w.pdf === pdf.path).flatMap((w): OnWay[] => {
      const hex = colourOf(this.prefs().colors, w.color)?.hex ?? 'var(--text-faint)';
      return w.picked.kind === 'text' ? w.picked.parts.map((p) => ({ ...p, hex })) : [{ page: w.picked.page, box: w.picked.box, hex }];
    });
  }
  private queue(pdf: TFile, job: () => Promise<unknown>): void {
    this.jobs.set(pdf, (this.jobs.get(pdf) ?? Promise.resolve()).then(async () => { await job(); }).catch((e) => { console.error('Literature Reader', e); }));
  }
  /** Nothing you marked is lost: it goes to the clipboard, below what went there a moment ago. False if that fails too. */
  private async instead(text: string, why: string, it = 'It is'): Promise<boolean> {
    const last = this.copied, all = [...(Date.now() - last.at < 60000 ? last.all : []), text];
    try { await this.clipboard(all.join('\n\n')); } catch (e) {
      console.error('Literature Reader', e);
      new Notice(`${why} ${it} kept, and tried again with your next mark or when Obsidian starts.`, 10000);
      return false;
    }
    this.copied = { at: Date.now(), all };
    new Notice(`${why} ${it} on the clipboard.`, 10000);
    return true;
  }
  clipboard(text: string): Promise<void> { return navigator.clipboard.writeText(text); }

  /** Beside the PDF, under a name that is not taken. */
  private async keep(data: ArrayBuffer, pdf: TFile, page: string): Promise<TFile> {
    const base = `${pdf.path.replace(/\.pdf$/i, '')}-p${page.replace(/[\\/:*?"<>|#^[\]]/g, '-')}`;
    for (let n = 1; ; n++) { const p = `${base}-${n}.webp`; if (!await this.app.vault.adapter.exists(p)) return this.app.vault.createBinary(p, data); }
  }

  /** A click on a highlight: the pen opens to change it. No note moves before you ask. */
  edit(v: ReaderView, mark: string): void {
    const h = v.highlights.find((x) => x.id === mark), pdf = v.file!;
    if (!h) return;
    const same = v.highlights.filter((x) => x.note === h.note && x.found === h.found && !x.lost);
    const picked: Picked = h.box ? { kind: 'box', page: h.page, box: h.box } : { kind: 'text', parts: same.map((x) => ({ page: x.page, range: x.range! })) };
    /** `copies`: tags belong to the passage, so they are the same wherever it is quoted. A quotation keeps its colour. */
    const change = (how: Parameters<NoteWriter['change']>[3], { gone = false, copies = false } = {}): void => this.queue(pdf, async () => {
      const steps: { note: TFile; s: Step }[] = [], at = (note: TFile, found: Found): Promise<boolean> => this.writer.change(note, pdf, found, (t, f) => { const c = how(t, f), s = stepOf(t, f, c, gone); if (s.before !== s.after) steps.push({ note, s }); return c; });
      if (!await at(h.note, h.found)) new Notice('This highlight is no longer in the note.');
      else if (copies) for (const c of await this.marks.copies(pdf, h.found, h.note)) await at(c.note, c.found).catch((e) => { console.error('Literature Reader', e); new Notice(`The quotation in ${plain(c.note)} could not be changed too.`, 8000); });
      const s = steps[0]?.s;
      if (s) this.did(pdf, { undo: async () => { for (const x of steps) if (!await this.writer.putBack(x.note, pdf, x.s)) new Notice(`The highlight in ${plain(x.note)} has been changed since. It stays as it is.`); } });
      await this.refresh(v);
      const copy = gone && s ? v.highlights.find((x) => x.found.links.some((l) => samePlace(l, h.found.links[0]))) : undefined;
      if (copy) new Notice(`This passage is still quoted in ${plain(copy.note)}, so its colour stays on the page.`, 8000);
    });
    const was = h.found.quoted ?? [];
    /** The mark is there already: your words, and the copy, go the way of those of a new one, so they are as safe. */
    const say = (words: string, quote: boolean): void => {
      const into = this.writing(v), home = this.pairs.noteOf(pdf) ?? h.note, { label, links, quote: q, quoted, picture, body } = h.found, concepts = [...tags].map((x) => called.get(x) ?? x), copy = quote && into && into !== h.note ? { label, links, quote: q, body, ...(concepts.length ? { concepts } : {}), ...(quoted ? { quoted } : {}), ...(picture ? { picture } : {}) } : null;
      if (!copy && !words.trim()) return;
      const w: Waiting = { pdf: pdf.path, picked, color: h.found.color, quote: q, ...(words.trim() ? { words, index: this.place(v, picked) } : {}), ...(into ? { into: into.path } : {}), ...(copy ? { above: true, copy } : {}), written: { note: home.path, link: links[0], label } };
      this.wait(w);
      this.queue(pdf, async () => {
        const said = await this.deliver(pdf, w, () => Promise.reject(new Error('written already')), undefined, true);
        if (said) this.did(pdf, { undo: async () => { if (!await this.unsay(said)) new Notice('You have changed these words since. They stay.'); } });
      });
    };
    /** What the link of a new tag became: a file name cannot have every sign. */
    const called = new Map<string, string>(), tags = new Set(h.found.concepts), add = (t: Tag): void => {
      const index = this.place(v, picked);
      if (t.isNew) this.queue(pdf, async () => { called.set(t.name, await this.tagNote(t.isNew!, t.name, this.pairs.noteOf(pdf) ?? h.note, [...tags].map((x) => called.get(x) ?? x), pdf, index) ?? linkFor(t)); });
      tags.add(t.name);
      change((text, f) => addConcept(text, f, called.get(t.name) ?? t.name), { copies: true });
    };
    v.openPen(picked, {
      now: {
        color: colourOf(this.prefs().colors, h.found.color)?.id ?? h.found.color, concepts: h.found.concepts,
        words: v.wrote.filter((w) => h.found.links.some((l) => w.links.some((x) => samePlace(x, l)))).map((w) => ({ text: w.text, note: w.note.basename, go: () => void this.reveal(v.leaf, w.note, w.from, w.to) })),
      },
      lines: h.box ? undefined : { quoted: !was.length ? null : was.length >= paragraphs(h.found) ? ALL : 'some of it' },
      onMark: (m) => { this.data.color = m.color; change((t, f) => recolour(t, f, m.color)); },
      onTag: (t, on) => { if (on) add(t); else { tags.delete(t.name); change((text, f) => removeConcept(text, f, called.get(t.name) ?? t.name), { copies: true }); } },
      onWords: (words) => say(words, false),
      onQuote: (words) => say(words, true),
      onShow: () => void this.reveal(v.leaf, h.note, h.found.from, h.found.to),
      onReference: () => this.refer(v, picked, { link: h.found.links[0], label: h.found.label }),
      onQuoted: (q: Quoting) => change((t, f) => requote(t, f, q === 'all' ? 'all' : q === 'none' ? [] : was)),
      onRemove: () => change((t, f) => [removeCallout(t, f)], { gone: true }),
    });
  }
  private async reveal(pdf: WorkspaceLeaf, note: TFile, from: number, to: number): Promise<void> {
    if (!this.writer.view(note)?.containerEl.isShown()) await this.pairs.show(pdf, note);
    this.sight(note, from, to);
  }
  /** A place in a note you ask for from another note: in its own tab, and you go there. */
  async openAt(note: TFile, from: number, to: number): Promise<void> {
    const ws = this.app.workspace, there = this.writer.view(note)?.leaf;
    if (there) { await ws.revealLeaf(there); ws.setActiveLeaf(there, { focus: true }); } else await ws.getLeaf('tab').openFile(note, { active: true });
    this.sight(note, from, to);
  }
  private sight(note: TFile, from: number, to: number): void {
    const n = this.writer.view(note);
    if (!n) return;
    this.writer.unfold(n, from);
    if (n.getMode() === 'source') show(n, from, to); else n.previewMode.applyScroll(n.editor.offsetToPos(from).line);
  }

  /** When all that was asked for so far is written. */
  async settled(): Promise<void> {
    for (let n = -1; n !== this.jobs.size + this.refreshing.size;) { n = this.jobs.size + this.refreshing.size; await Promise.all([...this.jobs.values(), ...this.refreshing]); }
  }

  /** Recordings open here; EPUBs too, unless another plugin of your opens them already. */
  takeBooks(): void {
    try { this.registerExtensions(['tape'], TAPE); } catch (e) { console.warn('Literature Reader: recordings stay with another plugin.', e); }
    const has = (this.app as unknown as { viewRegistry?: { getTypeByExtension?(e: string): string | undefined } }).viewRegistry?.getTypeByExtension?.('epub');
    if (has && has !== BOOK) return;
    try { this.registerExtensions(['epub'], BOOK); } catch (e) { console.warn('Literature Reader: EPUBs stay with another plugin.', e); }
  }

  /** Clicking a PDF opens it here, if all this needs is there; otherwise Obsidian's viewer stays and you are told why. */
  takeOver(): void {
    // On a phone PDFs stay with Obsidian: marking by touch is not made yet (stage 4 of the phone work).
    if (Platform.isMobile || this.taken || this.prefs().opens !== 'reader') return;
    const why = missing(this.app);
    if (why.length) { new Notice(`Literature Reader does not open PDFs: ${why.join(', ')}. Obsidian's own viewer does.`, 10000); return; }
    this.registry().unregisterExtensions(['pdf']);
    this.registry().registerExtensions(['pdf'], VIEW);
    this.taken = true;
    this.swap('pdf', VIEW);
    this.swap(OLD, VIEW);
  }

  // ---- a link that leads nowhere -------------------------------------------------------------------

  /** Your last click or key: where a link you follow stands. */
  private pressed: Event | null = null;
  private row: { close(): void } | null = null;
  /** The literature note a note comes from: itself, or the one its `source` or `related` leads to, a chapter's note between them or not. */
  literature(note: TFile): TFile | null { return this.chapters.literature(note); }
  /** A link in a reading note that asks for a note there is not. Null: it is Obsidian's. */
  private asked(link: string, source: string): { link: string; name: string; note: TFile; from: TFile; /** The place of the link in the note, if it is known. */ at?: number; /** The link stands in the heading of a chapter. */ chapter?: NonNullable<ReturnType<typeof chapterLinked>> } | null {
    const name = asksFor(link), note = name && this.maker.kinds().length ? this.app.vault.getFileByPath(source) : null;
    if (!name || note?.extension !== 'md') return null;
    const there = this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link), source);
    // An empty note is what Obsidian makes of such a link. Only for a chapter is it asked for again.
    if (there && (there.extension !== 'md' || there.stat.size > 0)) return null;
    const from = this.literature(note), chapter = from === note ? chapterLinked((this.app.metadataCache.getFileCache(note)?.headings ?? []).filter((h) => h.level === 2).map((h) => h.heading), name) : null;
    return from && (!there || chapter) ? { link, name, note, from, ...(chapter ? { chapter } : {}) } : null;
  }
  /** `then`: you asked for the note to open, as with Cmd. */
  private offer(q: NonNullable<ReturnType<LiteratureReaderPlugin['asked']>>, at: Pick<DOMRect, 'left' | 'top' | 'bottom'>, into: HTMLElement, then?: (note: TFile) => void): void {
    this.row?.close();
    // At the heading of a chapter that kind comes first.
    const kinds = this.maker.kinds(), first = q.chapter && [...kinds, ...DEFAULT_KINDS].find((k) => k.id === 'chapter');
    this.row = openRow({ at, into, name: q.chapter?.title ?? q.name, kinds: first ? [first, ...kinds.filter((k) => k.id !== first.id)].slice(0, MOST_KINDS) : kinds, onKind: (k) => void this.makeFor(q, k).then((note) => { if (note) then?.(note); }), onClose: () => { this.row = null; } });
  }
  /** The note a link asks for. You stay where you are; the link in your note changes only if it would not lead there. */
  private async makeFor({ link, name, note, from, at, chapter }: NonNullable<ReturnType<LiteratureReaderPlugin['asked']>>, kind: Kind): Promise<TFile | null> {
    let made: TFile | null = null;
    try {
      const m = await this.chapters.linked({ link, note, from, at }, kind,
        (source) => (kind.id === 'chapter' ? this.maker.make(kind, chapter?.title ?? name, from, { file: name, ...(chapter?.number != null ? { part: { chapter: chapter.number } } : {}) }) : this.fromLink(kind, name, from, source)),
        (to) => { made = to; return this.pointAt(note, link, to); });
      made = m.note;
      if (m.pointed && !m.made) new Notice(`There is a note already: ${made.basename}. The link leads there now.`);
    } catch (e) {
      console.error('Literature Reader', e);
      new Notice(made ? `${made.basename} is there, but the link in ${plain(note)} could not be changed.` : `The note ${name} could not be made: ${(e as Error).message}`, 10000);
    }
    return made;
  }
  /** False: the link leads there as it is. */
  private async pointAt(note: TFile, link: string, to: TFile): Promise<boolean> {
    const there = this.app.metadataCache;
    if (leadsTo(link, to.path) || there.getFirstLinkpathDest(getLinkpath(link), note.path) === to) return false;
    await this.writer.edit(note, (t) => pointTo(t, link, there.fileToLinktext(to, note.path, true)));
    return true;
  }
  async makeAt(link: string, name: string, note: TFile, from: TFile, kind: Kind): Promise<TFile> {
    return (await this.chapters.linked({ link, note, from }, kind, (source) => this.fromLink(kind, name, from, source), (to) => this.pointAt(note, link, to))).note;
  }
  /** A book called by its abbreviation gets its title, and the abbreviation as an alias. */
  private fromLink(kind: Kind, name: string, from: TFile, source?: string): ReturnType<Maker['make']> {
    const known = kind.id === 'book' ? Object.entries(this.shortsOf(from)).find(([short, title]) => short === name || sameName(title, name)) : undefined;
    return known ? this.maker.make(kind, known[1], from, { aliases: [known[0]] }) : this.maker.make(kind, name, from, source ? { source } : {});
  }
  /** The abbreviations of a literature note's PDF, as far as you have met them. */
  private shortsOf(note: TFile): Record<string, string> {
    const pdf = this.data.short && this.pairs.pdfOf(note), key = pdf && Object.entries(this.data.files ?? {}).find(([, r]) => r.file === pdf.path)?.[0];
    return key ? this.data.short![key] ?? {} : {};
  }
  shorts(note: TFile): Set<string> { return new Set(Object.entries(this.shortsOf(note)).flat()); }

  // ---- a text quoted in a book ---------------------------------------------------------------------

  source(v: ReaderView, picked: Picked): void { void this.newSource(v, picked); }
  /** What the passage needs is taken now: its page may leave the screen while you type. Null: no window. */
  async newSource(v: ReaderView, picked: Picked): Promise<SourceWindow | null> {
    const pdf = v.file, doc = v.doc, key = v.fingerprint;
    if (picked.kind !== 'text' || !pdf || !doc) return null;
    const reference = v.margin(picked), { quote } = v.quoteOf(picked, v.itemsOf(picked), doc, 'none'), rects = boxes(doc, picked), at0 = heardAt(doc, picked.parts);
    rects.catch(() => {});
    try {
      const own = await this.adding.noteFor(pdf), link = (f: TFile): string => this.app.metadataCache.fileToLinktext(f, '', true), known = (): Record<string, string> => this.data.short?.[key] ?? {};
      const author = this.maker.origin(own).authors[0] ?? '', translation = author.replace(/^\[\[|\]\]$/g, '').split('|').pop()!, title = (t: string): string => this.book(t)?.basename ?? t;
      const template = this.prefs().quoted && templateOf(this.app, this.prefs().quoted), form = template ? await this.app.vault.cachedRead(template) : null;
      const text = (o: { title: string; ref: Reference; translation?: string }, callout = '', name = title(o.title)): ReturnType<typeof sourceNote> => sourceNote({ ...o, ...(o.translation && o.translation === translation ? { translation: author } : {}), book: name, source: link(own), date: today() }, callout, form);
      const w = new SourceWindow(this.app, {
        reference, translation,
        spell: async (short) => known()[short] ?? spellOut(short, await doc.words())[0] ?? null,
        book: (t) => this.book(t)?.basename ?? null,
        note: (t, ref) => { const there = this.sourceOf(t, ref); return { file: there?.basename ?? text({ title: t, ref }).file, there: !!there }; },
        save: async (o) => {
          const short = o.ref.short !== o.title && o.ref.short;
          if (short) { this.data.short = { ...this.data.short, [key]: { ...known(), [short]: o.title } }; this.save(); }
          let note = this.sourceOf(o.title, o.ref);
          if (!note) {
            const color = this.data.color ?? inUse(this.prefs().colors)[0]?.id ?? '', label = whereIn(o.ref);
            const callout = this.writer.callout(own, pdf, { color, concepts: [], quote, label, links: linksTo(at0, await rects, color) }), book = [...this.maker.kinds(), ...DEFAULT_KINDS].find((k) => k.id === 'book')!, at = [...this.maker.kinds(), ...DEFAULT_KINDS].find((k) => k.id === 'concept')!.folder;
            const made = text(o, callout), path = normalizePath(join(at, `${made.file}.md`));
            if (await this.app.vault.adapter.exists(path)) throw new Error(`There is another note called ${made.file} already.`);
            const { note: of } = await this.maker.make(book, o.title, own, short ? { aliases: [short] } : {});
            if (at && !await this.app.vault.adapter.exists(normalizePath(at))) await this.app.vault.createFolder(normalizePath(at));
            // The book's note may be called a little differently from its title.
            note = await this.app.vault.create(path, text(o, callout, of.basename).text);
            this.stays(pdf, note);
          }
          await this.pairs.show(v.leaf, note);
        },
      });
      w.open();
      return w;
    } catch (e) {
      if (!(e instanceof Unanswered)) { console.error('Literature Reader', e); new Notice(`The source could not be noted: ${(e as Error).message}`, 10000); }
      return null;
    }
  }
  /** The note of a text; its file may lack signs that its title has. */
  private book(title: string): TFile | null { return this.maker.exists(title) ?? this.maker.exists(fileName(title, 'as typed')); }
  /** The note there is for these verses, whatever it is called. */
  private sourceOf(title: string, ref: Reference): TFile | null {
    const cache = this.app.metadataCache, book = this.book(title), verses = (v: unknown): string => String(v ?? '').replace(/\s*[–—-]\s*/g, '-').trim(), want = verses(ref.to ? `${ref.from}-${ref.to}` : ref.from), chapter = (v: unknown): string => String(chapterOf(String(v ?? '').trim()));
    return this.app.vault.getMarkdownFiles().find((f) => {
      const p = cache.getFileCache(f)?.frontmatter;
      if (p?.book === undefined || chapter(p.chapter) !== chapter(ref.chapter) || verses(p.verses) !== want) return false;
      const to = getLinkpath(String([p.book].flat()[0] ?? '').replace(/^\[\[|\]\]$/g, ''));
      return sameName(to.split('/').pop()!, title) || (!!book && cache.getFirstLinkpathDest(to, f.path) === book);
    }) ?? null;
  }

  bookHere(): TFile | null {
    const v = this.app.workspace.getActiveViewOfType(ReaderView), f = v ? null : this.app.workspace.getActiveFile();
    return v?.file ? this.pairs.noteOf(v.file) : f?.extension === 'md' ? this.literature(f) : null;
  }
  /** The command: the link at the cursor. */
  makeHere(checking: boolean): boolean {
    const f = Platform.isMobile ? null : this.app.workspace.getActiveFile(), v = f?.extension === 'md' ? this.writer.view(f) : null, at = v?.getMode() === 'source' ? linkAt(v.editor.getValue(), v.editor.posToOffset(v.editor.getCursor())) : null;
    const q = at && this.asked(at.link, f!.path);
    if (q && !checking) this.offer({ ...q, at: at.from }, cursorOf(v!, at.from), v!.contentEl.ownerDocument.body);
    return !!q;
  }

  /** A click on a link to a PDF in a note would put the PDF in the note's place. It opens beside it instead. One that leads nowhere offers the kinds of note instead of an empty file. */
  private following = false;
  follow(): void {
    if (this.following || Platform.isMobile) return;
    this.following = true;
    let off = false;
    const ws = this.app.workspace, held: { openLinkText: typeof ws.openLinkText } = ws, before = held.openLinkText, pairs = this.pairs, on = (link: string, source: string): boolean => !!this.reads(pairs.target(link, source));
    const nowhere = (link: string, source: string, then?: (note: TFile) => void): boolean => {
      const q = this.asked(link, source);
      if (!q || (then && !q.chapter)) return false;
      const el = this.pressed?.type === 'pointerdown' ? this.pressed.target as HTMLElement | null : null, v = el ? null : this.writer.view(q.note);
      if (el) this.offer({ ...q, at: offsetOf(this.writer.view(q.note), el) }, placeOf(el, this.pressed as PointerEvent), el.ownerDocument.body, then);
      else if (v?.getMode() === 'source') this.offer({ ...q, at: v.editor.posToOffset(v.editor.getCursor()) }, cursorOf(v, v.editor.posToOffset(v.editor.getCursor())), v.contentEl.ownerDocument.body, then);
      else return false;
      return true;
    };
    const mine: typeof before = async function (this: unknown, link, source, newLeaf, state) {
      // With Cmd Obsidian goes on as always. At the heading of a chapter the note is made first, and then opens: an empty file is not what you asked for.
      if (!off && nowhere(link, source, newLeaf ? (note) => { void before.call(ws, note.path, source, newLeaf, state); } : undefined)) return;
      const leaf = ws.getMostRecentLeaf();
      if (!newLeaf && leaf?.view.getViewType() === 'markdown' && on(link, source) && await pairs.follow(link, source, leaf)) return;
      return before.call(ws, link, source, newLeaf, state);
    };
    ws.openLinkText = mine;
    // Another plugin may have put itself on top since; then this one stays below, and lets everything through.
    this.register(() => { off = true; this.row?.close(); if (ws.openLinkText === mine) ws.openLinkText = before; });
  }

  giveBack(): void {
    if (!this.taken) return;
    // After Obsidian has taken this plugin's view away; changed before that, the tab ends up empty.
    window.setTimeout(() => this.swap(VIEW, 'pdf'));
    this.registry().unregisterExtensions(['pdf']);
    this.registry().registerExtensions(['pdf'], 'pdf');
    this.taken = false;
  }

  /** Tabs that are open already show the same PDF in the other viewer. */
  private swap(from: string, to: string): void {
    this.quiet = true;
    void Promise.all(this.app.workspace.getLeavesOfType(from).map((leaf) => leaf.setViewState({ ...leaf.getViewState(), type: to }))).finally(() => { this.quiet = false; });
  }

  private registry(): { registerExtensions(e: string[], type: string): void; unregisterExtensions(e: string[]): void } {
    return (this.app as unknown as { viewRegistry: ReturnType<LiteratureReaderPlugin['registry']> }).viewRegistry;
  }
}

/** The line of a link you clicked on: one over two lines has two. */
function placeOf(el: HTMLElement, e: PointerEvent): Pick<DOMRect, 'left' | 'top' | 'bottom'> {
  const link = el.closest<HTMLElement>('a, .cm-hmd-internal-link, .cm-underline, .multi-select-pill, .metadata-link'), box = link && Array.from(link.getClientRects()).find((r) => r.top <= e.clientY && e.clientY <= r.bottom);
  // Pressed without a pointer, as a screen reader does, there is no place on a line.
  return box ?? (link && !e.clientX && !e.clientY ? link.getBoundingClientRect() : null) ?? { left: e.clientX, top: e.clientY - 10, bottom: e.clientY + 10 };
}
/** Where in the text of an open note something stands that you clicked on; not known in reading view and in the properties. */
function offsetOf(v: MarkdownView | null, el: HTMLElement): number | undefined {
  const cm = (v?.editor as unknown as { cm?: { posAtDOM?(el: Node): number } } | undefined)?.cm;
  try { return v?.getMode() === 'source' && el.closest('.cm-content') && v.contentEl.contains(el) ? cm?.posAtDOM?.(el) : undefined; } catch { return undefined; }
}
/** A place in the text of an open note; Obsidian keeps CodeMirror's view at `editor.cm`. */
function cursorOf(v: MarkdownView, at: number): Pick<DOMRect, 'left' | 'top' | 'bottom'> {
  const cm = (v.editor as unknown as { cm?: { coordsAtPos(pos: number): Pick<DOMRect, 'left' | 'top' | 'bottom'> | null } }).cm;
  return cm?.coordsAtPos(at) ?? v.contentEl.getBoundingClientRect();
}

/** Pages without text that nobody has read. */
/** What the theme gives a variable in this window; '' for nothing. */
const themeSays = (d: Document, name: string): string => (d.body && d.defaultView?.getComputedStyle?.(d.body).getPropertyValue(name).trim()) || '';
const unread = (doc: Opened): number[] => [...doc.bare].filter((p) => !doc.known(p)).sort((a, b) => a - b);
/** A passage on a scan is kept as a box, since other viewers find no text there to count in. */
async function boxes(doc: Opened, picked: Picked & { kind: 'text' }): Promise<(Rect | undefined)[]> {
  return Promise.all(picked.parts.map(async (p) => {
    if (!doc.scanned(p.page)) return undefined;
    const r = rows(scanWords(await doc.items(p.page), await doc.size(p.page)), p.range);
    return r.length ? doc.rect(p.page, around(r)) : undefined;
  }));
}

/** The chapters it names; a recording has none. */
const chaptersOf = (doc: Opened | null | undefined): Doc['outline'] => (doc && !doc.timed ? doc.outline : []);
/** The pages of a passage, and where on them. */
const partsOf = (p: Picked): { page: number; range?: Span }[] => (p.kind === 'text' ? p.parts : [{ page: p.page }]);
/** `rects`: the box of each part that is kept as one. */
const linksTo = (parts: { page: number; range?: Span }[], rects?: (Rect | undefined)[], color?: string): PdfLink[] => parts.map((p, i) => ({ path: '', page: p.page, ...(rects?.[i] ? { rect: rects[i] } : p.range ? { range: p.range } : {}), ...(color ? { color } : {}) }));
/** From where it begins to where it ends: in a book without pages a printed page may end inside a paragraph. */
/** Places as a link counts them: of a recording, in the letters that were heard, whatever has been corrected since. */
const heardAt = (doc: Opened, parts: { page: number; range?: Span }[]): { page: number; range?: Span }[] => parts.map((p) => (p.range && doc.toLink ? { ...p, range: doc.toLink(p.page, p.range) } : p));
const labelOf = (parts: { page: number; range?: Span }[], of: (page: number, at?: Spot) => Printed): string => span(parts.flatMap((p) => (p.range ? [p.range.from, p.range.to] : [undefined]).map((at) => locator(of(p.page, at), p.page))));
const plain = (note: TFile): string => note.name.replace(/\.md$/, '');
/** `p 12` and `p 13` together are `p 12–13`. */
function span(labels: string[]): string {
  const of = [...new Set(labels)], last = of.at(-1)!;
  if (of.length < 2) return of[0];
  const kind = /^.*\s/.exec(of[0])?.[0] ?? '';
  return last.startsWith(kind) ? `${of[0]}–${last.slice(kind.length)}` : `${of[0]}–${last}`;
}

/** Tags as links. A new one is called what a file can be called, until its note says otherwise. */
const linkFor = (t: Tag): string => fileName(t.name, t.isNew === 'concept' ? 'hyphens' : 'as typed');
function linksOf(tags: Tag[]): { concepts: string[]; fresh?: Waiting['fresh'] } {
  const fresh: NonNullable<Waiting['fresh']> = {}, concepts = tags.map((t) => {
    if (!t.isNew) return t.name;
    const link = linkFor(t);
    fresh[link] = { kind: t.isNew, title: t.name };
    return link;
  });
  return { concepts: [...new Set(concepts)], ...(Object.keys(fresh).length ? { fresh } : {}) };
}
