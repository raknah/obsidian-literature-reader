// Literature Reader: recordings written down without the Mac's helper, as on Windows. Small scripts stand in for ffmpeg and whisper-cli.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adapter, obsidian } from './adapter.ts';
import { graph, keptAt, levels, liftOf, loops, Meter, modelName, segments, settle, soundIn, stretches, whisperArgs } from '../src/core/hear.ts';
import { elsewhere, readTape } from '../src/core/tape.ts';

const { find, make } = adapter<any>('src/literature-reader/tape-tools.ts'), { orderOf } = adapter<any>('src/literature-reader/tapes.ts');
const say = (text: string, from = 0, step = 0.3) => text.split(' ').map((t, i) => ({ from: from + i * step, to: from + i * step + step * 0.9, text: t }));
const words = (s: [number, number, string][]) => s.map((w) => w[2]).join(' ');
const utf = (s: string) => Buffer.from(s, 'utf8').toString('latin1');

test('pieces of words are put together, with the times of the decoder; a letter cut in two is whole again', () => {
  const [a, b] = ['ś'].flatMap((c) => [...utf(c)]), file = { transcription: [{ offsets: { from: 1000, to: 3000 }, tokens: [{ text: '[_BEG_]' }, { text: ' Fa', t_dtw: 120 }, { text: 'ust', t_dtw: 140 }, { text: ',', t_dtw: 190 }, { text: ` ${a}`, t_dtw: 210 }, { text: `${b}iva`, t_dtw: 260 }, { text: '.', t_dtw: 290 }, { text: '<|endoftext|>' }] }] };
  const [s] = segments(JSON.stringify(file)); assert.deepEqual(s.map((w) => w.text), ['Faust,', 'śiva.']); assert.deepEqual(s.map((w) => w.to), [1.4, 2.6]); assert.ok(s[0].from >= 1 && s[1].from >= 1.4);
  const plain = segments(JSON.stringify({ transcription: [{ offsets: { from: 0 }, tokens: [{ text: ' One', offsets: { from: 100, to: 400 }, t_dtw: -1 }, { text: ' two', offsets: { from: 400, to: 700 }, t_dtw: -1 }] }] }))[0];
  assert.deepEqual(plain.map((w) => [w.from, w.to]), [[0.1, 0.4], [0.4, 0.7]]); assert.throws(() => segments('{}'), /cannot be read/);
});
test('what is written over silence goes, a loop is said once, and the words stay in order inside the tape', () => {
  const raw = Array(400).fill(0.2), clean = raw.map((x, i) => (i < 200 ? x : 0.0001));
  const s = settle([say('the lamps are lit'), say('and then he went and then he went and then he went home', 3), say('Thank you.', 30)], raw, clean, 40);
  assert.equal(words(s), 'the lamps are lit and then he went home'); for (let i = 1; i < s.length; i++) assert.ok(s[i][0] >= s[i - 1][1] && s[i][1] > s[i][0]);
  assert.deepEqual(loops(say('Om Om Om Om')), []); assert.equal(settle([[{ from: 39.9, to: 45, text: 'end' }]], raw, raw, 40)[0][1], 4000);
  assert.deepEqual(settle([[{ from: 9.8, to: 10.1, text: 'a' }, { from: 10.2, to: 10.4, text: 'b' }]], raw, raw, 40, [10]).map((w) => w.slice(0, 2)), [[980, 1000], [1020, 1040]]);
});
test('a long tape is cut where it is quietest, and where another file begins', () => {
  const raw = Array(30000).fill(0.2); for (let i = 6098; i < 6103; i++) raw[i] = 0.001;
  const cuts = stretches(raw, 3000, [2000]); assert.ok(Math.abs(cuts[0][1] - 610) < 0.2); assert.ok(cuts.some(([a]) => a === 2000)); assert.equal(cuts.at(-1)![1], 3000);
  for (let i = 0; i < cuts.length; i++) { assert.ok(cuts[i][1] - cuts[i][0] <= 900); if (i) assert.equal(cuts[i][0], cuts[i - 1][1]); }
  assert.deepEqual(stretches(raw, 800), [[0, 800]]);
});
test('loudness: a tenth of a second each, two channels apart, loud speech at 230', () => {
  const m = new Meter(100, 2); m.add(Int16Array.from({ length: 50 }, (_, i) => (i % 2 ? 0 : 16384))); m.close(); assert.deepEqual(m.out.map((c) => c.map((x) => Math.round(x * 100) / 100)), [[0.5, 0.5, 0.5], [0, 0, 0]]);
  const l = levels([0.1, 0.1, 0.1], [0.1, 0, 0.05]); assert.deepEqual([...Buffer.from(l.raw, 'base64')], [230, 230, 230]); assert.equal(Buffer.from(l.clean, 'base64')[1], 0);
  assert.ok(Math.abs(liftOf(Array(8).fill(0.01)) - 10) < 0.01); assert.equal(liftOf([]), 30);
});
test('what ffmpeg and Whisper are told', () => {
  assert.deepEqual(soundIn('  Duration: 01:02:03.50, start\n  Stream #0:0: Audio: mp3, 44100 Hz, stereo'), { rate: 44100, seconds: 3723.5 }); assert.equal(soundIn('Stream #0:0: Video: h264'), null);
  assert.equal(keptAt(8000), 8000); assert.equal(keptAt(22050), 22050); assert.equal(keptAt(48000), 32000);
  const g = graph(2, 16000, 5); assert.match(g, /\[i0\]\[i1\]concat=n=2/); assert.match(g, /volume=5\.0dB,afftdn.*volume=-5\.0dB,atrim=start=0\.025/);
  assert.equal(modelName('C:\\x\\ggml-small.en.bin'), 'small.en'); assert.ok(whisperArgs('ggml-large-v3-turbo-q5_0.bin', 'en-US', '', ['0.wav']).join(' ').includes('-dtw large.v3.turbo'));
  assert.ok(whisperArgs('m', 'en-US', 'Faust', ['0.wav']).includes('Faust')); assert.ok(!whisperArgs('m', 'en-US', '', ['0.wav']).includes('--prompt'));
});
test('the path of your own file is known on Windows too', () => {
  assert.ok(elsewhere('C:\\Users\\Ada\\talk.mp3') && elsewhere('/his/talk.mp3') && !elsewhere('key as recorded.mp3'));
  assert.deepEqual({ ...orderOf('a', 'en-US', { terms: ' ', whisper: false }) }, { path: 'a', language: 'en-US' }); assert.equal(orderOf('a', 'en-US', { terms: '', whisper: true }).engine, 'whisper');
});

/** ffmpeg gives four seconds of a tone at whatever rate it is asked for; whisper-cli writes two words. */
function tools(c: TestContext, whisper = '') {
  const home = mkdtempSync(join(tmpdir(), 'tools-test-')); c.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (path: string, text: string) => { writeFileSync(join(home, path), `#!${process.execPath}\n${text}`); chmodSync(join(home, path), 0o755); };
  mkdirSync(join(home, 'whisper/Release'), { recursive: true }); mkdirSync(join(home, 'between')); writeFileSync(join(home, 'ggml-small.en.bin'), ''); writeFileSync(join(home, 'his.mp3'), '');
  const win = obsidian.Platform.isWin ? '.exe' : '';
  put(`ffmpeg${win}`, `const fs = require('fs'), a = process.argv.slice(2), tone = (rate, ch) => { const s = new Int16Array(rate * 4 * ch); for (let i = 0; i < s.length; i++) s[i] = Math.sin(i / 9) * 9000; return Buffer.from(s.buffer); };
if (a[0] === '-hide_banner') { process.stderr.write(a[2].includes('film') ? 'Stream #0:0: Video: h264' : 'Duration: 00:00:04.00, start\\n Stream #0:0: Audio: mp3, 44100 Hz, mono'); process.exit(1); }
if (a.at(-1) === 'pipe:1') process.stdout.write(tone(8000, 1)); else { const n = a.filter((x) => x === '-i').length; fs.writeFileSync(a.find((x) => x.endsWith('.m4a')), 'sound'); fs.writeFileSync(a.at(-1), Buffer.concat(Array(n).fill(tone(16000, 2)))); console.log('out_time_us=2000000'); }`);
  put(`whisper/Release/whisper-cli${win}`, `const fs = require('fs'), a = process.argv.slice(2); fs.writeFileSync(${JSON.stringify(join(home, 'asked'))}, a.join('\\n')); ${whisper}
for (const f of a.filter((_, i) => a[i - 1] === '-f')) { console.error('main: processing \\'' + f + '\\''); if ((fs.readFileSync(f).length - 44) % 128000) process.exit(3); console.error('whisper_print_progress_callback: progress = 100%'); fs.writeFileSync(f.replace('.wav', '.json'), JSON.stringify({ transcription: [{ offsets: { from: 0 }, tokens: [{ text: ' Two', t_dtw: 100 }, { text: ' lamps.', t_dtw: 150 }] }] })); }`);
  return { home, t: find(home), go: (order: object, files: string[], stopped = () => false, parts: number[] = []) => make(find(home), files, join(home, 'out'), join(home, 'between'), 'his.mp3', { path: 'x', language: 'en-US', ...order }, { at: (p: number) => parts.push(p), hold: () => {}, stopped }) };
}
test('the two programs and the model are found in the folder, also where a zip made folders of its own', (c) => {
  const s = tools(c); assert.equal(s.t.ffmpeg, join(s.home, 'ffmpeg')); assert.equal(s.t.whisper, join(s.home, 'whisper/Release/whisper-cli')); assert.equal(s.t.model, join(s.home, 'ggml-small.en.bin'));
  writeFileSync(join(s.home, 'ggml-large-v3-turbo.bin'), ''); assert.ok(find(s.home).model.endsWith('turbo.bin')); assert.equal(find(join(s.home, 'nowhere')).model, null);
});
test('two files become one tape with its words, loudness and parts', async (c) => {
  const s = tools(c), parts: number[] = [], tape = await s.go({ terms: 'Faust, yoginī' }, [join(s.home, 'his.mp3'), join(s.home, 'his.mp3')], undefined, parts);
  // Eight seconds are one stretch for Whisper; the second file begins five seconds or more before the end only in longer ones.
  assert.equal(tape.seconds, 8); assert.equal(JSON.stringify(tape.parts), '[[0,"his.mp3"],[4,"his.mp3"]]'); assert.equal(tape.words.at(-1)[2], 'lamps.');
  assert.equal(Buffer.from(tape.raw, 'base64').length, 80); assert.ok(parts.every((p, i) => !i || p > parts[i - 1]) && parts.at(-1)! <= 1); assert.match(tape.by, /Whisper small\.en/); assert.equal(tape.cleaned, true);
});
test('no sound, or Whisper failing, is said in plain words; a stop is one', async (c) => {
  const s = tools(c, 'console.error("no model"); process.exit(2);');
  await assert.rejects(s.go({}, [join(s.home, 'film.mp4')]), /finds no sound in film\.mp4/); await assert.rejects(s.go({}, [join(s.home, 'his.mp3')]), /Whisper stopped: no model/); await assert.rejects(s.go({}, [join(s.home, 'his.mp3')], () => true), /Stopped/);
});
test('on Windows the programs end in .exe, and Whisper is told plain letters and short names only', async (c) => {
  Object.assign(obsidian.Platform, { isWin: true, isMacOS: false }); c.after(() => Object.assign(obsidian.Platform, { isWin: false, isMacOS: true }));
  const s = tools(c), tape = await s.go({ terms: 'Kuṇḍalinī, yoginī' }, [join(s.home, 'his.mp3')]), asked = readFileSync(join(s.home, 'asked'), 'utf8').split('\n');
  assert.ok(asked.includes('Kundalini, yogini')); assert.ok(asked.includes('../ggml-small.en.bin')); assert.ok(asked.includes('0.wav')); assert.ok(asked.includes('-t'));
  assert.equal(readTape(JSON.stringify(tape)).words.length, 2); assert.ok(existsSync(join(s.home, 'out.m4a')));
});
