/** Complete the notes of this book: names without a note first, then the properties that are still empty, in one sitting (reading workflow, section 8). */
import { getLinkpath, Modal, Notice, type App, type TFile } from 'obsidian';
import { asWritten, called, gaps, isList, kindOf, unmade, usedBefore, valuesOf, type Gap, type Missing } from '../core/note-complete.ts';
import { sameName, type Kind, type Props } from '../core/note-make.ts';
import { aliasesOf, type Maker } from './make.ts';
import type { Chapters } from './chapters.ts';
import type { Saved } from './main.ts';
import type { NoteWriter } from './write.ts';

export interface SittingHost {
  data: Saved; maker: Maker; writer: NoteWriter; remember(): void;
  chapters: Pick<Chapters, 'of'>;
  /** The note of what you read now. */
  bookHere(): TFile | null;
  /** Makes the note a link asks for and points the link at it. */
  makeAt(link: string, name: string, note: TFile, from: TFile, kind: Kind): Promise<TFile>;
  /** The short names of the texts this book quotes. */
  shorts(note: TFile): Set<string>;
}
/** Values offered at once: each has a number key. */
const MOST = 9;
const plain = (f: TFile): string => f.basename;

export class Sitting {
  private app: App;
  private host: SittingHost;
  /** Every name and alias there is a note for; read once until a note changes. */
  private names: Set<string> | null = null;
  constructor(app: App, host: SittingHost) { this.app = app; this.host = host; }
  /** The notes have changed. */
  stale(): void { this.names = null; }

  private props(f: TFile): Props | undefined { return this.app.metadataCache.getFileCache(f)?.frontmatter; }
  private there(name: string): boolean {
    this.names ??= new Set(this.app.vault.getMarkdownFiles().flatMap((f) => [`n ${f.basename.normalize('NFC').toLowerCase()}`, ...aliasesOf(this.app, f).map((a) => `a ${a.normalize('NFC')}`)]));
    return this.names.has(`n ${name.normalize('NFC').toLowerCase()}`) || this.names.has(`a ${name.normalize('NFC')}`);
  }
  /** Links of the literature note that lead nowhere. */
  private nowhere(note: TFile): { link: string; property?: string }[] {
    const c = this.app.metadataCache.getFileCache(note), all = [...(c?.frontmatterLinks ?? []).map((l) => ({ link: l.link, property: l.key })), ...(c?.links ?? []).map((l) => ({ link: l.link }))];
    return all.filter((l) => !this.app.metadataCache.getFirstLinkpathDest(getLinkpath(l.link), note.path));
  }
  missing(note: TFile): Missing[] { return unmade(this.nowhere(note), this.host.shorts(note)).filter((m) => !this.there(m.name)); }
  /** The notes whose `source` or `related` leads to the literature note, or to the note of one of its chapters. */
  notes(note: TFile): TFile[] {
    const cache = this.app.metadataCache, links = cache.resolvedLinks, to = [note, ...this.host.chapters.of(note)];
    return this.app.vault.getMarkdownFiles().filter((f) => f !== note && to.some((t) => t !== f && links[f.path]?.[t.path]) && (cache.getFileCache(f)?.frontmatterLinks ?? []).some((l) => { const t = /^(?:source|related)(?:\.|$)/i.test(l.key) && cache.getFirstLinkpathDest(getLinkpath(l.link), f.path); return !!t && t !== f && to.includes(t); }));
  }
  /** `also`: notes made a moment ago, whose links Obsidian may not have followed yet. */
  gaps(note: TFile, also: TFile[] = []): Gap[] {
    const kinds = this.host.maker.kinds();
    return gaps([...new Set([...also, ...this.notes(note)])].flatMap((f) => { const props = this.props(f) ?? {}, kind = kindOf(kinds, f.path, props); return kind ? [{ path: f.path, kind, props }] : []; }), this.host.data.left ?? {});
  }
  /** What the top of the literature note says; null: nothing is missing. */
  lack(note: TFile): string | null {
    const names = this.missing(note).length, open = this.gaps(note).length;
    return [names ? `${names} ${names === 1 ? 'name' : 'names'} without a note` : '', open ? `${open} to complete` : ''].filter(Boolean).join(', ') || null;
  }

  /** The command. */
  here(checking: boolean): boolean {
    const note = this.host.bookHere();
    if (note && !checking) this.open(note);
    return !!note;
  }
  open(note: TFile): SittingWindow | null {
    const names = this.missing(note), open = this.gaps(note);
    if (!names.length && !open.length) { new Notice(`Nothing is missing in the notes of ${plain(note)}.`); return null; }
    const w = new SittingWindow(this.app, this, note, names, open);
    w.open();
    return w;
  }

  kinds(): Kind[] { return this.host.maker.kinds(); }
  /** Every link of this name in the literature note leads to the new note. */
  async make(note: TFile, name: string, kind: Kind): Promise<TFile> {
    const links = [...new Set(this.nowhere(note).map((l) => l.link).filter((l) => sameName(getLinkpath(l).replace(/\.md$/i, '').split('/').pop()!, name)))];
    let made: TFile | null = null;
    for (const l of links.length ? links : [name]) made = await this.host.makeAt(l, name, note, note, kind);
    // Its properties are asked for next: Obsidian reads a new note a moment later.
    for (let n = 0; n < 40 && !this.app.metadataCache.getFileCache(made!); n++) await new Promise((r) => window.setTimeout(r, 50));
    return made!;
  }
  /** What all notes have in this property. */
  used(property: string): { path: string; raw: unknown }[] {
    return this.app.vault.getMarkdownFiles().flatMap((f) => { const e = Object.entries(this.props(f) ?? {}).find(([k]) => k.toLowerCase() === property.toLowerCase()); return e ? [{ path: f.path, raw: e[1] }] : []; });
  }
  /** Only this property, and only if it holds what this window put there or nothing. */
  async write(path: string, property: string, values: string[], list: boolean, before: string[]): Promise<void> {
    const f = this.app.vault.getFileByPath(path);
    if (!f) throw new Error('The note is not there any more.');
    // What you typed there and Obsidian has not saved yet would be lost.
    await this.host.writer.view(f)?.save();
    let taken = false;
    await this.app.fileManager.processFrontMatter(f, (p: Props) => {
      const key = Object.keys(p).find((k) => k.toLowerCase() === property.toLowerCase()) ?? property, there = valuesOf(property, p[key]);
      if (there.length && there.join('\n') !== before.join('\n')) { taken = true; return; }
      p[key] = list ? values : values[0] ?? null;
    });
    if (taken) throw new Error('It has a value by now, which stays.');
  }
  leave(path: string, property: string, on: boolean): void {
    const left = this.host.data.left ??= {}, now = (left[path] ?? []).filter((p) => p !== property);
    if (on) now.push(property); else if (now.length === (left[path] ?? []).length) return;
    if (now.length) left[path] = now; else delete left[path];
    this.host.remember();
  }
  name(path: string): string { return path.split('/').pop()!.replace(/\.md$/, ''); }
}

interface Row extends Gap { values: string[]; list: boolean; why: string }

export class SittingWindow extends Modal {
  private s: Sitting;
  private note: TFile;
  private names: (Missing & { why: string })[];
  private rows: Row[] = [];
  private at = 0;
  private busy = false;
  private made: TFile[] = [];
  /** One after the other: two answers for one note never cross. */
  private writing: Promise<unknown> = Promise.resolve();
  private known = new Map<string, { path: string; raw: unknown }[]>();
  private here = new Set<string>();

  constructor(app: App, s: Sitting, note: TFile, names: Missing[], open: Gap[]) {
    super(app);
    this.s = s; this.note = note;
    // A kind you have not got would count as chosen and make nothing.
    this.names = names.map((m) => ({ ...m, kind: s.kinds().some((k) => k.id === m.kind) ? m.kind : null, why: '' }));
    this.ask(open);
  }
  onOpen(): void {
    this.modalEl.addClass('pdfr-window'); this.modalEl.addClass('pdfr-sitting'); this.contentEl.addClass('pdfr-form');
    this.modalEl.addEventListener('keydown', (e) => this.key(e));
    this.draw();
  }
  onClose(): void { this.contentEl.empty(); }

  private ask(open: Gap[]): void {
    this.here = new Set([this.note.path, ...this.s.notes(this.note).map((f) => f.path), ...this.made.map((f) => f.path)]);
    this.rows = open.map((g) => ({ ...g, values: [], list: isList(g.property, this.all(g.property).map((u) => u.raw)), why: '' }));
  }
  private all(property: string): { path: string; raw: unknown }[] {
    let u = this.known.get(property);
    if (!u) this.known.set(property, u = this.s.used(property));
    return u;
  }
  private draw(): void { this.contentEl.empty(); if (this.names.length) this.drawNames(); else this.drawRows(); }

  // ---- names without a note

  private drawNames(): void {
    const el = this.contentEl, kinds = this.s.kinds(), chosen = this.names.filter((n) => n.kind).length;
    this.setTitle('Names without a note');
    // Obsidian gives the focus to the first thing that can have it: that must not be a button, which Enter would press.
    const list = el.createDiv({ cls: 'pdfr-sit-list', attr: { tabindex: '0', 'aria-label': 'Names without a note' } });
    this.names.forEach((n, i) => {
      const r = list.createDiv({ cls: `pdfr-one${i === this.at ? ' is-at' : ''}` });
      r.createSpan({ text: n.name });
      const row = r.createDiv({ cls: 'pdfr-sit-kinds' });
      kinds.forEach((k, j) => {
        const on = n.kind === k.id, b = row.createEl('button', { cls: on ? 'is-on' : '', text: k.name, attr: { 'aria-pressed': String(on), tabindex: '-1' } });
        if (i === this.at) b.createEl('kbd', { text: String(j + 1) });
        b.addEventListener('click', () => { this.at = i; n.kind = on ? null : k.id; this.draw(); });
      });
      if (n.why) r.createEl('small', { cls: 'pdfr-sit-why', text: n.why, attr: { role: 'alert' } });
      if (i === this.at) r.scrollIntoView({ block: 'nearest' });
    });
    const foot = el.createDiv({ cls: 'pdfr-foot' });
    if (chosen) foot.createEl('button', { text: this.rows.length ? 'Go on without' : 'Close' }).addEventListener('click', () => this.on());
    foot.createEl('button', { cls: 'mod-cta', text: !chosen ? (this.rows.length ? 'Go on' : 'Close') : `Make ${chosen} ${chosen === 1 ? 'note' : 'notes'}` }).addEventListener('click', () => void this.make());
    // Drawn anew, the window has lost the keyboard.
    list.focus({ preventScroll: true });
  }
  /** The names stay names; next come the properties. */
  private on(): void { this.names = []; this.at = 0; if (this.rows.length) this.draw(); else this.close(); }
  private async make(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const failed: typeof this.names = [];
      let made = 0;
      for (const n of this.names) {
        const kind = this.s.kinds().find((k) => k.id === n.kind);
        if (!kind) continue;
        try { this.made.push(await this.s.make(this.note, n.name, kind)); made++; } catch (e) { console.error('Literature Reader', e); failed.push({ ...n, why: (e as Error).message }); }
      }
      this.known.clear();
      if (made) this.ask(this.s.gaps(this.note, this.made));
      if (failed.length) { this.names = failed; this.at = 0; this.draw(); } else this.on();
    } finally { this.busy = false; }
  }

  // ---- properties

  private drawRows(): void {
    const el = this.contentEl;
    this.setTitle('Notes to complete');
    const list = el.createDiv({ cls: 'pdfr-sit-list' });
    let about = '';
    this.rows.forEach((r, i) => {
      if (r.path !== about) { about = r.path; list.createDiv({ cls: 'pdfr-about', text: this.s.name(r.path) }); }
      const now = i === this.at, row = list.createDiv({ cls: `pdfr-ask${now ? ' is-now' : ''}` });
      row.createSpan({ text: r.property });
      const right = row.createDiv({ cls: 'pdfr-sit-value' });
      for (const v of r.values) right.createSpan({ cls: 'pdfr-sit-had', text: called(v) });
      if (now) this.drawField(right, r);
      if (r.why) row.createEl('small', { cls: 'pdfr-sit-why', text: r.why, attr: { role: 'alert' } });
      if (!now) row.addEventListener('click', () => { this.at = i; this.draw(); });
    });
    const foot = el.createDiv({ cls: 'pdfr-foot' }), here = this.rows[this.at];
    if (!here) { list.createEl('p', { cls: 'pdfr-there', text: 'That is all.' }); foot.createEl('button', { cls: 'mod-cta', text: 'Close' }).addEventListener('click', () => this.close()); return; }
    foot.createEl('button', { text: 'Close' }).addEventListener('click', () => this.close());
    if (!here.values.length) foot.createEl('button', { text: 'Leave empty' }).addEventListener('click', () => this.leave());
    foot.createEl('button', { text: 'Go on' }).addEventListener('click', () => this.next());
  }
  private drawField(el: HTMLElement, r: Row): void {
    const f = el.createEl('input', { type: 'text', attr: { 'aria-label': `${r.property} of ${this.s.name(r.path)}`, autocomplete: 'off', spellcheck: 'false' } }), box = el.createDiv({ cls: 'pdfr-sit-used' });
    let offered: string[] = [], at = -1;
    const used = this.all(r.property).flatMap((u) => valuesOf(r.property, u.raw).map((value) => ({ path: u.path, value })));
    const offer = (): void => {
      offered = usedBefore(used, this.here, f.value).filter((v) => !r.values.some((x) => sameName(called(x), called(v)))).slice(0, MOST); at = -1; list();
    };
    const list = (): void => {
      box.empty();
      offered.forEach((v, i) => {
        const b = box.createEl('button', { cls: `pdfr-value${i === at ? ' is-at' : ''}`, attr: { tabindex: '-1' } });
        b.createSpan({ text: called(v) });
        // Once you type, a number is part of what you type.
        if (!f.value) b.createEl('kbd', { text: String(i + 1) });
        b.addEventListener('click', () => this.take(r, v));
      });
    };
    const typed = (): boolean => { if (!f.value.trim()) return false; this.take(r, asWritten(r.property, f.value, used.map((u) => u.value))); return true; };
    el.addEventListener('mousedown', (e) => { if ((e.target as HTMLElement).closest('.pdfr-sit-used')) e.preventDefault(); });
    f.addEventListener('input', offer);
    f.addEventListener('keydown', (e) => {
      if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, n = /^[1-9]$/.test(e.key) && !f.value ? offered[Number(e.key) - 1] : undefined;
      if (by && offered.length) { at = at < 0 ? (by > 0 ? 0 : offered.length - 1) : (at + by + offered.length) % offered.length; list(); }
      else if (n !== undefined) this.take(r, n);
      else if (e.key === 'Enter') { if (at >= 0) this.take(r, offered[at]); else if (!typed()) this.next(); }
      else if (e.key === 'Tab' && e.shiftKey) { this.at = Math.max(0, this.at - 1); this.draw(); }
      // What you typed is not thrown away.
      else if (e.key === 'Tab') { if (!typed()) { if (r.values.length) this.next(); else this.leave(); } }
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    offer();
    f.focus();
    el.scrollIntoView({ block: 'nearest' });
  }
  /** Written at once. The next line is there already; if it fails, this one says so. */
  private take(r: Row, value: string): void {
    const before = r.values;
    r.values = r.list ? [...before, value] : [value]; r.why = '';
    const values = r.values;
    this.s.leave(r.path, r.property, false);
    this.writing = this.writing.then(() => this.s.write(r.path, r.property, values, r.list, before)).then(() => {
      this.known.get(r.property)?.push({ path: r.path, raw: value });
    }, (e: Error) => { console.error('Literature Reader', e); r.values = before; r.why = e.message; if (this.contentEl.isConnected) this.draw(); });
    if (r.list) this.draw(); else this.next();
  }
  private leave(): void { const r = this.rows[this.at]; this.s.leave(r.path, r.property, true); this.next(); }
  private next(): void { this.at++; this.draw(); }

  private key(e: KeyboardEvent): void {
    if (!this.names.length || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('.pdfr-foot')) return;
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, n = this.names[this.at], k = /^[1-9]$/.test(e.key) ? this.s.kinds()[Number(e.key) - 1] : undefined;
    if (by) { this.at = (this.at + by + this.names.length) % this.names.length; this.draw(); }
    else if (k) { if (n.kind === k.id) n.kind = null; else { n.kind = k.id; this.at = Math.min(this.at + 1, this.names.length - 1); } this.draw(); }
    else if (e.key === 'Enter') void this.make();
    else return;
    e.preventDefault();
  }
}
