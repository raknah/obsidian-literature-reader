/**
 * Corrections of transcripts on the disk: beside KEY.tape a small file for each device, KEY.mac-1a2b3c.corrections,
 * to which only that device writes, and only at its end. So no two devices ever write the same file, the transcript itself stays
 * as the recogniser wrote it, and one that is made anew finds the corrections again. Each line says which recording it was made on:
 * a name can be given away, or change while another device writes under the old one, and only what belongs to a recording is laid on it.
 */
import { normalizePath, type App, type DataAdapter, type TFile } from 'obsidian';
import { readTape } from '../core/tape.ts';
import { inOrder, readSteps, sameRecording, written, type Of, type Step } from '../core/tape-fixes.ts';
import { systemHere } from '../shared/device.ts';

const DEVICE = 'literature-reader-device', DRAFTS = 'literature-reader-drafts', NAME = /^(.+)\.([a-z]+-[0-9a-f]{6})(?:[^0-9a-z].*)?\.corrections$/i;
/** The transcript a file of corrections belongs to; null for any other file. */
export const tapeOf = (path: string): string | null => { const at = path.lastIndexOf('/') + 1, m = NAME.exec(path.slice(at)); return m && `${path.slice(0, at)}${m[1]}.tape`; };
const folderOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const KINDS: Record<string, string> = { mac: 'a Mac', windows: 'a Windows computer', linux: 'a Linux computer', ios: 'an iPhone or iPad', android: 'an Android device' };
/** The files of corrections under a transcript's name, whether it is there itself or not. */
export async function beside(a: DataAdapter, tape: string): Promise<string[]> {
  const dir = folderOf(tape);
  if (dir && !await a.exists(dir)) return [];
  return (await a.list(dir || '/')).files.map((p) => normalizePath(p)).filter((p) => tapeOf(p) === tape).sort();
}

/** All that was ever corrected in a recording. */
export interface Read {
  steps: Step[];
  /** Lines nobody can read. */
  broken: number;
  /** The devices whose file is there and could not be read. */
  missing: string[];
  /** Under its name, but made on another recording: kept, and not shown. */
  others: { n: number; name: string } | null;
}

export class Corrections {
  private app: App;
  private queue: Promise<unknown> = Promise.resolve();
  private last = 0;
  constructor(app: App) { this.app = app; }

  /** What this device is called in the name of its files: kept here, never in the vault. */
  private device(): string {
    const was = this.app.loadLocalStorage(DEVICE) as unknown;
    if (typeof was === 'string' && /^[a-z]+-[0-9a-f]{6}$/.test(was)) return was;
    const now = `${systemHere().split('-')[0]}-${Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    this.app.saveLocalStorage(DEVICE, now);
    return now;
  }
  /** A step of yours, with a name no other has. `after`: the latest you have seen; this one is later, whatever the clocks of your devices say. */
  step(what: Pick<Step & { fixes: unknown }, 'fixes'> | { undo: string }, has: { of: Of; on?: string }, after = 0): Step {
    const now = this.last = Math.max(Date.now(), this.last + 1);
    return { id: `${this.device()}-${now.toString(36)}`, at: Math.max(now, after + 1), ...has, ...what } as Step;
  }
  /** What a file is called to you. */
  private whose(path: string): string { const id = NAME.exec(path.slice(path.lastIndexOf('/') + 1))![2].toLowerCase(); return id === this.device() ? 'this device' : `${KINDS[id.split('-')[0]] ?? 'another device'} (${id})`; }
  /** The files of all devices, and copies that a service made of them; each by itself, so that one that cannot be read hides no other. */
  async read(path: string, of: Of): Promise<Read> {
    await this.queue;
    const a = this.app.vault.adapter, tape = normalizePath(path), own = await beside(a, tape), missing = new Set<string>();
    const texts = await Promise.all(own.map((p) => a.read(p).catch((e: unknown) => { console.error('Literature Reader', p, e); missing.add(this.whose(p)); return ''; }))), { steps, broken } = readSteps(texts);
    // A line without a recording is of the first days: then its name is all there is.
    const mine = steps.filter((s) => !s.of || sameRecording(s.of, of)), others = steps.filter((s) => !mine.includes(s));
    return { steps: inOrder([...mine, ...await this.strays(tape, own, of)]), broken, missing: [...missing], others: others.length ? { n: others.length, name: others[0].of![0] } : null };
  }
  private strayed = new Map<string, { of: string; steps: Step[] }>();
  /** Made on this recording, under a name it no longer has: another device had not heard of the new one yet, or a file of the same name was in the way. */
  private async strays(tape: string, own: string[], of: Of): Promise<Step[]> {
    const a = this.app.vault.adapter, out: Step[] = [];
    for (const f of this.app.vault.getFiles()) {
      const at = f.extension === 'corrections' && !own.includes(f.path) ? tapeOf(f.path) : null;
      if (!at || at === tape) continue;
      try {
        const seen = `${f.stat.mtime} ${f.stat.size}`;
        let has = this.strayed.get(f.path);
        if (has?.of !== seen) this.strayed.set(f.path, has = { of: seen, steps: readSteps([await a.read(f.path)]).steps.filter((s) => s.of) });
        const mine = has.steps.filter((s) => sameRecording(s.of!, of));
        if (!mine.length) continue;
        // They are its own, if the same recording lies there too: you have it twice.
        if (await a.exists(at) && await a.read(at).then((text) => { const t = readTape(text); return sameRecording([t.source, t.seconds], of); }).catch(() => false)) continue;
        out.push(...mine);
      } catch (e) { console.warn('Literature Reader', f.path, e); }
    }
    return out;
  }
  /** At the end of this device's own file. */
  add(file: TFile, step: Step): Promise<void> {
    const run = this.queue.then(async () => {
      // Asked now: the transcript may have moved meanwhile.
      const a = this.app.vault.adapter, path = normalizePath(file.path.replace(/\.tape$/i, `.${this.device()}.corrections`));
      if (!await a.exists(path)) { await a.write(path, written(step)); return; }
      // A line that was cut off, by a full disk say, costs only itself.
      const whole = await a.read(path).then((t) => t.endsWith('\n'), () => false);
      await a.append(path, `${whole ? '' : '\n'}${written(step)}`);
    });
    this.queue = run.catch(() => {});
    return run;
  }
  /** They go where their transcript goes, and never over others: beside those, under a name of their own. */
  moved(file: TFile, old: string): Promise<void> {
    const run = this.queue.then(async () => {
      const a = this.app.vault.adapter;
      for (const p of await beside(a, normalizePath(old))) {
        const base = normalizePath(`${file.path.replace(/\.tape$/i, '')}${p.slice(normalizePath(old).replace(/\.tape$/i, '').length)}`);
        if (p === base) continue;
        let to = base;
        for (let n = 2; await a.exists(to); n++) to = base.replace(/\.corrections$/i, ` ${n}.corrections`);
        await a.rename(p, to);
      }
    });
    this.queue = run.catch(() => {});
    return run;
  }
}

/** On what you typed: the passage, by the second it begins; what stood in it when you began, and in which transcript. */
export interface Base { of: Of; from: number; was: string; on: string }
/** A correction you had begun and not ended. */
export interface Draft extends Base { text: string; at: number }
/**
 * They are kept on this device while you type, since a phone may end Obsidian at any moment and nothing asynchronous is sure to be
 * written then. One goes only when you discard it, or when it is corrected and on the disk.
 */
export class Drafts {
  private app: App;
  /** Being typed in some tab. */
  readonly open = new Set<string>();
  constructor(app: App) { this.app = app; }
  private all(): Draft[] { const d = this.app.loadLocalStorage(DRAFTS) as unknown; return Array.isArray(d) ? (d as Partial<Draft>[]).flatMap((x): Draft[] => (Array.isArray(x?.of) && Number.isFinite(x.from) && typeof x.text === 'string' && Number.isFinite(x.at) ? [{ of: x.of, from: x.from!, text: x.text, at: x.at!, was: String(x.was ?? ''), on: String(x.on ?? '') }] : [])) : []; }
  private save(all: Draft[]): void { this.app.saveLocalStorage(DRAFTS, all.length ? all : null); }
  static key(of: Of, from: number): string { return `${of[0]} ${of[1]} ${from}`; }
  /** Those of a recording that nobody is typing now, the latest first. */
  here(of: Of): Draft[] { return this.all().filter((d) => sameRecording(d.of, of) && !this.open.has(Drafts.key(d.of, d.from))).sort((a, b) => b.at - a.at); }
  /** Another one for the same passage, begun on another text, stays as it is. */
  keep(b: Base, text: string): void { this.save([...this.all().filter((d) => !same(d, b)), { of: b.of, from: b.from, was: b.was, on: b.on, text, at: Date.now() }]); }
  /** `text`: only if that is still what it says. */
  drop(b: Base, text?: string): void { const all = this.all(), left = all.filter((d) => !(same(d, b) && (text === undefined || d.text === text))); if (left.length < all.length) this.save(left); }
}
const same = (a: Base, b: Base): boolean => sameRecording(a.of, b.of) && a.from === b.from && a.was === b.was && a.on === b.on;
