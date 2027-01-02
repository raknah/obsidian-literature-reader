/**
 * Adding a work: a PDF (design 4.3), or one without (references.md). The order makes a crash harmless: check the file, copy it, open it, look up, move it to
 * its name, make the note. Whatever stops in between, the PDF is in the vault and is asked about when it is next opened.
 */
import { ItemView, Notice, Platform, type App, type TFile, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import { fits, identifiers, rank, searchWords, titleOf } from '../core/pdf-identify.ts';
import { isEpub, isTape, keyFor, kindFor, SOURCE } from '../core/pdf-link.ts';
import { inOrder, ordered, SOUND, titleFrom, titleOfAll } from '../core/tape.ts';
import { named, heard, videoIn, type Video } from '../core/youtube.ts';
import { orderOf, type Tapes } from './tapes.ts';
import { TapeWindow, type Guess } from './tape-window.ts';
import { mentions, notesFor, noteWith, withPdf } from '../core/pdf-pair.ts';
import { isPhoto } from '../core/pdf-ink.ts';
import { change, coverPage, cslOf, fromEpub, keyed, oneBook, sameBook, spoken, typed, yearOf, type Csl } from '../core/reference.ts';
import { nearest, words } from '../core/article.ts';
import { speakers, type Person } from '../core/people.ts';
import { DocError, type Source } from './engine.ts';
import { Book, openSource } from './epub-engine.ts';
import { ReferenceForm } from './form.ts';
import { clean, join, soon, workOf, type Library, type Work } from './library.ts';
import type { Pairs } from './pair.ts';
import { otherwise, peopleIn, sayName } from './people.ts';
import { ReaderView, VIEWS } from './view.ts';
import { choose, looking, openWhich, type WhichOptions } from './which.ts';
import { AddWindow, FindWindow, QuestionWindow } from './window.ts';
import type { NoteWriter } from './write.ts';

export const WHICH = 'literature-reader-which';

/** What a PDF says about itself: numbers, words to search with, a title for the note, the text of the first pages. `own`: the record an EPUB carries. */
interface Facts { ids: string[]; words: string; title: string; pages: string[]; own: Csl | null }

/** A PDF from outside the vault that can be read. `twin`: the same file is in the vault already. */
export interface Ready { name: string; data: ArrayBuffer; facts: Facts; twin: TFile | null }

/** What draws a question: a tab beside the PDF, or on a phone a window. */
type Question = WhichView | QuestionWindow;

/** How long the catalogues may take over a book that says itself what it is. */
const BRIEFLY = 5000;

const SEVERAL = 'Several files at once can only be the parts of one recording. Add books and papers one at a time.';

/** You have not said yet which note it is, or the PDF still has a name no link can have. Your marks wait. */
export class Unanswered extends Error {}

export class Adding {
  private app: App;
  private pairs: Pairs;
  private writer: NoteWriter;
  private lib: Library;
  private facts = new Map<TFile, Promise<Facts>>();
  /** One note per PDF: whatever wants to make it waits for the one before, and takes that one's note. */
  private making = new Map<TFile, Promise<TFile | null>>();
  /** PDFs whose reference is being looked up. */
  private looking = new Set<TFile>();
  /** Opens the form; its answer goes to `save`. */
  form: (heading: string, csl: Csl, save: (csl: Csl) => Promise<unknown>) => void;
  /** Opens the search for a cited key, and gives back what closes it. */
  seek: (heading: string, o: WhichOptions) => () => void;
  /** Keeps `pairs.chosen`. */
  save: () => void = () => {};
  /** What a mark waits for, and the PDFs whose question you closed instead of answering. */
  private open = new Map<TFile, { done: Promise<void>; ok(): void; no(e: Error): void }>();
  private refused = new Set<TFile>();

  constructor(app: App, pairs: Pairs, writer: NoteWriter, lib: Library) { this.app = app; this.pairs = pairs; this.writer = writer; this.lib = lib; this.form = (heading, csl, save) => { new ReferenceForm(app, heading, csl, save, this.people()).open(); }; this.seek = (heading, o) => { const w = new FindWindow(app, heading, o); w.open(); return () => w.close(); }; }

  /** The ribbon button: a work by its title or number, or a PDF. */
  window(): void {
    const fail = (e: unknown): void => { console.error('Literature Reader', e); new Notice(`The note could not be made: ${(e as Error).message}`, 10000); };
    new AddWindow(this.app, {
      notes: (q) => notesFor(q, this.own(() => true)).map((n) => ({ path: n.path, name: n.name })), search: (q, show) => this.lib.search(q, show),
      onPdf: () => this.pick(), onDrop: (files) => { this.addFiles(files).catch(fail); }, onVideo: (v) => { this.video(v); }, onNote: (path, pdf) => { const n = this.file(path)!; (pdf ? this.attach(n, pdf) : this.show(n)).catch(fail); }, onWork: (w, pdf) => this.addWork(w, pdf).then(() => {}, fail),
      onHand: (pdf) => this.form('New reference', { type: 'book', title: '', author: [] }, (csl) => this.addWork(workOf(csl), pdf)),
      fromDisk: (then) => this.fromDisk((all) => then(all[0])), ready: (f) => this.ready(f),
    }).open();
  }
  /** A work: the note you have, or a new one with its cover; with the PDF you gave along, or without one. */
  async addWork(chosen: Work, pdf: Ready | null = null): Promise<TFile> {
    const w = await this.lib.full(chosen), there = this.noteOfWork(w);
    if (there && pdf) { await this.attach(there, pdf); return there; }
    if (pdf && !this.taken(pdf, null)) {
      const key = this.key(w.key), file = await this.keep(pdf, this.lib.fileFor(w, key)), note = await this.lib.create(w, key, file, await this.cover(w, file));
      this.pairs.told.set(file, note);
      await this.together(note, file, w.title, pdf);
      this.askWho(note, w);
      return note;
    }
    if (there) { new Notice('You have this one already.'); await this.show(there); return there; }
    const note = await this.lib.create(w, this.key(w.key), null, await this.cover(w));
    await this.show(note);
    this.askWho(note, w);
    return note;
  }
  /** The PDF of a note that has none: the button above the note, the command, or the window. */
  async attach(note: TFile, pdf: Ready): Promise<void> {
    if (this.attaching.has(note)) return;
    this.attaching.add(note);
    try {
      const has = this.pairs.pdfOf(note);
      if (has) { new Notice(`${plain(note)} already has its ${kind(has.path)}. Nothing was added.`, 10000); await this.show(note); return; }
      if (this.taken(pdf, note)) return;
      // Asked before anything is copied: something may stand in `pdf` that leads nowhere.
      if (!withPdf(this.writer.view(note)?.editor.getValue() ?? await this.app.vault.read(note), pdf.name)) { new Notice(`The property ${keyFor(pdf.name)} of ${plain(note)} is not empty, but its file is not in the vault. Clear it first. Nothing was added.`, 10000); await this.show(note); return; }
      const says = this.saysOf(note), key = clean(says?.id ?? '') || this.idOf(note) || plain(note).replace(/^@/, ''), w = says && workOf(says);
      const file = await this.keep(pdf, this.lib.fileFor(w, key));
      if (await this.link(file, note)) { await this.whole(note, file, pdf.facts.own ? workOf(pdf.facts.own) : w); await this.together(note, file, this.titled(note), pdf); }
    } finally { this.attaching.delete(note); }
  }
  private attaching = new Set<TFile>();
  /** From the Mac's window straight to a note. */
  pickFor(note: TFile): void {
    this.fromDisk((all) => { const f = all[0]; if (all.every((x) => SOUND.test(x.name))) { this.tape(all, note); return; } if (all.length > 1) { new Notice(SEVERAL, 10000); return; } this.ready(f).then((r) => (r ? this.attach(note, r) : undefined)).catch((e) => { console.error('Literature Reader', e); new Notice(`${f.name} could not be added: ${(e as Error).message}`, 10000); }); });
  }
  /** The same file is the PDF of another note. */
  private taken(pdf: Ready, note: TFile | null): boolean {
    const other = pdf.twin && (this.pairs.noteOf(pdf.twin) ?? this.pairs.claims(pdf.twin).find((n) => n !== note));
    if (other && other !== note) new Notice(`${pdf.name} is in the vault already, as the file of ${plain(other)}. It was not added a second time.`, 10000);
    return !!other && other !== note;
  }
  /** In the vault under the key of its note, `to`. One that is there already is not copied. */
  private async keep(pdf: Ready, to: string): Promise<TFile> {
    if (pdf.twin) { await this.move(pdf.twin, to); return pdf.twin; }
    await this.lib.folderFor(to.slice(0, to.lastIndexOf('/')));
    const file = await this.app.vault.createBinary(await this.lib.free(to, endOf(pdf.name)), pdf.data);
    this.facts.set(file, Promise.resolve(pdf.facts));
    return file;
  }
  /** Note and PDF side by side, so you see whether it is the right one; and you are told if its title is not on the first pages. */
  private async together(note: TFile, file: TFile, title: string, pdf: Ready): Promise<void> {
    await this.show(note);
    if (!Platform.isMobile) await this.pairs.read(file, this.pairs.showing('markdown', note)[0] ?? null);
    if (title && pdf.facts.pages.some((p) => p.trim()) && !fits(title, pdf.facts.pages)) new Notice(`${pdf.name} was added, but its first pages do not name “${title}”. If it is the wrong one, clear ${keyFor(file.path)} in the properties of the note.`, 12000);
    else if (Platform.isMobile) new Notice(`${plain(note)} has its ${kind(file.path)} now.`);
  }
  private async show(note: TFile): Promise<void> {
    const open = this.pairs.showing('markdown', note)[0], leaf = open ?? this.app.workspace.getLeaf('tab');
    if (!open) await leaf.openFile(note);
    await this.app.workspace.revealLeaf(leaf);
  }
  /** The cover of a book; of anything else there is none. A cover that does not come must not cost you the note. */
  private async cover(w: Work, pdf?: TFile, ask = true): Promise<string | null> {
    if (w.csl?.type !== 'book') return null;
    return this.lib.cover(w, pdf && (() => this.withDoc(pdf, async (d) => this.front(d, pdf))), ask).catch((e) => { console.error('Literature Reader', e); return null; });
  }
  /** What a file gives for a cover: an EPUB its own; a PDF its first page, or the title page after a first page of running text. */
  private async front(d: Source, pdf: TFile): Promise<{ data: ArrayBuffer; cover: boolean; ext?: string }> {
    if (d.cover) return { data: new ArrayBuffer(0), ...await d.cover(), cover: true };
    let n = 1, cover = await d.look!(1, isPhoto);
    if (!cover) { n = coverPage((await this.factsOf(pdf)).pages); if (n > 1) cover = await d.look!(n, isPhoto); }
    return { data: await d.picture(n, { x: 0, y: 0, w: 1, h: 1 }), cover };
  }
  /** Whom your notes know: read once for each window, and only when it is asked. */
  private people(): () => Person[] { let all: Person[] | null = null; return () => (all ??= peopleIn(this.app)); }
  /** A catalogue names an author otherwise than your notes do. It says so and changes nothing until you press it: two people may have such names. */
  private askWho(note: TFile, w: Work): void {
    const all = otherwise(w.authors, peopleIn(this.app)).slice(0, 3);
    if (!all.length) return;
    const shut = new Notice(createFragment((f) => {
      for (const x of all) sayName(f.createDiv(), `${x.said} may be ${x.name} in your notes.`, `Use ${x.name}`, () => { shut.hide(); this.renameAuthor(note, x.said, x.name).catch((e) => { console.error('Literature Reader', e); new Notice(`The name was not changed: ${(e as Error).message}`, 10000); }); });
    }), 20000);
  }
  /** One author of a note gets the name that your notes have for them, in the property and in the citation. */
  async renameAuthor(note: TFile, from: string, to: string): Promise<void> {
    await this.writer.view(note)?.save();
    await this.app.fileManager.processFrontMatter(note, (p: Record<string, unknown>) => {
      const was = cslOf({ id: plain(note), ...p });
      if (was) for (const [k, v] of Object.entries(change(p, was, { ...was, author: was.author?.map((a) => (spoken(a) === from ? typed(to)[0] : a)) }))) if (v !== null || k in p) p[k] = v;
    });
  }
  /** The form for a note that is there. */
  edit(note: TFile): void {
    const props = (): Record<string, unknown> => this.app.metadataCache.getFileCache(note)?.frontmatter ?? {}, was = cslOf({ id: plain(note), ...props() });
    if (!was) { this.form('Edit the reference', { type: 'article-journal', title: String(props().title ?? ''), author: [] }, async (csl) => {
      await this.fillFrom(note, workOf(csl));
      await this.app.fileManager.processFrontMatter(note, (p: Record<string, unknown>) => { p.type = csl.type === 'book' ? ['[[books]]'] : csl.type; });
    }); return; }
    this.form('Edit the reference', was, async (csl) => {
      await this.writer.view(note)?.save();
      await this.app.fileManager.processFrontMatter(note, (p: Record<string, unknown>) => { for (const [k, v] of Object.entries(change(p, was, csl))) if (v !== null || k in p) p[k] = v; });
    });
  }

  /** A key you cite, without a note or with an empty one: you find the work, and it is filled in, or its note is made, under that key. */
  cited(key: string, note: TFile | null): void {
    const take = async (chosen: Work): Promise<void> => {
      const w = await this.lib.full(chosen), there = this.noteOfWork(w);
      if (there && there !== note) { new Notice(`${plain(there)} is the note of this work already. Cite that one instead of ${key}.`, 10000); return; }
      if (note) await this.fillFrom(note, w, key); else await this.lib.create(w, key, null, await this.cover(w));
    };
    const shut = this.seek(`Which work is ${key}?`, {
      words: words(key), now: true, notes: () => [], onNote: () => {}, search: (q, show) => this.lib.search(q, (works) => show(nearest(key, works))),
      onWork: (w) => { take(w).catch((e) => { console.error('Literature Reader', e); new Notice(`The reference could not be filled in: ${(e as Error).message}`, 10000); }).finally(() => shut()); },
      onHand: () => { shut(); if (note) this.edit(note); else this.form('New reference', { type: 'article-journal', title: '', author: [] }, (csl) => take(workOf(csl))); },
    });
  }

  pick(): void { this.fromDisk((all) => { this.addFiles(all).catch((e) => { console.error('Literature Reader', e); new Notice(`${all[0].name} could not be added: ${(e as Error).message}`, 10000); }); }); }
  /** The computer's own window, or that of the files on a phone. */
  fromDisk(then: (files: File[]) => void): void {
    const f = activeWindow.createEl('input');
    f.type = 'file'; f.multiple = true; f.accept = Platform.isAndroidApp ? 'application/pdf,application/epub+zip,audio/*' // Android drops an ending it does not know, and greys out a file whose kind is not the one it takes the ending for
      : Platform.isMobile ? '.pdf,.epub,.mp3,.m4a,.m4b,.wav,.aac,.aif,.aiff,.caf,.flac,.ogg,.opus,.amr' // at `audio/*`, as at a film, iOS first asks whether you mean a photo
      : 'application/pdf,.pdf,application/epub+zip,.epub,audio/*,.wav,.mp3,.m4a,.m4b,.aac,.aif,.aiff,.caf,.flac,.ogg,.opus,.wma,.amr,.mp4,.mov';
    // On the page while it is asked: a phone may forget one that is not.
    f.hidden = true; activeDocument.body.appendChild(f);
    for (const e of ['change', 'cancel']) f.addEventListener(e, () => f.remove());
    f.addEventListener('change', () => { const all = [...(f.files ?? [])]; if (all.length) then(all); });
    f.click();
  }

  /** Reads a file before anything is copied; null, and you are told why, if it cannot be used. */
  async ready(file: File): Promise<Ready | null> {
    if (SOUND.test(file.name)) { new Notice('A recording is added by itself: clear the field, then drop it here again.', 10000); return null; }
    const data = await file.arrayBuffer(), no = (why: string): void => { new Notice(`${file.name} ${why} Nothing was added.`, 10000); };
    const head = new TextDecoder('latin1').decode(data.slice(0, 1024)), name = head.includes('%PDF') ? 'x.pdf' : head.startsWith('PK') && isEpub(file.name) ? 'x.epub' : null;
    if (!name) { no('is not a PDF or an EPUB.'); return null; }
    let facts: Facts;
    try {
      const doc = await openSource(name, data.slice(0));
      try { facts = await this.read(doc, file.name); } finally { doc.close(); }
    } catch (e) { no(e instanceof DocError && e.kind === 'password' ? 'has a password. Save a copy without it first.' : e instanceof DocError && e.kind === 'locked' ? 'is locked by the shop it comes from, and can only be read in its app.' : 'is damaged and cannot be opened.'); return null; }
    return { name: file.name, data, facts, twin: await this.twin(data) };
  }

  // ---- recordings

  tapes: Tapes | null = null;
  /** What you gave for the last one. */
  last: { get(): { terms: string; speaker: string }; set(terms: string, speaker: string): void } = { get: () => ({ terms: '', speaker: '' }), set: () => {} };
  /** For the tests. */
  whereIs: (f: File) => string = diskPath;
  /** A recording: what it is called is asked, the rest happens by itself. `note`: the one it goes to. */
  tape(given: File | File[], note: TFile | null = null): TapeWindow | null {
    const all = inOrder([given].flat()), file = all[0];
    // A phone keeps the recording in the vault, and the Mac writes it down when it has come there.
    const far = Platform.isMobile, why = far ? null : this.tapes?.missing(), places: (string | File)[] = why ? [] : all.map((f) => (far ? f : this.whereIs(f))), lost = places.findIndex((p) => !p), has = note && this.pairs.pdfOf(note);
    if (!this.tapes || why) { new Notice(why ?? 'Recordings cannot be added here.', 12000); return null; }
    if (lost >= 0) { new Notice(`${all[lost].name} is not on a disk of this computer. Save it there first.`, 10000); return null; }
    if (has) { new Notice(`${plain(note)} already has its ${kind(has.path)}. Nothing was added.`, 10000); return null; }
    const { terms, speaker } = this.last.get(), says = all.length > 1 ? null : named(file.name), w = new TapeWindow(this.app, { files: all.map((f) => f.name), title: all.length > 1 ? titleOfAll(all.map((f) => f.name)) : says?.title || titleFrom(file.name), speaker: says?.speaker || speaker, year: says?.year ?? '', terms, whisper: this.tapes.whisper(), people: this.people(), ...(note ? { note: plain(note) } : {}), save: (o, far) => this.addTape(o.order.map((i) => places[i]), o.order.map((i) => all[i].name), o, note, far) });
    w.open();
    return w;
  }
  /** Its note and its place are there at once; the transcript comes while you do something else. */
  async addTape(given: string | File | (string | File)[], names: string | string[], o: { title: string; speaker: string; year: string; terms: string; whisper?: boolean }, note: TFile | null = null, far: (part: number) => boolean = () => true): Promise<TFile> {
    if (!this.tapes) throw new Error('Recordings cannot be added here.');
    const from = [given].flat(), called = [names].flat(), name = called[0], source = called.length > 1 ? `${name} and ${called.length - 1} more` : name;
    this.last.set(o.terms || this.last.get().terms, note ? this.last.get().speaker : o.speaker);
    const says = note && this.saysOf(note), w = says ? workOf(says) : workOf({ id: '', type: 'speech', title: o.title || (note ? plain(note) : titleFrom(name)), author: typed(speakers(o.speaker)), ...(o.year ? { issued: { 'date-parts': [[Number(o.year)]] } } : {}) } as Csl);
    const key = note ? clean(says?.id ?? '') || this.idOf(note) || plain(note).replace(/^@/, '') : this.key(w.key), to = this.lib.fileFor(w, key);
    await this.lib.folderFor(to.slice(0, to.lastIndexOf('/')));
    const at = await this.lib.free(to, '.tape'), paths: string[] = [];
    // The sound first: an order without it could not be carried out.
    const whole = from.reduce((n, f) => n + (typeof f === 'string' ? 0 : f.size), 0), copies: TFile[] = [], undo = async (): Promise<void> => { for (const c of copies) await this.app.vault.delete(c).catch(() => {}); };
    for (const [i, f] of from.entries()) {
      if (typeof f === 'string') { paths.push(f); continue; }
      const near = await this.lib.free(`${at.slice(0, -5)} as recorded${i ? ` ${i + 1}` : ''}`, `.${/\.(\w+)$/.exec(called[i])?.[1].toLowerCase() ?? 'm4a'}`), before = from.slice(0, i).reduce((n, x) => n + (x as File).size, 0);
      try {
        const copy = await this.app.vault.createBinary(near, await f.slice(0, PIECE).arrayBuffer()); copies.push(copy);
        for (let n = PIECE; n < f.size; n += PIECE) { if (!far((before + n) / whole)) throw new Error(`${called[i]} was not added.`); await this.app.vault.appendBinary(copy, await f.slice(n, n + PIECE).arrayBuffer()); }
      } catch (e) {
        // Half a recording is of no use, and it is only the copy.
        await undo();
        throw e;
      }
      paths.push(near.split('/').pop()!);
    }
    const file = await this.app.vault.create(at, ordered(source, orderOf(paths[0], 'en-US', o, paths.slice(1), called))).catch(async (e: unknown) => { await undo(); throw e; });
    let own = note;
    if (note) { if (!await this.link(file, note)) { await this.app.fileManager.trashFile(file); await undo(); throw new Error(`The property tape of ${plain(note)} is not empty.`); } } else own = await this.lib.create(w, key, file, null);
    this.pairs.told.set(file, own!);
    if (!Platform.isMobile) void this.tapes.start(file);
    await this.pairs.read(file, null);
    if (Platform.isPhone) return file;
    const leaf = this.pairs.showing(VIEWS, file)[0];
    if (leaf) await this.pairs.open(leaf, own!);
    return file;
  }

  // ---- a lecture that is only a link yet

  /** The note about a video: one that has its address as its own before one that only says it is from there. */
  noteOfVideo(id: string): TFile | null {
    const all = this.app.vault.getMarkdownFiles().filter((n) => { const p = this.app.metadataCache.getFileCache(n)?.frontmatter; return !!p && videoIn(p)?.id === id; });
    return all.find((n) => this.pairs.pdfOf(n)) ?? all.find((n) => this.idOf(n)) ?? all[0] ?? null;
  }
  /** Asks what the lecture is called, with what YouTube says as a guess. `note`: one that was shared into the vault. */
  video(v: Video, note: TFile | null = null): TapeWindow | null {
    const there = this.noteOfVideo(v.id);
    if (there && there !== note) { new Notice(note ? `${plain(there)} is the note of this lecture already.` : 'You have a note of this lecture already.'); void this.show(there); if (note || this.idOf(there) || this.pairs.pdfOf(there)) return null; }
    // One that you shared before, or has from long ago: this link makes it whole.
    note ??= there;
    const has = note && cslOf({ id: 'x', title: plain(note), ...this.app.metadataCache.getFileCache(note)?.frontmatter }), his = has?.author?.map(spoken).join(', ') ?? '';
    let channel = '';
    const guess = this.lib.video(v).then((got): Guess => {
      if (got === 'gone') return { say: 'YouTube shows no such video. It may be private or gone; you can still fill in its note by hand.' };
      channel = got.channel;
      const h = heard(got.title, got.channel);
      // Who shared it is not who speaks.
      return his && flat(his) !== flat(got.channel) ? { ...h, speaker: his } : h;
    }, (): Guess => ({ say: 'YouTube cannot be reached. Fill in the note by hand, or try again later.' }));
    const w = new TapeWindow(this.app, { files: [], title: (has?.title ?? '').replace(/ - YouTube$/, ''), speaker: his, year: String((has && yearOf(has)) ?? ''), terms: '', whisper: 'no', people: this.people(), link: { heading: note ? 'Make this a lecture note' : 'Add a lecture', guess }, save: (o) => this.addVideo(v, { ...o, channel }, note) });
    w.open();
    return w;
  }
  async addVideo(v: Video, o: { title: string; speaker: string; year: string; channel: string }, note: TFile | null = null): Promise<TFile> {
    const w = workOf({ id: '', type: 'speech', title: o.title, author: typed(speakers(o.speaker)), URL: v.url, ...(o.channel ? { publisher: o.channel } : {}), ...(o.year ? { issued: { 'date-parts': [[Number(o.year)]] } } : {}) } as Csl);
    if (!note) { const made = await this.lib.create(w, this.key(w.key), null, null); await this.show(made); return made; }
    const all = this.lib.properties(w, this.key(w.key, note), null, null, note.basename), none = (x: unknown): boolean => x === null || x === undefined || (typeof x === 'string' ? !x.trim() : Array.isArray(x) && x.every(none));
    await this.app.fileManager.processFrontMatter(note, (p: Record<string, unknown>) => {
      const was = cslOf({ id: 'x', title: 'x', ...p }), same = flat(was?.author?.map(spoken).join(' ') ?? '') === flat(o.speaker);
      // What you have just said stands; of the rest only what is empty is filled.
      for (const [k, x] of Object.entries(all)) if (k === 'title' || (k === 'year' && x) || (k === 'author(s)' && x && !same) || !(k in p) || (none(p[k]) && !none(x))) p[k] = x;
    });
    return note;
  }

  /** What you chose or dropped: one book or paper, or the files of one recording. */
  async addFiles(files: File[]): Promise<void> {
    if (files.every((f) => SOUND.test(f.name))) this.tape(files); else if (files.length > 1) new Notice(SEVERAL, 10000); else await this.addPdf(files[0]);
  }
  async addPdf(file: File): Promise<void> {
    if (SOUND.test(file.name)) { this.tape(file); return; }
    const got = await this.ready(file);
    if (!got) return;
    const { data, facts, twin } = got;
    if (twin) { new Notice(`This ${kind(twin.path)} is already in the vault.`); await this.pairs.read(twin, null); return; }
    const note = this.known(facts), has = note && this.pairs.pdfOf(note);
    if (has) { new Notice(`${plain(note)} already has its ${kind(has.path)}.`); await this.pairs.read(has, null); return; }

    const pdf = await this.copy(file.name, data);
    this.fresh.add(pdf); this.facts.set(pdf, Promise.resolve(facts));
    if (note) { if (await this.link(pdf, note)) await this.whole(note, pdf, facts.own && workOf(facts.own)); await (Platform.isMobile ? this.show(note) : this.pairs.read(pdf, null)); return; }
    const show = () => (Platform.isMobile ? this.inWindow(pdf) : this.pairs.read(pdf, null));
    // Otherwise you are asked which work it is, and nothing is sent before you search.
    if (this.lib.alone || facts.own) await this.look(pdf, show, this.lib.alone); else await show();
  }

  /** The note of a PDF that is about to get a mark. It waits for a look-up; without an answer it is made with the title only. */
  async noteFor(pdf: TFile): Promise<TFile> {
    await this.indexed();
    while (this.blocked(pdf)) await this.answer(pdf);
    return this.pairs.noteOf(pdf) ?? (await this.make(pdf, () => this.later(pdf)))!;
  }
  /** Obsidian has read the notes. Before that, a note it does not know yet would be made a second time. */
  private async indexed(): Promise<void> {
    const c = this.app.metadataCache;
    for (let n = 0; n < 150 && (c as unknown as { initialized?: boolean }).initialized !== true && !this.app.vault.getMarkdownFiles().every((f) => c.getFileCache(f)); n++) await new Promise((r) => window.setTimeout(r, 200));
  }

  /** Why nothing may be written for this PDF yet. */
  private blocked(pdf: TFile): 'name' | 'notes' | null {
    if (/[#^|[\]]/.test(this.app.metadataCache.fileToLinktext(pdf, ''))) return 'name';
    return !this.pairs.noteOf(pdf) && this.pairs.claims(pdf).length ? 'notes' : null;
  }
  /** Waits for your answer beside the PDF. */
  private answer(pdf: TFile): Promise<void> {
    const leaf = this.pairs.showing(VIEWS, pdf)[0], there = this.open.get(pdf);
    if (there) return there.done;
    if (this.refused.has(pdf)) return Promise.reject(new Unanswered());
    if (!leaf) { this.refused.add(pdf); new Notice(`Your marks in ${pdf.name} are kept. Open it to say where they go.`, 10000); return Promise.reject(new Unanswered()); }
    let ok!: () => void, no!: (e: Error) => void;
    const done = new Promise<void>((a, b) => { ok = a; no = b; });
    this.open.set(pdf, { done, ok, no });
    this.ask(leaf, pdf).catch((e: Error) => { this.open.delete(pdf); no(e); });
    return done;
  }
  private answered(pdf: TFile): void { const o = this.open.get(pdf); if (o && !this.blocked(pdf)) { this.open.delete(pdf); o.ok(); } }
  /** You mark something or open the PDF again: the question may come again. */
  again(pdf: TFile): void { this.refused.delete(pdf); }
  /** A PDF has another name; a question about its name may be answered by that. */
  renamed(pdf: TFile): void { this.answered(pdf); for (const q of this.asked(pdf)) if (!q.done) void this.draw(q); }

  /** The command: looks again, and fills in what is empty in a note that is there. */
  async find(v: { file: TFile | null; leaf: WorkspaceLeaf }): Promise<void> {
    const pdf = v.file!, note = this.pairs.noteOf(pdf);
    this.facts.delete(pdf);
    this.auto.add(pdf);
    if (!note) { await this.look(pdf, () => this.ask(v.leaf, pdf, true)); return; }
    const f = await this.factsOf(pdf), w = await this.reference(f);
    this.tried.add(f);
    if (w) await this.fill(pdf, note, w); else await this.ask(v.leaf, pdf, true);
  }

  /** A PDF without a note was opened: the question stands beside it, once. */
  async opened(leaf: WorkspaceLeaf, pdf: TFile): Promise<void> {
    if (this.looking.has(pdf) || !(leaf.view as ReaderView).state?.asked) await this.ask(leaf, pdf);
  }
  /** Questions about PDFs that are no longer open go. */
  tidy(): void {
    for (const l of this.app.workspace.getLeavesOfType(WHICH)) { const v = l.view as WhichView; if (v.pdf && !this.pairs.showing(VIEWS, v.pdf).length) { v.done = true; l.detach(); } }
  }
  /** You closed the question yourself: it is not put again. */
  closed(pdf: TFile): void {
    const o = this.open.get(pdf);
    if (o) {
      this.open.delete(pdf); this.refused.add(pdf);
      new Notice(this.blocked(pdf) === 'name' ? 'Your marks are kept until this file has another name.' : 'Your marks are kept until you say which note they go to.', 10000);
      o.no(new Unanswered());
    }
    for (const l of this.pairs.showing(VIEWS, pdf)) { const s = (l.view as ReaderView).state; if (s) s.asked = true; }
  }

  /** A note came from elsewhere: it takes the place of the question. */
  async noticed(): Promise<void> {
    for (const l of this.app.workspace.getLeavesOfType(WHICH)) {
      const pdf = (l.view as WhichView).pdf, note = pdf && !this.making.has(pdf) && !(l.view as WhichView).filling ? this.pairs.noteOf(pdf) : null;
      if (pdf && note && !this.blocked(pdf)) await this.beside(pdf, note);
    }
  }

  /** Draws the question, or that the reference is being found. */
  async draw(v: Question): Promise<void> {
    const pdf = v.pdf!, note = this.pairs.noteOf(pdf);
    v.stop?.();
    v.filling = !!note;
    if (this.looking.has(pdf)) { looking(v.contentEl); return; }
    const why = this.blocked(pdf), fail = (e: unknown): void => { console.error('Literature Reader', e); new Notice(`This did not work: ${(e as Error).message}`, 10000); };
    v.title = why === 'name' ? `This ${kind(pdf.path)} needs another name` : why ? 'Which note is it?' : 'Which work is this?';
    if (v instanceof WhichView) (v.leaf as unknown as { updateHeader?(): void }).updateHeader?.();
    if (why === 'name') {
      const to = `${clean(pdf.name.replace(SOURCE, '')) || 'Untitled'}${endOf(pdf.name)}`;
      choose(v.contentEl, v.title, to === pdf.name ? 'Obsidian cannot link into a folder with # ^ [ ] or | in its name. Rename the folder first.' : 'Obsidian cannot link to a name with # ^ [ ] or | in it.', to === pdf.name ? [] : [{ name: 'Rename', small: to, take: () => { this.rename(pdf, to).catch(fail); } }]);
      return;
    }
    if (why === 'notes') {
      choose(v.contentEl, v.title, 'These notes all name this PDF. Your marks go to the one you choose.', this.pairs.claims(pdf).map((n) => ({ name: plain(n), small: n.path, take: () => { this.pairs.chosen[pdf.path] = n.path; this.save(); this.beside(pdf, n).catch(fail); } })));
      return;
    }
    const facts = await this.factsOf(pdf);
    if (v.pdf !== pdf || v.done) return;
    const own = this.own((r) => !r.pdf);
    const go = (job: () => Promise<unknown>): void => { job().catch((e) => { console.error('Literature Reader', e); new Notice(`The note could not be made: ${(e as Error).message}`, 10000); void this.draw(v); }); };
    v.stop = openWhich(v.contentEl, {
      words: facts.words, now: this.auto.has(pdf), notes: (q) => (note ? [] : notesFor(q, own)), search: (q, show) => this.search(q, facts, pdf.name, show),
      onWork: (w) => go(() => (note ? this.fill(pdf, note, w) : this.make(pdf, () => this.use(pdf, w)))),
      onNote: (path) => go(async () => {
        const n = this.file(path)!;
        if (!await this.make(pdf, async () => { if (!await this.link(pdf, n)) return null; await this.beside(pdf, n); return n; })) await this.draw(v);
      }),
      onHand: note ? undefined : () => this.form('New reference', { type: isEpub(pdf.path) || facts.pages.length >= 12 ? 'book' : 'article-journal', title: facts.title, author: typed('') }, (csl) => this.make(pdf, () => this.use(pdf, workOf(csl)))),
      onLater: note ? undefined : () => go(() => this.make(pdf, () => this.later(pdf))),
    });
  }

  /** Your notes, with what words are looked for in. */
  private own(which: (r: { pdf: string | null }) => boolean): { path: string; kinds: string[]; text: string; name: string }[] {
    return this.pairs.refs().filter(which).map((r) => {
      const p = this.app.metadataCache.getFileCache(this.file(r.path)!)?.frontmatter ?? {};
      return { path: r.path, kinds: r.kinds, text: [p.title, p['author(s)'], p.author].flat().map((x: unknown) => (typeof x === 'string' ? x : '')).join(' '), name: String(p.title ?? '') || plain(r) };
    });
  }

  // ---- finding

  private factsOf(pdf: TFile): Promise<Facts> {
    let f = this.facts.get(pdf);
    if (!f) {
      f = this.withDoc(pdf, (d) => this.read(d, pdf.name));
      f.catch(() => this.facts.delete(pdf));
      this.facts.set(pdf, f);
    }
    return f;
  }
  /** The open PDF of a file, or one opened for this. */
  private async withDoc<T>(pdf: TFile, run: (d: Source) => Promise<T>): Promise<T> {
    const open = this.pairs.showing(VIEWS, pdf).map((l) => (l.view as ReaderView).doc).find((d) => d);
    if (open) return run(open);
    const doc = await openSource(pdf.name, await this.app.vault.readBinary(pdf));
    try { return await run(doc); } finally { doc.close(); }
  }
  private async read(doc: Source, file: string): Promise<Facts> {
    const pages = await Promise.all(Array.from({ length: Math.min(12, doc.pages) }, (_, i) => doc.items(i + 1).then((t) => t.map((x) => x.str + (x.hasEOL ? '\n' : '')).join(''), () => '')));
    const own = doc instanceof Book ? fromEpub(doc.about) : null, o = { file: own?.title ?? file, ...doc.meta, firstPage: pages[0] ?? '' };
    // What it says of itself stands above its first page: a cover is often only a picture.
    if (own) pages[0] = `${doc.meta.title}\n${pages[0] ?? ''}`;
    return { ids: [...new Set([...(own?.ISBN ? [own.ISBN] : []), ...identifiers(pages)])], words: own ? searchWords({ file: '', title: doc.meta.title, author: own.author!.map((a) => a.family ?? a.literal).join(', '), firstPage: '' }) || own.title : searchWords(o), title: own?.title ?? titleOf(o), pages, own };
  }

  /** Your note of the work the PDF names itself as. A number alone is not enough: it may stand in a list of references. */
  private known(f: Facts): TFile | null {
    const title = (n: TFile): string => String(this.app.metadataCache.getFileCache(n)?.frontmatter?.title ?? '');
    const all = this.withIds(f.ids).filter((n) => title(n) && fits(title(n), f.pages));
    return all.find((n) => this.pairs.pdfOf(n)) ?? all[0] ?? null;
  }
  private withIds(ids: string[]): TFile[] { return this.pairs.refs().filter((r) => noteWith(ids, [r])).map((r) => this.file(r.path)!); }
  /** The work the file names itself as, if its title stands on the first pages. An EPUB also names other books: only one like itself counts, and without one, what it says of itself does. `ask`: the catalogues may be asked. */
  private async reference(f: Facts, ask = true): Promise<Work | null> {
    const { own } = f, ids = ask ? f.ids.slice(0, 3) : [];
    if (!own) { for (const id of ids) { const w = await soon(this.lib.lookUp(id)); if (w && fits(w.title, f.pages)) return w; } return null; }
    // It has a record already: the catalogues are asked together and may not keep you waiting.
    const found = await Promise.all(ids.map((id) => soon(this.lib.lookUp(id), BRIEFLY))), at = found.findIndex((w, i) => !!w && fits(w.title, f.pages) && (ids[i] === own.ISBN || sameBook(w.csl!, own)));
    return at < 0 ? workOf(own, own.ISBN) : workOf(oneBook(found[at]!.csl, own, '')!, ids[at]);
  }

  private async search(q: string, facts: Facts, file: string, show: (works: Work[]) => void): Promise<void> {
    const first: Work[] = [];
    // Your words unchanged, for a PDF that was in the vault already: nothing has been looked up for it yet.
    if (!identifiers([q, q])[0] && q === facts.words && !this.tried.has(facts)) { this.tried.add(facts); const w = await this.reference(facts); if (w) { first.push(w); show(first); } }
    await this.lib.search(q, (works) => show([...first, ...rank(works, file)]));
  }
  private tried = new Set<Facts>();
  /** You ran *Find the reference*, so the search goes out at once. For a file you only added, the words of its title wait for a press. */
  private auto = new Set<TFile>();
  /** Added since Obsidian started: these may be moved to their name. */
  private fresh = new Set<TFile>();

  /** The same file, whatever it is called. */
  private async twin(data: ArrayBuffer): Promise<TFile | null> {
    const a = new Uint8Array(data);
    for (const f of this.app.vault.getFiles()) {
      if (!SOURCE.test(f.path) || f.stat.size !== a.length) continue;
      const b = new Uint8Array(await this.app.vault.readBinary(f));
      if (a.length === b.length && a.every((x, i) => x === b[i])) return f;
    }
    return null;
  }

  // ---- making

  /** Looks up while the page is on screen already; `show` opens it. */
  private look(pdf: TFile, show: () => Promise<unknown>, ask = true): Promise<TFile | null> {
    this.looking.add(pdf);
    return this.make(pdf, async () => {
      let w: Work | null = null;
      try {
        const found = this.factsOf(pdf).then((f) => { this.tried.add(f); return this.reference(f, ask); });
        found.catch(() => {});
        // The note does not depend on the tab: if that fails, it is made all the same.
        await show().catch((e) => { console.error('Literature Reader', e); });
        await Promise.all([...this.asking.values()].map((p) => p.catch((e) => { console.error('Literature Reader', e); })));
        if (this.blocked(pdf)) return null;
        w = await found;
        if (w) return await this.use(pdf, w, ask);
      } catch (e) { console.error('Literature Reader', e); } finally { this.looking.delete(pdf); if (!w || !this.pairs.noteOf(pdf)) for (const q of this.asked(pdf)) void this.draw(q); }
      return null;
    });
  }
  private make(pdf: TFile, job: () => Promise<TFile | null>): Promise<TFile | null> {
    const run = (this.making.get(pdf) ?? Promise.resolve(null)).catch(() => null).then((n) => n ?? job());
    this.making.set(pdf, run);
    void run.catch(() => {}).then(() => { if (this.making.get(pdf) === run) this.making.delete(pdf); });
    return run;
  }

  /** The work is known: the note you have, or a new one. */
  private async use(pdf: TFile, chosen: Work, ask = true): Promise<TFile | null> {
    const was = this.app.workspace.getMostRecentLeaf() ?? null, w = ask ? await this.lib.full(chosen) : chosen, there = this.noteOfWork(w);
    if (there) { const has = this.pairs.pdfOf(there); if (has) new Notice(`${plain(there)} already has a ${kind(has.path)}. This one was left where it is.`, 10000); else { await this.move(pdf, this.lib.fileFor(w, this.idOf(there) || this.key(w.key, there))); if (await this.link(pdf, there)) await this.whole(there, pdf, w); } await this.beside(pdf, there); return there; }
    const key = this.key(w.key);
    await this.move(pdf, this.lib.fileFor(w, key));
    const note = await this.lib.create(w, key, pdf, await this.cover(w, pdf, ask));
    await this.beside(pdf, note, true, was);
    this.askWho(note, w);
    return note;
  }
  /** Title only; *Find the reference* fills in the rest. */
  private async later(pdf: TFile): Promise<TFile> { return this.bare(pdf, (await this.factsOf(pdf)).title); }

  private async bare(pdf: TFile, title: string): Promise<TFile> {
    const { folder } = this.lib, link = this.app.metadataCache.fileToLinktext(pdf, '');
    await this.lib.folderFor(folder);
    const note = await this.app.vault.create(await this.lib.free(join(folder, clean(title) || 'Untitled'), '.md'), `---\ntitle: ${JSON.stringify(title)}\n${keyFor(pdf.path)}: ${JSON.stringify(`[[${link}]]`)}\n---\n\n# [[${link}|${kindFor(pdf.path)}]]\n\n`);
    await this.beside(pdf, note, true);
    return note;
  }

  /** What is empty in the note is filled in; what you wrote stays. A note named by its title only gets its real name. */
  private async fill(pdf: TFile, note: TFile, chosen: Work): Promise<void> {
    const w = await this.lib.full(chosen), other = this.noteOfWork(w);
    if (other && other !== note) { new Notice(`${plain(other)} is the note of this work already. Nothing was changed.`, 10000); this.dismiss(pdf); return; }
    let stays = '';
    const old = plain(note), key = this.key(w.key, note);
    await this.move(pdf, this.lib.fileFor(w, key));
    await this.fillFrom(note, w, key, pdf);
    if (!old.startsWith('@') && note.parent?.path === this.lib.folder && old === clean((await this.factsOf(pdf)).title)) {
      if (await this.onCanvas(note)) stays = ' The note keeps its name, because a canvas links to it.'; else { const to = this.lib.noteFor(w, key, note); await this.lib.folderFor(to.slice(0, to.lastIndexOf('/'))); await this.app.fileManager.renameFile(note, to); }
    }
    this.dismiss(pdf);
    new Notice(`Filled in from ${w.title}.${stays}`);
  }

  /** What is empty in the properties, from a work. */
  private async fillFrom(note: TFile, w: Work, key = this.key(w.key, note), pdf: TFile | null = null, ask = true): Promise<void> {
    const old = plain(note), had = await this.lib.hasCover(note), props = this.lib.properties(w, key, pdf, had ? null : await this.cover(w, pdf ?? undefined, ask), old);
    await this.writer.view(note)?.save();
    await this.app.fileManager.processFrontMatter(note, (p: Record<string, unknown>) => {
      const empty = (v: unknown): boolean => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
      for (const [k, v] of Object.entries(props)) if (!empty(v) && (empty(p[k]) || k === 'cover' || (k === 'title' && !this.isBook(note) && clean(String(p[k])) === old))) p[k] = v;
    });
  }

  /** A book you have a note of from before gets its file: what makes it citable is filled in with it, and a cover if it has none. */
  private async whole(note: TFile, pdf: TFile, w: Work | null): Promise<void> {
    if (w && this.lib.inBooks(w) && this.isBook(note)) await this.fillFrom(note, w, this.idOf(note) || this.key(w.key, note), pdf, this.lib.alone);
  }
  private isBook(note: TFile): boolean { return !!this.lib.books && note.path.startsWith(`${this.lib.books}/`); }
  private idOf(note: TFile): string { const id = this.app.metadataCache.getFileCache(note)?.frontmatter?.id as unknown; return typeof id === 'string' ? id : ''; }
  /** What a note says of its work; a book from before gets the key it would have. */
  private saysOf(n: TFile): Csl | null { const p = this.app.metadataCache.getFileCache(n)?.frontmatter; return p ? keyed({ ...(this.isBook(n) ? { type: '[[books]]' } : {}), ...p }) : null; }

  private noteOfWork(w: Work): TFile | null {
    const all = this.withIds([w.id, w.csl?.DOI, w.csl?.ISBN].filter(Boolean).map(String));
    return all.find((n) => this.pairs.pdfOf(n)) ?? all[0] ?? this.withKey(w.key).find((n) => flat(this.titled(n)) === flat(w.title)) ?? this.bookLike(w.csl);
  }
  /** By title and author: the printed book, its EPUB and a note from before numbers have different ones or none. A later edition that has a file of its own is another book. */
  private bookLike(csl: Csl | null): TFile | null {
    if (csl?.type !== 'book') return null;
    return this.app.vault.getMarkdownFiles().find((n) => { const c = this.lib.holds(n.path) ? this.saysOf(n) : null; return !!c && sameBook(c, csl) && (!c.ISBN || Math.abs((yearOf(c) ?? 0) - (yearOf(csl) ?? 0)) < 2 || !this.pairs.pdfOf(n)); }) ?? null;
  }
  private titled(n: TFile): string { return String(this.app.metadataCache.getFileCache(n)?.frontmatter?.title ?? ''); }
  /** Notes that have this key, by name or by `id`. */
  private withKey(key: string): TFile[] { return this.app.vault.getMarkdownFiles().filter((n) => n.path === join(this.lib.folder, `@${key}.md`) || (this.lib.holds(n.path) && String(this.app.metadataCache.getFileCache(n)?.frontmatter?.id ?? '') === key)); }
  /** Two works may have the same key: the second gets a letter, as citations do. */
  private key(key: string, mine?: TFile): string {
    for (let i = 0; ; i++) { const k = key + (i ? String.fromCharCode(97 + i) : ''); if (this.withKey(k).every((n) => n === mine)) return k; }
  }

  // ---- files

  /** Writes `pdf` into a note you have, and nothing else; false if something else of your stands there. */
  private async link(pdf: TFile, note: TFile): Promise<boolean> {
    const link = this.app.metadataCache.fileToLinktext(pdf, note.path);
    const ok = this.pairs.pdfOf(note) === null && await this.writer.edit(note, (t) => withPdf(t, link));
    if (!ok) new Notice(`${plain(note)} has a file already. It was left as it is.`, 10000);
    else this.pairs.told.set(pdf, note);
    return ok;
  }
  private async copy(name: string, data: ArrayBuffer): Promise<TFile> {
    await this.lib.folderFor(this.lib.files);
    return this.app.vault.createBinary(await this.lib.free(join(this.lib.files, clean(name.replace(SOURCE, '')) || 'Untitled'), endOf(name)), data);
  }
  /** To its place and name, in a folder of its own. A PDF that you keep elsewhere stays there, and so does one on a canvas. */
  private async move(pdf: TFile, to: string): Promise<void> {
    const dir = to.slice(0, to.lastIndexOf('/')), end = endOf(pdf.name);
    if (pdf.path === `${to}${end}` || (!this.fresh.has(pdf) && !pdf.path.startsWith(`${this.lib.files}/`))) return;
    if (await this.onCanvas(pdf)) { new Notice(`${pdf.name} keeps its place and name, because a canvas uses it.`); return; }
    await this.lib.folderFor(dir);
    await this.app.fileManager.renameFile(pdf, await this.lib.free(to, end));
  }
  /** Another name for a file changes every canvas that uses it, and canvases are never written. */
  private async onCanvas(f: TFile): Promise<boolean> {
    const all = this.app.vault.getFiles().filter((c) => c.extension === 'canvas');
    return (await Promise.all(all.map((c) => this.app.vault.cachedRead(c)))).some((t) => mentions(t, f.path));
  }
  private async rename(pdf: TFile, to: string): Promise<void> {
    if (await this.onCanvas(pdf)) { new Notice('A canvas uses this file and would be changed with it. Rename the file yourself if you want that.', 10000); return; }
    await this.app.fileManager.renameFile(pdf, await this.lib.free(join(pdf.path.slice(0, -pdf.name.length - 1), to.replace(SOURCE, '')), endOf(to)));
  }
  private file(path: string): TFile | null { return this.app.vault.getFileByPath(path); }

  // ---- the tab beside the PDF

  private asking = new Map<TFile, Promise<void>>();
  /** The window about a PDF, on a phone. */
  private windows = new Map<TFile, QuestionWindow>();
  /** For the tests. */
  onWindow: (w: QuestionWindow) => void = () => {};
  private async inWindow(pdf: TFile): Promise<void> {
    if (this.windows.has(pdf)) return;
    const w = new QuestionWindow(this.app, pdf, () => {
      if (this.windows.get(pdf) === w) this.windows.delete(pdf);
      if (w.done) return;
      this.closed(pdf);
      if (!w.filling && !this.pairs.noteOf(pdf)) new Notice(`${pdf.name} is in your vault without a note. Open it and choose “Find the reference” to go on.`, 10000);
    });
    this.windows.set(pdf, w); this.onWindow(w);
    w.open();
    await this.draw(w);
  }
  private asked(pdf: TFile): Question[] { const w = this.windows.get(pdf); return [...this.questions(pdf).map((l) => l.view as WhichView), ...(w ? [w] : [])]; }
  private questions(pdf: TFile): WorkspaceLeaf[] { return this.app.workspace.getLeavesOfType(WHICH).filter((l) => (l.view as WhichView).pdf === pdf); }
  /** `own`: in a tab of its own, even if a note stands beside. */
  private ask(leaf: WorkspaceLeaf, pdf: TFile, own = false): Promise<void> {
    if (Platform.isMobile) return this.inWindow(pdf);
    if (this.asking.has(pdf)) return this.asking.get(pdf)!;
    const run = (async (): Promise<void> => {
      const there = this.questions(pdf)[0];
      if (there) { await this.app.workspace.revealLeaf(there); return; }
      const at = this.pairs.place(leaf, pdf, own);
      await at?.setViewState({ type: WHICH, state: { pdf: pdf.path }, active: own });
    })().finally(() => this.asking.delete(pdf));
    this.asking.set(pdf, run);
    return run;
  }
  private dismiss(pdf: TFile): void { const w = this.windows.get(pdf); if (w) { w.done = true; w.close(); } for (const l of this.questions(pdf)) { (l.view as WhichView).done = true; l.detach(); } }

  /**
   * The note takes the place of the question; you stay in the PDF, or in whatever other tab you have gone to (`was`).
   * `made`: its properties are open this once, the cursor below the heading.
   */
  private async beside(pdf: TFile, note: TFile, made = false, was = this.app.workspace.getMostRecentLeaf()): Promise<void> {
    const ws = this.app.workspace, leaf = this.pairs.showing(VIEWS, pdf)[0], [at, ...more] = this.questions(pdf);
    const away = !!was && was !== leaf && was.getViewState().type !== WHICH;
    this.pairs.told.set(pdf, note);
    this.answered(pdf);
    if (Platform.isMobile) { this.dismiss(pdf); await this.show(note); return; }
    for (const l of more) { (l.view as WhichView).done = true; l.detach(); }
    if (at) {
      (at.view as WhichView).done = true;
      if (this.pairs.showing('markdown', note).length) at.detach(); else await at.openFile(note, { active: false });
    }
    if (leaf) await this.pairs.open(leaf, note);
    const back = away ? was : leaf;
    if (back && !(away && ws.getMostRecentLeaf() === was)) ws.setActiveLeaf(back, { focus: true });
    const v = made ? this.writer.view(note) : null;
    if (!v || v.getMode() !== 'source') return;
    (v as unknown as { metadataEditor?: { setCollapse?(c: boolean): void } }).metadataEditor?.setCollapse?.(false);
    const lines = v.editor.getValue().split('\n'), h = lines.findIndex((l) => l.startsWith('# '));
    if (h >= 0) v.editor.setCursor({ line: Math.min(h + 2, lines.length - 1), ch: 0 });
  }
}

export class WhichView extends ItemView {
  pdf: TFile | null = null;
  /** Closed by the plugin, not by you. */
  done = false;
  /** There is a note; its empty properties are to be filled in. */
  filling = false;
  stop: (() => void) | null = null;
  private adding: Adding;
  constructor(leaf: WorkspaceLeaf, adding: Adding) { super(leaf); this.adding = adding; this.navigation = true; }
  getViewType(): string { return WHICH; }
  title = 'Which work is this?';
  getDisplayText(): string { return this.title; }
  getIcon(): string { return 'file-search'; }
  getState(): Record<string, unknown> { return { pdf: this.pdf?.path }; }
  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const f = this.app.vault.getFileByPath(String((state as { pdf?: string } | null)?.pdf ?? ''));
    await super.setState(state, result);
    if (f) { this.pdf = f; await this.adding.draw(this); }
  }
  async onClose(): Promise<void> { this.stop?.(); if (this.pdf && !this.done) this.adding.closed(this.pdf); }
}

/** Bytes that are in memory at once while a phone copies a recording into the vault: one of several hours would not fit as a whole. */
const PIECE = 8e6;
const endOf = (name: string): string => `.${keyFor(name)}`;
/** What a file is called in what you are told. */
const kind = (name: string): string => (isTape(name) ? 'recording' : kindFor(name));
/** Where a file you chose or dropped lies: Electron tells it, a browser does not. */
function diskPath(f: File): string {
  try { return (window as unknown as { require?(n: 'electron'): { webUtils?: { getPathForFile(f: File): string } } }).require?.('electron').webUtils?.getPathForFile(f) ?? (f as unknown as { path?: string }).path ?? ''; } catch { return ''; }
}
const plain = (f: { path: string }): string => f.path.split('/').pop()!.replace(/\.md$/, '');
const flat = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
