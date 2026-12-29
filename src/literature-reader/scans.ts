/**
 * Scans without text: Tesseract on this Mac reads the pages, and what it read is kept in a file beside the PDF. Nothing
 * leaves the Mac, and the PDF is never changed.
 */
import { Platform, type App, type TFile } from 'obsidian';
import { fromHocr, readScan, scanPath, type ScanFile, type ScanLine } from '../core/pdf-scan.ts';
import { isEpub } from '../core/pdf-link.ts';
import { Doc } from './engine.ts';

declare const require: { (n: 'fs'): typeof import('fs'); (n: 'child_process'): typeof import('child_process') };

/** Pages read at the same time (DEFAULT), and how many are read between two savings. */
const AT_ONCE = 4, SAVE = 25;
/** Longer than this for one page, and it is given up. */
const PATIENCE = 60_000;

export interface Tesseract { version: string; languages: string[]; read(png: ArrayBuffer, languages: string): Promise<string> }

const run = (file: string, args: string[], input?: ArrayBuffer): Promise<string> => new Promise((done, fail) => {
  const p = require('child_process').spawn(file, args, { stdio: ['pipe', 'pipe', 'ignore'], timeout: PATIENCE, env: { PATH: '/usr/bin:/bin', OMP_THREAD_LIMIT: '1' } }), out: Uint8Array[] = [];
  p.stdout.on('data', (d: Uint8Array) => out.push(d));
  p.on('error', fail);
  p.on('close', (code: number | null) => (code === 0 ? done(new TextDecoder().decode(joined(out))) : fail(new Error(`Tesseract ended with ${code ?? 'no answer in time'}`))));
  p.stdin.on('error', () => undefined); // it may have ended before it took everything; `close` says so
  p.stdin.end(input ? new Uint8Array(input) : undefined);
});
function joined(parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

/** The one installed on this Mac, or null. */
export async function tesseract(): Promise<Tesseract | null> {
  if (Platform.isMobile) return null;
  for (const file of ['/opt/homebrew/bin/tesseract', '/usr/local/bin/tesseract', '/opt/local/bin/tesseract', '/usr/bin/tesseract']) {
    try {
      if (!require('fs').existsSync(file)) continue;
      const [version, list] = await Promise.all([run(file, ['--version']), run(file, ['--list-langs'])]);
      return {
        version: /tesseract\s+v?([\d.]+)/i.exec(version)?.[1] ?? '', languages: list.split('\n').slice(1).map((l) => l.trim()).filter((l) => l && !/^(?:osd|snum|equ)$/.test(l)),
        read: (png, languages) => run(file, ['stdin', 'stdout', '-l', languages, 'hocr'], png),
      };
    } catch (e) { console.error('Literature Reader', e); }
  }
  return null;
}

/** Of what you ask for, what is installed; English if that leaves nothing. */
export function languagesOf(wanted: string, there: string[]): string {
  const of = [...new Set(wanted.split(/[+,\s]+/).filter((l) => there.includes(l)))];
  return of.join('+') || (there.includes('eng') ? 'eng' : there[0] ?? '');
}

/** A reading that is going on. */
export interface Going { done: number; all: number; failed: number; stopped: boolean }

export class Scans {
  private app: App;
  private wanted: () => string;
  /** By the path of the PDF. */
  readonly going = new Map<string, Going>();
  find: () => Promise<Tesseract | null> = tesseract;
  private found: Promise<Tesseract | null> | null = null;
  constructor(app: App, wanted: () => string) { this.app = app; this.wanted = wanted; }

  /** Looked for once, and again as long as there is none: you may install it meanwhile. */
  async tesseract(): Promise<Tesseract | null> {
    const t = await (this.found ??= this.find());
    if (!t) this.found = null;
    return t;
  }

  /** What was read of this PDF; `key` is its fingerprint. */
  async load(pdf: TFile, key: string): Promise<ScanFile | null> {
    // An EPUB is never a scan, and its own path would stand here for the file beside it.
    if (isEpub(pdf.path)) return null;
    const path = scanPath(pdf.path), a = this.app.vault.adapter;
    try { return await a.exists(path) ? readScan(await a.read(path), key) : null; } catch (e) { console.error('Literature Reader', e); return null; }
  }
  /** The file goes where its PDF goes. */
  async moved(pdf: TFile, old: string): Promise<void> {
    if (isEpub(pdf.path)) return;
    const a = this.app.vault.adapter, from = scanPath(old), to = scanPath(pdf.path), g = this.going.get(old);
    if (g) { this.going.delete(old); this.going.set(pdf.path, g); }
    if (from !== to && await a.exists(from) && !await a.exists(to)) await a.rename(from, to);
  }

  /**
   * Reads `pages`, in this order, and tells of each. It has a document of its own, so that you can close this one or go
   * on to another. What was read before stays; stopping keeps what is done.
   */
  async read(pdf: TFile, key: string, pages: number[], told: (page: number, lines: ScanLine[], g: Going) => void): Promise<Going> {
    const now = this.going.get(pdf.path);
    if (now) return now;
    const g: Going = { done: 0, all: pages.length, failed: 0, stopped: false };
    this.going.set(pdf.path, g);
    let doc: Doc | null = null;
    try {
      const t = await this.tesseract();
      if (!t) throw new Error('Tesseract is not installed');
      const languages = languagesOf(this.wanted(), t.languages), file: ScanFile = await this.load(pdf, key) ?? { v: 1, pdf: key, by: '', languages, pages: {} };
      Object.assign(file, { by: `tesseract ${t.version}`, languages });
      const from = doc = await Doc.open(await this.app.vault.readBinary(pdf)), queue = [...pages];
      let saving = Promise.resolve(), unsaved = 0;
      const save = (): Promise<void> => { unsaved = 0; saving = saving.then(() => this.app.vault.adapter.write(scanPath(pdf.path), JSON.stringify(file))); return saving; };
      const work = async (): Promise<void> => {
        for (let page = queue.shift(); page !== undefined && !g.stopped; page = queue.shift()) {
          try {
            const { png, px, pt } = await from.png(page), lines = fromHocr(await t.read(png, languages), px, pt);
            file.pages[page] = lines; unsaved++;
            g.done++;
            told(page, lines, g);
          } catch (e) { console.error('Literature Reader', `page ${page}`, e); g.failed++; g.done++; }
          if (unsaved >= SAVE) await save();
        }
      };
      await Promise.all(Array.from({ length: Math.min(AT_ONCE, pages.length) }, work));
      if (unsaved) await save(); else await saving;
      return g;
    } finally { doc?.close(); for (const [p, x] of this.going) if (x === g) this.going.delete(p); }
  }
  stop(pdf?: TFile): void { for (const [p, g] of this.going) if (!pdf || p === pdf.path) g.stopped = true; }
}
