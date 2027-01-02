/**
 * The words of macOS: its spelling knows how a word goes on, in over thirty languages, on every Mac and without a program of
 * ours. Only a program of the system reaches it, so `osascript`, which every Mac has, is started when you first corrects something, and
 * asked at every letter. Nothing leaves the Mac. It ends with Obsidian, and when nothing was asked for some minutes.
 */
import { Platform } from 'obsidian';
import { programs, system } from '../shared/node.ts';

/** Runs in `osascript`: first what there is, then an answer for each line. */
const SCRIPT = `ObjC.import('AppKit');
function run() {
  const c = $.NSSpellChecker.sharedSpellChecker, i = $.NSFileHandle.fileHandleWithStandardInput, o = $.NSFileHandle.fileHandleWithStandardOutput;
  const say = (x) => o.writeData($(JSON.stringify(x) + '\\n').dataUsingEncoding($.NSUTF8StringEncoding));
  say({ codes: ObjC.deepUnwrap(c.availableLanguages), his: ObjC.deepUnwrap(c.userPreferredLanguages) });
  const all = $.NSMutableData.data;
  for (;;) {
    const d = i.availableData; if (Number(d.length) === 0) return;
    all.appendData(d);
    const s = ObjC.unwrap($.NSString.alloc.initWithDataEncoding(all, $.NSUTF8StringEncoding));
    if (!s || !s.endsWith('\\n')) continue;
    all.setLength(0);
    for (const l of s.split('\\n')) if (l) {
      const q = JSON.parse(l);
      say({ n: q.n, a: q.q.map(([code, words]) => words.map((t) => { const w = $(t); return ObjC.deepUnwrap(c.completionsForPartialWordRangeInStringLanguageInSpellDocumentWithTag($.NSMakeRange(0, t.length), w, $(code), 0)) || []; })) });
    }
  }
}`;
/** Code of a language, and beginnings of words. */
export type Question = [string, string[]];
export interface Spelling { codes: string[]; his: string[] }
/** Milliseconds: unused for so long it ends; so long it may take to start, and to answer. */
const IDLE = 5 * 60000, LATE = 4000, HANGS = 3000;

export class Speller {
  static here(): boolean { return Platform.isDesktop && Platform.isMacOS; }
  private ready: Promise<Spelling> | null = null;
  private stop: (() => void) | null = null;
  private send: ((line: string) => void) | null = null;
  private waits = new Map<number, (a: string[][][]) => void>();
  private n = 0;
  private idle = 0;

  /** What it knows; empty where it cannot be asked. */
  start(): Promise<Spelling> {
    if (!Speller.here()) return Promise.resolve({ codes: [], his: [] });
    return this.ready ??= new Promise((done) => {
      const none = { codes: [], his: [] }, p = programs().spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', SCRIPT], { stdio: ['pipe', 'pipe', 'ignore'], env: { HOME: system().homedir(), LANG: 'en_US.UTF-8', PATH: '/usr/bin:/bin' } }), utf = new TextDecoder();
      let rest = '', over = false;
      const end = (): void => {
        if (over) return;
        over = true; window.clearTimeout(slow); done(none);
        if (this.stop === kill) { this.stop = null; this.send = null; this.ready = null; for (const f of this.waits.values()) f([]); this.waits.clear(); }
      }, kill = (): void => { p.kill('SIGKILL'); end(); }, slow = window.setTimeout(kill, LATE);
      this.stop = kill;
      p.on('error', end); p.on('close', end); p.stdin.on('error', end);
      p.stdout.on('data', (d: Uint8Array) => {
        rest += utf.decode(d, { stream: true });
        const lines = rest.split('\n'); rest = lines.pop()!;
        for (const l of lines) try {
          const o = JSON.parse(l) as { codes?: string[]; his?: string[]; n?: number; a?: string[][][] };
          if (o.codes) { window.clearTimeout(slow); this.send = (line) => { p.stdin.write(line); }; this.rest(); done({ codes: o.codes, his: o.his ?? [] }); }
          else if (o.n !== undefined) { this.waits.get(o.n)?.(o.a ?? []); this.waits.delete(o.n); }
        } catch { /* not a line of ours */ }
      });
    });
  }
  /** For each question and each beginning the words it may become. Nothing, if it does not answer: then it is ended, and the next letter starts another. */
  async ask(q: Question[]): Promise<string[][][]> {
    await this.start();
    const { send } = this;
    if (!send || !q.length) return [];
    this.rest();
    return new Promise((done) => { const n = ++this.n, { stop } = this, hangs = window.setTimeout(() => stop?.(), HANGS); this.waits.set(n, (a) => { window.clearTimeout(hangs); done(a); }); send(`${JSON.stringify({ n, q })}\n`); });
  }
  /** Ended when it has not been needed for a while; the next letter starts it again. */
  private rest(): void { window.clearTimeout(this.idle); this.idle = window.setTimeout(() => this.end(), IDLE); }
  end(): void { window.clearTimeout(this.idle); this.stop?.(); }
}
