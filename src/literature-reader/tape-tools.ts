/**
 * Writes a recording down where the Mac's helper is not: on Windows and Linux, and on an older Mac. Two free programs do the work,
 * ffmpeg (the sound) and whisper.cpp (the words); you install them yourself, and nothing is fetched or sent. The result is the same
 * two files as the helper's.
 */
import { Platform } from 'obsidian';
import { graph, keptAt, levels, liftOf, Meter, modelName, segments, settle, soundIn, stretches, whisperArgs, type Heard } from '../core/hear.ts';
import type { Order, Tape } from '../core/tape.ts';
import { environment, files, paths, programs, system } from '../shared/node.ts';
import { installed } from '../shared/programs.ts';

export interface Tools { ffmpeg: string | null; whisper: string | null; model: string | null }
const BEST = 'ggml-large-v3-turbo.bin', HZ = 16000;

/** The folder for the programs and the model: outside the vault, since they are for this computer only. */
export function home(): string {
  const { join } = paths(), at = system().homedir();
  return Platform.isWin ? join(environment('LOCALAPPDATA') || join(at, 'AppData', 'Local'), 'Literature Reader') : Platform.isMacOS ? join(at, 'Library/Application Support/Literature Reader') : join(at, '.local/share/literature-reader');
}
/** That folder and what was unpacked in it, where a zip may have made a folder or two of its own. */
function within(dir: string, deep = 2): string[] {
  try { return [dir, ...(deep ? files().readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).flatMap((e) => within(paths().join(dir, e.name), deep - 1)) : [])]; } catch { return []; }
}
export function find(folder: string): Tools {
  const { join } = paths(), own = within(folder), end = Platform.isWin ? '.exe' : '';
  const program = (name: string): string | null => own.map((d) => join(d, name + end)).find((f) => files().existsSync(f)) ?? installed(name)[0] ?? null;
  const models = own.flatMap((d) => { try { return files().readdirSync(d).filter((f) => /^ggml-.+\.bin$/.test(f)).map((f) => join(d, f)); } catch { return []; } });
  return { ffmpeg: program('ffmpeg'), whisper: program('whisper-cli'), model: models.find((m) => m.endsWith(BEST)) ?? models[0] ?? null };
}

/** What is going on: `part` of the whole. `hold` is given each program that runs, so that it can be ended. */
export interface Going { at(part: number, doing: string): void; hold(end: () => void): void; stopped(): boolean }
interface Run { code: number | null; said: string }
function run(file: string, args: string[], g: Going, o: { cwd?: string; line?: (l: string) => void; bytes?: (d: Uint8Array) => void } = {}): Promise<Run> {
  return new Promise((done, fail) => {
    if (g.stopped()) { fail(new Error('Stopped.')); return; }
    const p = programs().spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...(o.cwd ? { cwd: o.cwd } : {}) }), utf = [new TextDecoder(), new TextDecoder()], rest = ['', ''];
    let said = '';
    g.hold(() => { p.kill(); });
    const hear = (n: number) => (d: Uint8Array): void => {
      const t = utf[n].decode(d, { stream: true }); said = (said + t).slice(-6000);
      if (!o.line) return;
      const lines = (rest[n] + t).split(/\r?\n|\r/); rest[n] = lines.pop()!; lines.forEach(o.line);
    };
    p.stdout.on('data', o.bytes ?? hear(0)); p.stderr.on('data', hear(1));
    p.on('error', fail);
    p.on('close', (code: number | null) => { if (g.stopped()) fail(new Error('Stopped.')); else done({ code, said }); });
  });
}

/** The head of a wav file of one channel. */
function wav(bytes: number): Uint8Array {
  const v = new DataView(new ArrayBuffer(44)), word = (at: number, s: string): void => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); word(8, 'WAVE'); word(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, HZ, true); v.setUint32(28, HZ * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, bytes, true);
  return new Uint8Array(v.buffer);
}

/** Makes `out`.m4a and gives back the transcript. `dir` is an empty folder for what lies in between; the caller removes it. */
export async function make(t: Tools, his: string[], out: string, dir: string, source: string, order: Order, g: Going): Promise<Tape> {
  const { join, basename, relative } = paths(), fs = files().promises, { ffmpeg, whisper, model } = t;
  if (!ffmpeg || !whisper || !model) throw new Error('Something that writes recordings down is missing. Settings > Literature Reader says what.');
  // It is told of every thousandth of a second of sound; you need not be.
  let shown = -1; const tell = g.at; g = { ...g, at: (part, doing) => { if (part - shown < 0.005 && part < 1 && shown >= 0) return; shown = part; tell(part, doing); } };
  g.at(0, 'reading');
  const sounds = [];
  for (const f of his) { const s = soundIn((await run(ffmpeg, ['-hide_banner', '-i', f], g)).said); if (!s) throw new Error(`ffmpeg finds no sound in ${basename(f)}.`); sounds.push(s); }
  // First heard once: how loud its pauses are, and where each file begins. That is counted, since what a file says of its own length can be wrong.
  const starts = [0], first = new Meter(8000, 1), long = sounds.reduce((n, s) => n + s.seconds, 0) || 1;
  for (const f of his) {
    let n = 0, odd: Uint8Array = new Uint8Array(0);
    await run(ffmpeg, ['-nostdin', '-v', 'error', '-i', f, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'], g, { bytes: (d) => {
      n += d.length;
      // A sample may be cut in two between one piece and the next.
      const all = new Uint8Array(odd.length + d.length); all.set(odd); all.set(d, odd.length); const even = all.length & ~1; odd = all.slice(even);
      first.add(new Int16Array(all.buffer, 0, even >> 1)); g.at(0.03 * Math.min(1, (starts.at(-1)! + n / 16000) / long), 'reading');
    } });
    starts.push(starts.at(-1)! + n / 16000);
  }
  starts.pop(); first.close();
  const rate = keptAt(Math.max(...sounds.map((s) => s.rate))), both = join(dir, 'both.raw');
  const read = await run(ffmpeg, ['-nostdin', '-y', '-v', 'error', '-progress', 'pipe:1', ...his.flatMap((f) => ['-i', f]), '-filter_complex', graph(his.length, rate, liftOf(first.out[0])),
    '-map', '[sound]', '-c:a', 'aac', '-b:a', rate > 16000 ? '72k' : '56k', '-movflags', '+faststart', `${out}.m4a`, '-map', '[hear]', '-ar', String(HZ), '-f', 's16le', both], g, { line: (l) => { const m = /^out_time_us=(\d+)/.exec(l); if (m) g.at(0.03 + 0.05 * Math.min(1, Number(m[1]) / 1e6 / long), 'cleaning'); } });
  if (read.code !== 0) throw new Error(`ffmpeg could not read the recording: ${read.said.split(/\r?\n/).filter((l) => l && !/^\w+=/.test(l)).slice(-2).join(' ').slice(0, 300)}`);

  const h = await fs.open(both, 'r'), heard: Heard[][] = [];
  try {
    const size = (await h.stat()).size, seconds = size / 4 / HZ, meter = new Meter(HZ, 2), buf = new Uint8Array(HZ * 4 * 10);
    const part = async (from: number): Promise<Int16Array> => { let n = 0; while (n < buf.length) { const { bytesRead } = await h.read(buf, n, buf.length - n, from + n); if (!bytesRead) break; n += bytesRead; } return new Int16Array(buf.buffer, 0, n >> 1); };
    for (let at = 0; at < size; at += buf.length) { if (g.stopped()) throw new Error('Stopped.'); meter.add(await part(at)); }
    meter.close();
    const [raw, clean] = meter.out;
    if (!raw.some((x) => x > 0.0003)) throw new Error('This recording is silent.'); // -70 dB
    // whisper-cli reads names and terms in the alphabet of the system on Windows, so it is only given plain letters there: the files by
    // short names from their own folder, the model by the way from there, and the terms without their marks.
    const cuts = stretches(raw, seconds, starts.slice(1)), terms = (order.terms ?? '').trim(), plain = Platform.isWin ? terms.normalize('NFD').replace(/\p{M}/gu, '') : terms, way = Platform.isWin ? relative(dir, model) : model;
    for (const [i, [a, b]] of cuts.entries()) {
      const from = Math.round(a * HZ) * 4, to = Math.min(size, Math.round(b * HZ) * 4), w = await fs.open(join(dir, `${i}.wav`), 'w');
      try {
        await w.write(wav((to - from) / 2));
        for (let at = from; at < to; at += buf.length) { const s = await part(at), n = Math.min(s.length >> 1, (to - at) >> 2), one = new Int16Array(n); for (let k = 0; k < n; k++) one[k] = s[2 * k]; await w.write(new Uint8Array(one.buffer)); }
      } finally { await w.close(); }
    }
    let now = -1, before = 0;
    const args = whisperArgs(way, order.language, plain, cuts.map((_, i) => `${i}.wav`)), len = (i: number): number => cuts[i][1] - cuts[i][0], threads = Platform.isMacOS ? [] : ['-t', String(Math.max(1, Math.min(16, system().cpus().length >> 1)))];
    g.at(0.08, 'transcribing');
    const wrote = await run(whisper, [...threads, ...args], g, { cwd: dir, line: (l) => {
      if (l.startsWith('main: processing')) { if (now >= 0) before += len(now); now = Math.min(now + 1, cuts.length - 1); return; }
      const p = /progress = +(\d+)%/.exec(l), s = /^\[[\d:.]+ --> (\d+):(\d+):(\d+)\.\d+\]/.exec(l), at = now < 0 ? null : p ? Math.min(1, Number(p[1]) / 100) * len(now) : s ? Number(s[1]) * 3600 + Number(s[2]) * 60 + Number(s[3]) : null;
      if (at !== null) g.at(0.08 + 0.91 * Math.min(1, (before + at) / seconds), 'transcribing');
    } });
    if (wrote.code !== 0) throw new Error(`Whisper stopped: ${wrote.said.trim().split(/\r?\n/).slice(-2).join(' ').slice(0, 300)}`);
    for (const [i, [a]] of cuts.entries()) {
      let text: string;
      try { text = await fs.readFile(join(dir, `${i}.json`), 'latin1'); } catch { throw new Error('Whisper wrote nothing for a part of the tape.'); }
      for (const s of segments(text)) heard.push(s.map((w) => ({ ...w, from: w.from + a, to: w.to + a })));
    }
    const words = settle(heard, raw, clean, seconds, starts.slice(1));
    if (!words.length) throw new Error('No words were heard in this recording.');
    return { v: 1, by: `Whisper ${modelName(model)}, whisper.cpp; sound by ffmpeg`, language: order.language, source, seconds: Math.round(seconds * 100) / 100, cleaned: true, ...(his.length > 1 ? { parts: starts.map((s, i): [number, string] => [Math.round(s * 100) / 100, basename(his[i])]) } : {}), words, rate: 10, ...levels(raw, clean) };
  } finally { await h.close(); }
}
