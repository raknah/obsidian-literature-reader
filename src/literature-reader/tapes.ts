/**
 * Recordings on their way into the vault: on a Mac a program of this project writes down what is said and makes a copy without the
 * noise (helper/reader-tape), elsewhere ffmpeg and whisper.cpp do (tape-tools.ts). Your own file is only read. One recording at a time; what is waiting is in its file, so a restart loses nothing.
 */
import { FileSystemAdapter, normalizePath, Platform, type App, type TFile } from 'obsidian';
import { Corrections, Drafts } from './corrections.ts';
import { elsewhere, ordered, readTape, type Order, type Tape } from '../core/tape.ts';
import { systemHere } from '../shared/device.ts';
import { files, paths, programs, system } from '../shared/node.ts';
import { find, home, make, type Tools } from './tape-tools.ts';

/** How far one is: `part` of the whole; `since`: when this began. */
export interface Work { part: number; doing: string; since: number; stop(): void }
/** What you have set: Apple's recogniser alone, or Whisper to choose beside it. */
export type Engine = 'apple' | 'whisper';
/** How the Mac's own program is got: the plugin never downloads or installs one. The line is for Terminal; the page says what it is. */
export const HELPER_LINE = 'curl -fsSL https://raw.githubusercontent.com/raknah/literature-reader-recordings/main/install.sh | sh';
export const HELPER_PAGE = 'https://github.com/raknah/literature-reader-recordings#readme';

/** Milliseconds: what has lain untouched so long in the folder for passing things is no work that goes on. */
const STALE = 2 * 24 * 3600 * 1000;
const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1);

const DOING: Record<string, string> = { reading: 'Reading the recording', transcribing: 'Writing down what is said', listening: 'Writing down what is said', cleaning: 'Taking the noise out', packing: 'Putting it together' };

export class Tapes {
  private app: App;
  private engine: () => Engine;
  readonly going = new Map<string, Work>();
  private failed = new Map<string, string>();
  private queue: Promise<unknown> = Promise.resolve();
  private heard = new Set<(path: string) => void>();
  /** It is done: open tabs show it. */
  done: (file: TFile) => void = () => {};
  /** What you have corrected in the transcripts. */
  readonly corrections: Corrections;
  /** And what you were typing when Obsidian ended. */
  readonly drafts: Drafts;
  constructor(app: App, engine: () => Engine) { this.app = app; this.engine = engine; this.corrections = new Corrections(app); this.drafts = new Drafts(app); }

  /** Where the program and its model are. */
  folder(): string { return home(); }
  tools(): Tools { return find(this.folder()); }
  private program(): string { return paths().join(this.folder(), 'reader-tape'); }
  private helper(): boolean { return Platform.isMacOS && files().existsSync(this.program()); }
  /** Whether this Mac can have that program: Apple silicon, and macOS 26, which counts itself as Darwin 25. Elsewhere the free programs do it. */
  fits(): boolean { return Platform.isMacOS && systemHere() === 'mac' && Number.parseInt(system().release(), 10) >= 25; }
  /** Why nothing can be written down here; null if it can. */
  missing(): string | null {
    if (!Platform.isDesktop) return 'Your computer writes it down the next time Obsidian is open there, and the transcript then comes back here.';
    if (this.helper()) return null;
    const t = this.tools();
    return t.ffmpeg && t.whisper && t.model ? null : `What writes recordings down is not ${Platform.isMacOS ? 'on this Mac' : 'on this computer'} yet. Settings > Literature Reader > Recordings says how to get it.`;
  }
  /** Whether Whisper can be used here beside Apple's recogniser. */
  hasWhisper(): boolean { if (!Platform.isDesktop) return false; const t = this.tools(); return !!t.whisper && !!t.model; }

  /** Whisper for a recording that is added: to be chosen, where you have set it up; the only way, where Apple's recogniser is not; or not at all. */
  whisper(): 'ask' | 'always' | 'no' {
    if (Platform.isDesktop && !this.helper()) return 'always';
    return this.engine() === 'whisper' && (!Platform.isDesktop || this.hasWhisper()) ? 'ask' : 'no';
  }
  /** Whether a recording has no transcript yet. */
  waiting(_file: TFile, text: string): boolean { try { return !!readTape(text).order; } catch { return false; } }
  why(file: TFile): string | null { return this.failed.get(file.path) ?? null; }
  on(f: (path: string) => void): () => void { this.heard.add(f); return () => { this.heard.delete(f); }; }
  private tell(path: string): void { for (const f of [...this.heard]) f(path); }

  /** The sound that belongs to a transcript lies beside it under the same name. */
  private beside(path: string): string { return normalizePath(path.replace(/\.tape$/i, '.m4a')); }
  async sound(file: TFile): Promise<Blob> {
    const a = this.app.vault.adapter, path = this.beside(file.path);
    if (!await a.exists(path)) throw new Error(`${path} is missing`);
    return new Blob([await a.readBinary(path)], { type: 'audio/mp4' });
  }
  /** Where the vault itself gives it, so that a phone need not take it whole. */
  async address(file: TFile): Promise<string> {
    const a = this.app.vault.adapter, path = this.beside(file.path);
    if (!await a.exists(path)) throw new Error(`${path} is missing`);
    return a.getResourcePath(path);
  }
  /** The recording as you added it, while there is nothing else to hear: one that lies beside its order, put there on a phone. */
  async original(file: TFile): Promise<string[]> {
    try {
      const a = this.app.vault.adapter, { order } = readTape(await this.app.vault.read(file));
      if (!order || elsewhere(order.path)) return [];
      const all: string[] = [];
      for (const name of filesOf(order)) { const path = normalizePath(`${file.path.slice(0, file.path.lastIndexOf('/') + 1)}${name}`); if (await a.exists(path)) all.push(a.getResourcePath(path)); }
      return all;
    } catch { return []; }
  }
  /** The sound goes where its transcript goes, and so do the corrections: these first, before you can write another, and whatever becomes of the sound. */
  async moved(file: TFile, old: string): Promise<void> {
    const words = this.corrections.moved(file, old);
    words.catch(() => {}); // it is awaited below
    const his = this.along(file, old);
    his.catch(() => {});
    const a = this.app.vault.adapter, from = this.beside(old), to = this.beside(file.path), w = this.going.get(old), why = this.failed.get(old);
    if (w) { this.going.delete(old); this.going.set(file.path, w); }
    if (why) { this.failed.delete(old); this.failed.set(file.path, why); }
    try { if (from !== to && await a.exists(from) && !await a.exists(to)) await a.rename(from, to); } finally { await words; await his; }
  }
  /** What you added on a phone goes too, while its transcript is still to be made; never over another: then it gets a number, and the order says so. */
  private async along(file: TFile, old: string): Promise<void> {
    const from = folderOf(old), to = folderOf(file.path), a = this.app.vault.adapter;
    if (from === to) return;
    let tape: Tape;
    try { tape = readTape(await this.app.vault.read(file)); } catch { return; }
    const { order } = tape, all: string[] = [];
    if (!order || elsewhere(order.path)) return;
    for (const name of filesOf(order)) {
      let as = name;
      if (await a.exists(normalizePath(from + name))) {
        for (let n = 2; await a.exists(normalizePath(to + as)); n++) as = name.replace(/(?:\.\w+)?$/, (end) => ` ${n}${end}`);
        await a.rename(normalizePath(from + name), normalizePath(to + as));
      }
      all.push(as);
    }
    if (all.join('/') !== filesOf(order).join('/')) await this.app.vault.modify(file, ordered(tape.source, { ...order, path: all[0], ...(all.length > 1 ? { and: all.slice(1) } : {}) }));
  }
  /** You have deleted the transcript, or a folder it lies in: nothing is to come back from work that goes on. */
  deleted(path: string): void {
    for (const at of [...this.going.keys(), ...this.failed.keys()]) if (at === path || at.startsWith(`${path}/`)) { this.going.get(at)?.stop(); this.failed.delete(at); }
  }
  /** What Obsidian left behind when it ended during the work: gigabytes, in a long recording. Only folders this plugin made for this user. */
  async tidy(): Promise<void> {
    if (!Platform.isDesktop) return;
    const fs = files().promises, { join } = paths(), at = system().tmpdir();
    for (const name of await fs.readdir(at).catch(() => [])) {
      if (!/^literature-reader-[A-Za-z0-9]{6}$/.test(name)) continue;
      try {
        const dir = join(at, name), is = await fs.lstat(dir);
        // Windows counts no users here, and gives each a folder of their own.
        if (!is.isDirectory() || (!Platform.isWin && is.uid !== system().userInfo().uid)) continue;
        const last = await Promise.all((await fs.readdir(dir)).map(async (f) => (await fs.lstat(join(dir, f))).mtimeMs));
        if (Math.max(is.mtimeMs, ...last) < Date.now() - STALE) await fs.rm(dir, { recursive: true, force: true });
      } catch (e) { console.warn('Literature Reader', e); }
    }
  }

  /** Where your recording is: on this Mac, or beside the transcript. */
  private source(file: TFile, path: string): string {
    const a = this.app.vault.adapter, here = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/') + 1) : '';
    return elsewhere(path) || !(a instanceof FileSystemAdapter) ? path : `${a.getBasePath()}/${here}${path}`;
  }
  /** What came from a phone is written down by itself. What you stopped, or what failed, waits for you. */
  async arrived(): Promise<void> {
    if (this.missing()) return;
    for (const f of this.app.vault.getFiles()) {
      if (f.extension !== 'tape' || f.stat.size > 20000 || this.going.has(f.path) || this.failed.has(f.path)) continue;
      try {
        const { order } = readTape(await this.app.vault.read(f));
        if (order && !elsewhere(order.path) && filesOf(order).every((p) => files().existsSync(this.source(f, p))) && !this.going.has(f.path)) void this.start(f);
      } catch (e) { console.warn('Literature Reader', e); }
    }
  }

  /** Takes its turn; gives back when it is done, or stopped. */
  start(file: TFile): Promise<void> {
    if (this.going.has(file.path)) return Promise.resolve();
    this.failed.delete(file.path);
    let off = false;
    const w: Work = { part: 0, doing: 'Waiting for the one before', since: 0, stop: () => { off = true; this.going.delete(file.path); this.failed.set(file.path, 'Stopped.'); this.tell(file.path); } };
    this.going.set(file.path, w); this.tell(file.path);
    const run = this.queue.then(async () => {
      if (off) return;
      try { await this.make(file, w); this.failed.delete(file.path); } catch (e) { if (!off) { console.error('Literature Reader', e); this.failed.set(file.path, (e as Error).message); } } finally { if (this.going.get(file.path) === w) this.going.delete(file.path); this.tell(file.path); }
      if (!off && !this.failed.has(file.path)) this.done(file);
    });
    this.queue = run.catch(() => {});
    return run;
  }
  stop(): void { for (const w of [...this.going.values()]) w.stop(); }

  private async make(file: TFile, w: Work): Promise<void> {
    const no = this.missing(), a = this.app.vault.adapter;
    if (no) throw new Error(no);
    if (!(a instanceof FileSystemAdapter)) throw new Error('This vault is not on a disk of this computer.');
    const tape = readTape(await this.app.vault.read(file)), order = tape.order;
    if (!order) return;
    const his = filesOf(order).map((p) => this.source(file, p)), gone = his.find((p) => !files().existsSync(p));
    if (gone) throw new Error(`${gone} is not there any more. Put the recording back, or add it again.`);
    this.room(file, order);
    const dir = files().mkdtempSync(paths().join(system().tmpdir(), 'literature-reader-')), out = paths().join(dir, 'tape');
    try {
      const made = this.helper() ? await this.help(his, out, tape.source, order, w) : await this.without(his, out, dir, tape.source, order, w);
      // By the names you know them by.
      made.parts?.forEach((p, i) => { p[1] = order.names?.[i] ?? p[1]; });
      // The sound first: a transcript without an order says that both are there. Whole or not at all, under another name until then.
      if (this.going.get(file.path) !== w || !await a.exists(file.path)) throw new Error('Stopped.');
      // Asked again: it has taken hours. The order says first which sound is its own, in case all ends between the sound and the transcript.
      const near = this.room(file, order), now = readTape(await this.app.vault.read(file)).order ?? order;
      await this.app.vault.modify(file, ordered(tape.source, { ...now, sound: files().statSync(`${out}.m4a`).size }));
      files().copyFileSync(`${out}.m4a`, `${near}.part`); files().renameSync(`${near}.part`, near);
      await this.app.vault.modify(file, `${JSON.stringify(made satisfies Tape)}\n`);
    } finally { files().rmSync(dir, { recursive: true, force: true }); }
  }
  /** Where the sound goes. What lies there is yours, unless an earlier attempt at this recording put it there: it is never written over. */
  private room(file: TFile, order: Order): string {
    const to = this.beside(file.path), near = `${(this.app.vault.adapter as FileSystemAdapter).getBasePath()}/${to}`;
    if (files().existsSync(near) && files().statSync(near).size !== order.sound) throw new Error(`${to} is in the way: the sound of this recording belongs there, and a file of yours is never replaced. Move it or give it another name, then try again.`);
    return near;
  }
  /** By the Mac's own program. */
  private async help(his: string[], out: string, source: string, order: Order, w: Work): Promise<Tape> {
    const t = this.tools(), whisper = order.engine === 'whisper';
    if (whisper && !(t.whisper && t.model)) throw new Error('Whisper was chosen for this recording and is not on this Mac. Settings > Literature Reader > Recordings says how to get it.');
    await this.run(['make', his[0], out, ...his.slice(1).flatMap((p) => ['--and', p]), '--language', order.language, '--name', source, '--engine', whisper ? 'whisper' : 'apple', ...(whisper ? ['--model', t.model!, ...(order.terms ? ['--terms', order.terms] : [])] : [])], w, whisper ? { READER_TAPE_WHISPER: t.whisper! } : {});
    return readTape(files().readFileSync(`${out}.json`, 'utf8'));
  }
  /** By the free programs. */
  private async without(his: string[], out: string, dir: string, source: string, order: Order, w: Work): Promise<Tape> {
    let off = false, end = (): void => {};
    const stop = w.stop;
    w.since = Date.now();
    w.stop = () => { off = true; end(); stop(); };
    return make(this.tools(), his, out, dir, source, order, { at: (part, doing) => this.at(w, part, doing), hold: (f) => { end = f; }, stopped: () => off });
  }
  private at(w: Work, part: number, doing: string): void { w.part = Math.max(w.part, Math.min(1, part)); w.doing = DOING[doing] ?? w.doing; this.tell([...this.going].find(([, x]) => x === w)?.[0] ?? ''); }
  /** `more`: what it is told beside its arguments; an older one does not listen to that. */
  private run(args: string[], w: Work, more: Record<string, string> = {}): Promise<void> {
    return new Promise((done, fail) => {
      const p = programs().spawn(this.program(), args, { stdio: ['ignore', 'pipe', 'pipe'], env: { HOME: system().homedir(), TMPDIR: system().tmpdir(), PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin', ...more } }), stop = w.stop;
      let rest = '', why = '', said = '', over = false;
      w.since = Date.now();
      w.stop = () => { p.kill('SIGTERM'); stop(); };
      const utf = new TextDecoder();
      p.stdout.on('data', (d: Uint8Array) => {
        rest += utf.decode(d, { stream: true });
        const lines = rest.split('\n'); rest = lines.pop()!;
        for (const l of lines) try {
          const o = JSON.parse(l) as { part?: number; doing?: string; done?: boolean; error?: string };
          if (o.error) why = o.error;
          if (o.done) over = true;
          if (typeof o.part === 'number') this.at(w, o.part, o.doing ?? '');
        } catch { /* Not a line of its own. */ }
      });
      p.stderr.on('data', (d: Uint8Array) => { said = (said + new TextDecoder().decode(d)).slice(-2000); });
      p.on('error', fail);
      p.on('close', (code: number | null) => { if (code === 0 && over) done(); else { if (said) console.error('reader-tape', said); fail(new Error(why || `The recording could not be written down (${code ?? 'it was ended'}).`)); } });
    });
  }
}

/** What is still to come, in words; nothing before it can be known. */
function left(w: Work): string {
  const gone = (Date.now() - w.since) / 1000;
  if (!w.since || w.part < 0.04 || gone < 4) return '';
  const s = gone / w.part * (1 - w.part);
  return s < 50 ? 'less than a minute left' : s < 90 ? 'about a minute left' : `about ${Math.round(s / 60)} minutes left`;
}
/** The page of a recording that is not written down yet. */
export function drawWork(into: HTMLElement, tapes: Tapes, file: TFile): void {
  const box = into.createDiv({ cls: 'pdfr-work', attr: { role: 'status' } }), head = box.createEl('h2'), bar = box.createDiv({ cls: 'pdfr-work-bar' }), on = bar.createDiv(), says = box.createEl('p'), hear = box.createDiv(), act = box.createEl('button');
  void tapes.original(file).then((src) => {
    if (!box.isConnected) return;
    src.forEach((from, i) => {
      const part = hear.createDiv(), a = part.createEl('audio', { attr: { controls: '', preload: 'metadata', 'aria-label': src.length > 1 ? `The recording as it is, part ${i + 1} of ${src.length}` : 'The recording as it is' } });
      a.addEventListener('error', () => { a.remove(); part.createEl('p', { text: 'This device cannot play this kind of file. It can be heard here once it is written down.' }); });
      a.src = from;
    });
  });
  let go = (): void => {};
  act.addEventListener('click', () => go());
  const draw = (): void => {
    const w = tapes.going.get(file.path), why = tapes.why(file) ?? (w ? null : tapes.missing());
    bar.toggleClass('is-off', !w);
    if (w) {
      head.setText(w.doing); on.style.transform = `scaleX(${w.part})`;
      says.setText([`${Math.round(w.part * 100)} %`, left(w)].filter(Boolean).join(', ') + '. You can close this tab; it goes on.');
      act.setText('Stop'); go = () => w.stop();
    } else {
      const far = Platform.isMobile;
      act.toggle(!far);
      head.setText(far ? 'Waiting for your computer' : 'Not written down yet'); says.setText(why && why !== 'Stopped.' ? why : 'The recording is in your library, and its transcript is still to be made.');
      act.setText('Write it down'); go = () => { void tapes.start(file); };
    }
  };
  draw();
  const off = tapes.on((path) => { if (!box.isConnected) off(); else if (path === file.path) draw(); });
}
/** All files of a recording, in order. */
export const filesOf = (o: Order): string[] => [o.path, ...(Array.isArray(o.and) ? o.and.filter((p) => typeof p === 'string') : [])];
/** What the recording is ordered with; kept apart so that the window and the tests share it. */
export const orderOf = (path: string, language: string, o: { terms: string; whisper?: boolean }, and: string[] = [], names: string[] = []): Order => ({ path, ...(and.length ? { and, names } : {}), language, ...(o.whisper ? { engine: 'whisper' as const } : {}), ...(o.terms.trim() ? { terms: o.terms.trim() } : {}) });
