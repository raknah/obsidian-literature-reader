// Literature Reader: a recording is written down by a program of its own. Here a small script stands in for it.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adapter, FileSystemAdapter } from './adapter.ts';
import { ordered, readTape } from '../src/core/tape.ts';

const { Tapes } = adapter<any>('src/literature-reader/tapes.ts'), { Recording } = adapter<any>('src/literature-reader/tape-engine.ts');
const MADE = '{"v":1,"by":"stand-in","language":"en-US","source":"his.wav","seconds":4,"words":[[0,50,"One"],[60,90,"two."]],"rate":10,"raw":"AAAA","clean":"AAAA","cleaned":true}';
const GOOD = `echo '{"part":0.5,"doing":"transcribing"}'\nprintf %s '${MADE}' > "$3.json"; printf sound > "$3.m4a"\necho '{"done":true,"seconds":4,"words":2}'`;
function start(t: TestContext, body: string, names = ['a.tape']) {
  const home = mkdtempSync(join(tmpdir(), 'tape-test-')), his = join(home, 'his.wav'), root = join(home, 'vault');
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(root); writeFileSync(his, 'his sound'); writeFileSync(join(home, 'reader-tape'), `#!/bin/sh\necho "$@" >> "${home}/asked"\n${body}\n`); chmodSync(join(home, 'reader-tape'), 0o755);
  const disk = Object.assign(new FileSystemAdapter(root), { exists: async (p: string) => existsSync(join(root, p)), readBinary: async (p: string) => { const b = readFileSync(join(root, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, rename: async (a: string, b: string) => renameSync(join(root, a), join(root, b)), list: async () => ({ files: readdirSync(root), folders: [] }), read: async (p: string) => readFileSync(join(root, p), 'utf8'), write: async (p: string, s: string) => writeFileSync(join(root, p), s), append: async (p: string, s: string) => appendFileSync(join(root, p), s) });
  const files = names.map((path) => { writeFileSync(join(root, path), ordered('his.wav', { path: his, language: 'en-US', terms: 'wick' })); return { path }; });
  const tapes = new Tapes({ vault: { adapter: disk, read: async (f: any) => readFileSync(join(root, f.path), 'utf8'), modify: async (f: any, s: string) => writeFileSync(join(root, f.path), s), getFiles: () => readdirSync(root).map((path) => ({ path, extension: path.split('.').pop(), stat: { size: readFileSync(join(root, path)).length } })) } }, () => 'apple'), done: string[] = [];
  tapes.folder = () => home; tapes.done = (f: any) => { done.push(f.path); };
  return { home, his, root, files, tapes, done, text: (p: string) => readFileSync(join(root, p), 'utf8'), asked: () => readFileSync(join(home, 'asked'), 'utf8').trim().split('\n') };
}

test('the transcript takes the place of the order, the sound lies beside it, your own file is as it was', async (t) => {
  const s = start(t, GOOD), parts: number[] = [];
  s.tapes.on(() => { const w = s.tapes.going.get('a.tape'); if (w) parts.push(w.part); });
  assert.ok(s.tapes.waiting(s.files[0], s.text('a.tape')));
  await s.tapes.start(s.files[0]);
  const made = readTape(s.text('a.tape'));
  assert.equal(made.order, undefined); assert.equal(made.words.length, 2); assert.ok(!s.tapes.waiting(s.files[0], s.text('a.tape')));
  assert.deepEqual(readdirSync(s.root).sort(), ['a.m4a', 'a.tape']); assert.equal(readFileSync(s.his, 'utf8'), 'his sound');
  assert.ok(parts.includes(0.5)); assert.deepEqual(s.done, ['a.tape']); assert.equal(s.tapes.why(s.files[0]), null); assert.equal(s.tapes.going.size, 0);
  assert.match(s.asked()[0], /--language en-US --name his\.wav --engine apple$/);
  assert.equal(await (await s.tapes.sound(s.files[0])).text(), 'sound');
});
test('what goes wrong is said, and the order stays, so that you can begin again', async (t) => {
  const s = start(t, `echo '{"error":"This sound cannot be read."}'; exit 1`), before = s.text('a.tape');
  await s.tapes.start(s.files[0]);
  assert.equal(s.tapes.why(s.files[0]), 'This sound cannot be read.'); assert.equal(s.text('a.tape'), before); assert.deepEqual(readdirSync(s.root), ['a.tape']); assert.deepEqual(s.done, []);
  rmSync(s.his); await s.tapes.start(s.files[0]);
  assert.match(s.tapes.why(s.files[0]), /is not there any more/); assert.equal(s.asked().length, 1);
});
test('one after the other; a stop ends the one that runs, and the next goes on', async (t) => {
  const s = start(t, `if [ "$(wc -l < "$(dirname "$0")/asked")" -eq 1 ]; then echo '{"part":0.1,"doing":"reading"}'; exec sleep 20; fi\n${GOOD}`, ['a.tape', 'b.tape']);
  const a = s.tapes.start(s.files[0]), b = s.tapes.start(s.files[1]);
  await new Promise<void>((ok) => { s.tapes.on(() => { if (s.tapes.going.get('a.tape')?.part) ok(); }); });
  assert.equal(s.tapes.going.get('b.tape').since, 0);
  s.tapes.going.get('a.tape').stop();
  await a; await b;
  assert.equal(s.tapes.why(s.files[0]), 'Stopped.'); assert.deepEqual(s.done, ['b.tape']); assert.ok(readTape(s.text('a.tape')).order);
});
test('the sound goes where its transcript goes, and never over another', async (t) => {
  const s = start(t, GOOD); await s.tapes.start(s.files[0]);
  for (const d of ['mac-00aa11', 'ios-22bb33']) writeFileSync(join(s.root, `a.${d}.corrections`), d);
  await s.tapes.moved({ path: 'z.tape' }, 'a.tape');
  assert.equal(s.text('z.mac-00aa11.corrections'), 'mac-00aa11'); assert.equal(s.text('z.ios-22bb33.corrections'), 'ios-22bb33'); assert.ok(!existsSync(join(s.root, 'a.mac-00aa11.corrections')));
  writeFileSync(join(s.root, 'y.mac-00aa11.corrections'), 'his others');
  assert.ok(existsSync(join(s.root, 'z.m4a')) && !existsSync(join(s.root, 'a.m4a')));
  writeFileSync(join(s.root, 'y.m4a'), 'another'); await s.tapes.moved({ path: 'y.tape' }, 'z.tape');
  assert.equal(s.text('y.mac-00aa11.corrections'), 'his others'); assert.equal(s.text('y.mac-00aa11 2.corrections'), 'mac-00aa11'); assert.ok(!existsSync(join(s.root, 'z.mac-00aa11.corrections')));
  assert.equal(s.text('y.m4a'), 'another'); assert.ok(existsSync(join(s.root, 'z.m4a')));
});

test('the time in a link leads to the passage it was taken from', async () => {
  const words: [number, number, string][] = [];
  for (let i = 0, t = 0.4; i < 1800; i++, t += i % 9 ? 0.53 : 1.21) words.push([Math.round(t * 100), Math.round((t + 0.4) * 100), i % 9 === 8 ? 'end.' : 'word']);
  const doc = await Recording.open(new TextEncoder().encode(JSON.stringify({ v: 1, by: 'x', language: 'en-US', source: 'a.wav', seconds: 1400, words, rate: 10, raw: '', clean: '' })).buffer);
  assert.ok(doc.all.length > 40);
  for (const p of doc.all) { const at = doc.printedAt(doc.label(p.page, { item: p.item, offset: 0 }).text); assert.deepEqual(at, doc.spot(p.from)); }
});

test('what was added on a phone is written down by itself once its sound is there; what lies elsewhere on this Mac waits for you', async (t) => {
  const s = start(t, GOOD, ['a.tape']), order = ordered('memo.m4a', { path: 'b as recorded.m4a', language: 'en-US' });
  writeFileSync(join(s.root, 'b.tape'), order);
  await s.tapes.arrived(); assert.equal(s.tapes.going.size, 0);
  writeFileSync(join(s.root, 'b as recorded.m4a'), 'memo');
  const over = new Promise<void>((ok) => { s.tapes.done = (f: any) => { s.done.push(f.path); ok(); }; });
  await s.tapes.arrived(); await s.tapes.arrived(); await over;
  assert.deepEqual(s.done, ['b.tape']); assert.equal(s.asked().length, 1); assert.ok(s.asked()[0].startsWith(`make ${join(s.root, 'b as recorded.m4a')} `));
  assert.ok(readTape(s.text('a.tape')).order); assert.equal(s.text('b as recorded.m4a'), 'memo');
});
test('while it waits for the Mac, what you added on the phone can be heard as it is', async (t) => {
  const s = start(t, GOOD, ['a.tape']), f = { path: 'b.tape' }; writeFileSync(join(s.root, 'b.tape'), ordered('memo.m4a', { path: 'b as recorded.m4a', language: 'en-US' }));
  s.tapes.app.vault.adapter.getResourcePath = (p: string) => `app://${p}`;
  assert.equal((await s.tapes.original(f)).length, 0); writeFileSync(join(s.root, 'b as recorded.m4a'), 'memo');
  assert.deepEqual([...await s.tapes.original(f)], ['app://b as recorded.m4a']); assert.equal((await s.tapes.original(s.files[0])).length, 0);
});
test('several files are handed over in their order, and one that is gone is named', async (t) => {
  const s = start(t, GOOD), two = join(s.home, 'his 2.wav'); writeFileSync(two, 'more');
  writeFileSync(join(s.root, 'a.tape'), ordered('his.wav and 1 more', { path: s.his, and: [two], language: 'en-US' }));
  await s.tapes.start(s.files[0]); assert.match(s.asked()[0], /his\.wav \S+ --and .*his 2\.wav --language en-US --name his\.wav and 1 more/);
  writeFileSync(join(s.root, 'a.tape'), ordered('x', { path: s.his, and: [two], language: 'en-US' })); rmSync(two); await s.tapes.start(s.files[0]);
  assert.match(s.tapes.why(s.files[0]), /his 2\.wav is not there any more/); assert.equal(s.asked().length, 1);
});
test('the parts bear the names you know, not those of the copies', async (t) => {
  const s = start(t, GOOD.replace('"cleaned":true}', '"cleaned":true,"parts":[[0,"b as recorded.mp3"],[2,"b as recorded 2.mp3"]]}')); writeFileSync(join(s.home, '2.wav'), 'x');
  writeFileSync(join(s.root, 'a.tape'), ordered('x', { path: s.his, and: [join(s.home, '2.wav')], names: ['Talk 1.mp3', 'Talk 2.mp3'], language: 'en-US' })); await s.tapes.start(s.files[0]);
  assert.deepEqual(readTape(s.text('a.tape')).parts, [[0, 'Talk 1.mp3'], [2, 'Talk 2.mp3']]);
});
test('files from a phone wait until all of them have come', async (t) => {
  const s = start(t, GOOD); writeFileSync(join(s.root, 'b.tape'), ordered('m', { path: 'b as recorded.mp3', and: ['b as recorded 2.mp3'], language: 'en-US' })); writeFileSync(join(s.root, 'b as recorded.mp3'), 'one');
  s.tapes.app.vault.adapter.getResourcePath = (p: string) => p;
  const asked: string[] = []; s.tapes.start = async (f: any) => { asked.push(f.path); }; s.tapes.missing = () => null;
  const files = [{ path: 'b.tape', extension: 'tape', stat: { size: 200 } }]; s.tapes.app.vault.getFiles = () => files;
  await s.tapes.arrived(); assert.deepEqual(asked, []); writeFileSync(join(s.root, 'b as recorded 2.mp3'), 'two'); await s.tapes.arrived(); assert.deepEqual(asked, ['b.tape']);
  assert.equal((await s.tapes.original(files[0])).length, 2);
});
test('a recording of several files has them as its contents, the minutes under them', async () => {
  const words = Array.from({ length: 700 }, (_, i) => [i * 100, i * 100 + 60, i % 12 === 11 ? 'end.' : `w${i}`]), open = (more: object): Promise<any> => Recording.open(new TextEncoder().encode(JSON.stringify({ v: 1, by: '', language: 'en', source: 's', seconds: 700, words, rate: 10, raw: '', clean: '', ...more })).buffer);
  const r = await open({ parts: [[0, 'Talk_1.mp3'], [400, 'Talk_2.mp3']] });
  assert.deepEqual([...r.outline.filter((h: any) => !h.depth).map((h: any) => h.title)], ['Talk 1', 'Talk 2']); assert.deepEqual([...r.outline.map((h: any) => h.depth)], [0, 1, 1, 0, 1]);
  const at = r.outline.find((h: any) => h.title === 'Talk 2'); assert.equal(r.time(at.page, at.at), 400);
  assert.ok((await open({})).outline.every((h: any) => h.depth === 0));
});
test('Apple\'s recogniser writes it down; Whisper only where you set it up and chose it, and never in silence without it', async (t) => {
  const s = start(t, GOOD); assert.equal(s.tapes.whisper(), 'no'); s.tapes.engine = () => 'whisper'; assert.equal(s.tapes.whisper(), 'no');
  s.tapes.tools = () => ({ ffmpeg: null, whisper: '/w', model: '/m.bin' }); assert.equal(s.tapes.whisper(), 'ask');
  await s.tapes.start(s.files[0]); assert.match(s.asked()[0], /--engine apple$/);
  rmSync(join(s.root, 'a.m4a')); writeFileSync(join(s.root, 'a.tape'), ordered('his.wav', { path: s.his, language: 'en-US', engine: 'whisper', terms: 'wick' })); await s.tapes.start(s.files[0]); assert.match(s.asked()[1], /--engine whisper --model \/m\.bin --terms wick$/);
  s.tapes.tools = () => ({ ffmpeg: null, whisper: null, model: null }); rmSync(join(s.root, 'a.m4a')); writeFileSync(join(s.root, 'a.tape'), ordered('his.wav', { path: s.his, language: 'en-US', engine: 'whisper' })); await s.tapes.start(s.files[0]);
  assert.match(s.tapes.why(s.files[0]), /Whisper was chosen .* not on this Mac/); assert.equal(s.asked().length, 2); assert.ok(readTape(s.text('a.tape')).order);
  rmSync(join(s.home, 'reader-tape')); assert.match(s.tapes.missing(), /Settings > Literature Reader/); assert.equal(s.tapes.whisper(), 'always');
  s.tapes.tools = () => ({ ffmpeg: '/f', whisper: '/w', model: '/m' }); assert.equal(s.tapes.missing(), null);
});

test('a click anywhere in a sentence goes to where that sentence begins, in every passage of every section', async () => {
  // Sentences of 7 words, a word a second, over three sections.
  const words = Array.from({ length: 800 }, (_, i) => [i * 100, i * 100 + 60, i % 7 === 6 ? 'end.' : `w${i}`]);
  const doc = await Recording.open(new TextEncoder().encode(JSON.stringify({ v: 1, by: 'x', language: 'en-US', source: 'a.wav', seconds: 800, words, rate: 10, raw: '', clean: '' })).buffer);
  let tried = 0;
  for (const p of doc.all) for (let n = p.first; n < p.last; n++) for (const offset of [p.starts[n - p.first], p.starts[n - p.first] + 1]) {
    // A passage may begin in the middle of a sentence; then the click goes to where the passage begins.
    assert.equal(doc.lineAt(p.page, { item: p.item, offset }), Math.max(n - (n % 7), p.first), `word ${n}`); tried++;
  }
  assert.equal(tried, 1600); assert.ok(doc.pages > 2);
});

test('a sound of yours that lies where the made one belongs is never touched; one from an earlier attempt does not stand in the way', async (t) => {
  const s = start(t, GOOD); writeFileSync(join(s.root, 'a.m4a'), 'his own recording');
  await s.tapes.start(s.files[0]);
  assert.match(s.tapes.why(s.files[0]), /^a\.m4a is in the way/); assert.equal(s.text('a.m4a'), 'his own recording'); assert.ok(readTape(s.text('a.tape')).order); assert.ok(!existsSync(join(s.home, 'asked')), 'said before the hours of work');
  // It comes there while the work goes on.
  rmSync(join(s.root, 'a.m4a')); writeFileSync(join(s.home, 'reader-tape'), `#!/bin/sh\nprintf 'his own recording' > "${s.root}/a.m4a"\n${GOOD}\n`);
  await s.tapes.start(s.files[0]); assert.match(s.tapes.why(s.files[0]), /in the way/); assert.equal(s.text('a.m4a'), 'his own recording');
  // All ends after the sound and before the transcript: the next attempt takes its own sound for what it is.
  const c = start(t, GOOD), modify = c.tapes.app.vault.modify; c.tapes.app.vault.modify = async (f: any, text: string) => { if (!readTape(text).order) throw new Error('The Mac went off.'); await modify(f, text); };
  await c.tapes.start(c.files[0]); assert.equal(c.text('a.m4a'), 'sound'); assert.ok(readTape(c.text('a.tape')).order);
  c.tapes.app.vault.modify = modify; await c.tapes.start(c.files[0]); assert.equal(c.tapes.why(c.files[0]), null); assert.equal(readTape(c.text('a.tape')).words.length, 2);
});
test('a recording you delete while it is written down does not come back, nor does its folder', async (t) => {
  for (const path of ['a.tape', 'talk/a.tape']) {
    const s = start(t, `echo '{"part":0.1,"doing":"reading"}'; exec sleep 20`, []), f = { path }, top = path.split('/')[0];
    if (top !== path) mkdirSync(join(s.root, top)); writeFileSync(join(s.root, path), ordered('his.wav', { path: s.his, language: 'en-US' }));
    const run = s.tapes.start(f); await new Promise<void>((ok) => { s.tapes.on(() => { if (s.tapes.going.get(path)?.part) ok(); }); });
    rmSync(join(s.root, top), { recursive: true }); s.tapes.deleted(top); await run;
    assert.deepEqual(readdirSync(s.root), []); assert.equal(s.tapes.going.size, 0); assert.equal(s.tapes.why(f), null); assert.deepEqual(s.done, []);
  }
  // Nobody has told of it.
  const s = start(t, ''); writeFileSync(join(s.home, 'reader-tape'), `#!/bin/sh\nrm "${s.root}/a.tape"\n${GOOD}\n`); await s.tapes.start(s.files[0]);
  assert.deepEqual(readdirSync(s.root), []); assert.deepEqual(s.done, []);
});
test('what was added on a phone goes where its transcript goes, all of it, and never over another', async (t) => {
  const s = start(t, GOOD), order = { path: 'b as recorded.m4a', and: ['b as recorded 2.m4a'], language: 'en-US' }; for (const d of ['x', 'y']) mkdirSync(join(s.root, d));
  const go = async (from: string, to: string): Promise<string[]> => { renameSync(join(s.root, from, 'b.tape'), join(s.root, to, 'b.tape')); await s.tapes.moved({ path: join(to, 'b.tape') }, join(from, 'b.tape')); return readdirSync(join(s.root, to)).sort(); };
  writeFileSync(join(s.root, 'x/b.tape'), ordered('m', order)); writeFileSync(join(s.root, 'x/b as recorded.m4a'), 'one'); writeFileSync(join(s.root, 'x/b as recorded 2.m4a'), 'two'); writeFileSync(join(s.root, 'y/b as recorded.m4a'), 'his other');
  assert.deepEqual(await go('x', 'y'), ['b as recorded 2 2.m4a', 'b as recorded 2.m4a', 'b as recorded.m4a', 'b.tape']); assert.equal(s.text('y/b as recorded.m4a'), 'his other');
  const now = readTape(s.text('y/b.tape')).order!; assert.deepEqual([now.path, ...now.and!].map((p) => s.text(`y/${p}`)), ['one', 'two']); assert.deepEqual(readdirSync(join(s.root, 'x')), []);
  mkdirSync(join(s.root, 'z')); await go('y', 'z'); await s.tapes.start({ path: 'z/b.tape' }); assert.equal(s.tapes.why({ path: 'z/b.tape' }), null); assert.match(s.asked()[0], /z\/b as recorded.*--and .*z\/b as recorded/);
});
test('what an end in the middle of the work left in the folder for passing things is taken away after two days; nothing else there is', async (t) => {
  const s = start(t, GOOD), tmp = join(s.home, 'tmp'), was = process.env.TMPDIR, old = new Date(Date.now() - 3 * 24 * 3600 * 1000); mkdirSync(tmp); process.env.TMPDIR = tmp; t.after(() => { if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was; });
  for (const [name, at] of [['literature-reader-aB3xYz', old], ['literature-reader-aB3xY1', new Date()], ['literature-reader-notes-of-his', old], ['other-aB3xYz', old]] as const) { mkdirSync(join(tmp, name)); writeFileSync(join(tmp, name, 'tape.caf'), 'x'); utimesSync(join(tmp, name, 'tape.caf'), at, at); utimesSync(join(tmp, name), at, at); }
  // A long file is still written there: the folder itself does not change by that.
  mkdirSync(join(tmp, 'literature-reader-aB3xY2')); writeFileSync(join(tmp, 'literature-reader-aB3xY2', 'tape.caf'), 'x'); utimesSync(join(tmp, 'literature-reader-aB3xY2'), old, old); writeFileSync(join(tmp, 'literature-reader-aB3xY3'), 'a file'); utimesSync(join(tmp, 'literature-reader-aB3xY3'), old, old);
  await s.tapes.tidy(); assert.deepEqual(readdirSync(tmp).sort(), ['literature-reader-aB3xY1', 'literature-reader-aB3xY2', 'literature-reader-aB3xY3', 'literature-reader-notes-of-his', 'other-aB3xYz']);
});
test('the program is told where Whisper was found, and only when it is to use it', async (t) => {
  const s = start(t, `echo "[$READER_TAPE_WHISPER]" >> "$(dirname "$0")/told"\n${GOOD}`); s.tapes.tools = () => ({ ffmpeg: null, whisper: '/opt/local/bin/whisper-cli', model: '/m.bin' }); await s.tapes.start(s.files[0]);
  writeFileSync(join(s.root, 'a.tape'), ordered('his.wav', { path: s.his, language: 'en-US', engine: 'whisper', sound: 5 })); await s.tapes.start(s.files[0]);
  assert.equal(readFileSync(join(s.home, 'told'), 'utf8'), '[]\n[/opt/local/bin/whisper-cli]\n');
});
