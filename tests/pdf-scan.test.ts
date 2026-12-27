// Literature Reader: scans without text (design section 6). The pages here are made up; no book is quoted.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { around, firstIn, fromHocr, isScan, readScan, scanItems, scanPath, scanWords, sure } from '../src/core/pdf-scan.ts';
import { unseen } from '../src/core/pdf-ink.ts';
import { rows } from '../src/core/pdf-shape.ts';
import { linesIn, quote, Vocabulary, type Span, type TextItem } from '../src/core/pdf-text.ts';
import { findCallouts } from '../src/core/pdf-callout.ts';
import { adapter, notices } from './adapter.ts';
import { COLORS, lib, reading, reset, rest } from './literature-reader.ts';
import { vault } from './pdf-vault.ts';

const { Scans, languagesOf } = adapter<any>('src/literature-reader/scans.ts');
const Reader = (adapter<any>('src/literature-reader/main.ts')).default;
beforeEach(async () => { await reset(); notices.length = 0; });

type W = [string, number?];
/** Tesseract's page: 1000 px wide, lines 40 px apart, 20 px a letter. */
const hocr = (...lines: W[][]): string => `<div class='ocr_page'>${lines.map((l, i) => {
  let x = 100; const y = 100 + i * 40;
  return `<span class='ocr_line' id='l' title="bbox 100 ${y} 900 ${y + 30}; baseline 0 -6; x_size ${30 + i % 2}; x_descenders 6">${l.map(([s, c = 95]) => { const w = s.length * 20, at = x; x += w + 20; return `<span class='ocrx_word' id='w' title='bbox ${at} ${y} ${at + w} ${y + 24}; x_wconf ${c}'><em>${s.replace('&', '&amp;')}</em></span>`; }).join(' ')}</span>`;
}).join('\n')}</div>`;
const words = (s: string, c?: number): W[] => s.split(' ').map((w) => [w, c]);
const all = (it: TextItem[]): Span => ({ from: { item: 0, offset: 0 }, to: { item: it.length - 1, offset: it.at(-1)!.str.length } });
const Q = { dropRefs: true, hyphenated: () => false };

test('words, places and baselines come out in points; one size of type stays one size', () => {
  const l = fromHocr(hocr(words('salt & water')), 1000, 500);
  assert.deepEqual(l, [[15, [['salt', 50, 62, 40, 95], ['&', 100, 62, 10, 95], ['water', 120, 62, 50, 95]]]]);
  assert.deepEqual(new Set(fromHocr(hocr(words('one two'), words('three four'), words('five six')), 1000, 500).map((x) => x[0])).size, 1);
});
test('a passage of a scan is quoted like any other: spaces, line ends, divided words', () => {
  const it = scanItems(fromHocr(hocr(words('The kid-'), words('neys filter plasma.'), words('Then it rests.')), 1000, 500));
  assert.equal(quote(it, all(it), Q), 'The kidneys filter plasma. Then it rests.');
});
test('a page nothing certain was read on is a picture; so is an empty one', () => {
  assert.deepEqual(fromHocr(hocr(words('aA fe tI', 12), words('Ret ae', 30)), 1000, 500), []);
  assert.deepEqual(fromHocr('<div></div>', 1000, 500), []);
  assert.deepEqual(fromHocr(hocr([['|', 90], ['~', 90]]), 1000, 500), []);
});
test('one uncertain line makes a passage uncertain; an uncertain word in a good line does not', () => {
  const it = scanItems(fromHocr(hocr(words('this line was read well'), words('TAT ae fe', 20), [['the'], ['last', 20], ['line'], ['is'], ['fine']]), 1000, 500));
  const at = (a: string, b: string): Span => ({ from: { item: it.findIndex((t) => t.str === a), offset: 0 }, to: { item: it.findIndex((t) => t.str === b), offset: b.length } });
  assert.ok(sure(it, at('this', 'well'))); assert.ok(sure(it, at('last', 'last')));
  assert.ok(!sure(it, at('line', 'fine'))); assert.ok(!sure(it, at('ae', 'ae')));
  assert.ok(sure([{ str: 'text of its own', hasEOL: true, x: 0, y: 0, w: 1, h: 1 }], { from: { item: 0, offset: 0 }, to: { item: 0, offset: 4 } }));
});
test('the box around a passage leads back to its first word', () => {
  const it = scanItems(fromHocr(hocr(words('one two three'), words('four five six')), 1000, 500)), w = scanWords(it, { w: 500, h: 700 }), from = it.findIndex((t) => t.str === 'two');
  const b = around(rows(w, { from: { item: from, offset: 0 }, to: { item: from, offset: 3 } }));
  assert.equal(firstIn(w, b), from); assert.equal(firstIn(w, { x: 0.9, y: 0.9, w: 0.01, h: 0.01 }), -1);
});
test('a cover and a few plates are no scan; the file is only taken for the PDF it was made from', () => {
  assert.ok(!isScan(4, 503)); assert.ok(!isScan(16, 366)); assert.ok(isScan(11, 11)); assert.ok(isScan(40, 200)); assert.ok(!isScan(0, 0));
  const f = JSON.stringify({ v: 1, pdf: 'k', by: 't', languages: 'eng', pages: { 1: [[10, [['a', 1, 2, 3, 90]]]], 2: [] } });
  assert.ok(readScan(f, 'k')); assert.equal(readScan(f, 'other'), null); assert.equal(readScan('{', 'k'), null); assert.equal(readScan('null', 'k'), null);
  assert.equal(readScan(f.replace('90', '"x"'), 'k'), null); assert.equal(readScan(f.replace('"1"', '"0"'), 'k'), null);
  assert.equal(scanPath('a/b.c.PDF'), 'a/b.c.text.json');
});

test('text that lies unseen over a scan is told from print', () => {
  const O = { save: 1, restore: 2, setTextRenderingMode: 3, showText: 4 }, un = (...s: [number, number?][]): boolean => unseen(s.map((x) => x[0]), s.map((x) => [x[1]]), O);
  assert.ok(un([3, 3], [4], [4])); assert.ok(!un([4], [4])); assert.ok(!un()); assert.ok(!un([1], [3, 3], [4], [2], [4], [4]));
});

const line = (s: string, y: number): TextItem => ({ str: s, hasEOL: true, x: 10, y, w: 100, h: 10 });
test('hyphens a scan has lost at the line end: joined when the whole word stands elsewhere', () => {
  const v = new Vocabulary();
  v.add(['a hierophany is one', 'the hierophany was here', 'it can not be', 'we can go on', 'you may not go on', 'and cannot do it', 'who cannot do it'].map((s, i) => line(s, i * 20)));
  const it = [line('every hiero', 0), line('phany here', 20)], can = [line('you can', 0), line('not go', 20)], o = { ...Q, divided: v.divided };
  assert.equal(quote(it, all(it), o), 'every hierophany here');
  assert.equal(quote(can, all(can), o), 'you can not go'); // both halves are words of their own
  assert.equal(quote(it, all(it), Q), 'every hiero phany here');
});
test('a verse read as Latin is told from names, speakers and foreign words', () => {
  const v = new Vocabulary(); v.add(['so it is said in the book', 'and it is said in the world', 'as it is said in the book too'].map((s, i) => line(s, i * 20)));
  for (const s of ['STH Sell ASIA |', 'firedaTAAI | TAYa', 'TAG anad:']) assert.ok(v.nonsense(s), s);
  for (const s of ['it is said in the book', 'JOHN: Quite unlikely, sir', 'BLANC, Alberto Carlo', 'McNamara, Zürich', 'āsane śayane sthitvā', 'THE SACRED', 'RHR']) assert.ok(!v.nonsense(s), s);
  const it = [line('first', 0), line('second', 20), line('third', 40)];
  assert.deepEqual(linesIn(it, { from: { item: 1, offset: 2 }, to: { item: 1, offset: 3 } }), ['second']);
});

/** A PDF of `n` empty pages, and a Tesseract that says what `say` says of each picture, in the order they come. */
function scanning(files: Record<string, string>, n: number, say: (k: number) => string | Promise<string>) {
  const app = vault({ 'a/s.pdf': 'scan', ...files }); lib.pages = n; lib.text = null;
  const kept = new Map<string, string>(), ad = app.vault.adapter; let k = 0; const asked: string[] = [];
  Object.assign(ad, { exists: async (p: string) => kept.has(p), read: async (p: string) => kept.get(p), write: async (p: string, t: string) => { kept.set(p, t); }, rename: async (a: string, b: string) => { kept.set(b, kept.get(a)!); kept.delete(a); } });
  const find = async () => ({ version: '5.5', languages: ['deu', 'eng'], read: async (_p: ArrayBuffer, l: string) => { asked.push(l); return say(++k); } });
  const s = new Scans(app, () => 'eng'); s.find = find;
  return { app, s, kept, asked, find, pdf: app.file('a/s.pdf') };
}
const PAGE = hocr(words('We attempt to bridge the gap'));

test('languages: what is installed of what you ask for', () => {
  assert.equal(languagesOf('eng+deu', ['deu', 'eng']), 'eng+deu'); assert.equal(languagesOf('ell, eng', ['eng']), 'eng'); assert.equal(languagesOf('', ['deu']), 'deu'); assert.equal(languagesOf('../x -c', ['eng']), 'eng');
});
test('all pages are read and kept beside the PDF; the PDF is not touched; a failed page is left for the next time', async () => {
  const t = scanning({}, 6, (k) => { if (k === 3) throw new Error('no'); return PAGE; }), told: number[] = [];
  const g = await t.s.read(t.pdf, 'key', [1, 2, 3, 4, 5, 6], (p: number) => told.push(p));
  assert.deepEqual([g.done, g.failed, told.length], [6, 1, 5]); assert.deepEqual([...t.kept.keys()], ['a/s.text.json']);
  const f = await t.s.load(t.pdf, 'key'); assert.equal(Object.keys(f.pages).length, 5); assert.equal(f.by, 'tesseract 5.5');
  assert.equal(await t.s.load(t.pdf, 'another'), null); assert.equal(await t.app.vault.read(t.pdf), 'scan'); assert.equal(t.s.going.size, 0);
});
test('stopped, it keeps what it has read; read again, it adds to it', async () => {
  const t = scanning({}, 12, () => PAGE);
  const g = await t.s.read(t.pdf, 'key', Array.from({ length: 12 }, (_, i) => i + 1), () => t.s.stop(t.pdf));
  assert.ok(g.stopped); const n = Object.keys((await t.s.load(t.pdf, 'key')).pages).length; assert.ok(n > 0 && n < 12, String(n));
  await t.s.read(t.pdf, 'key', [11, 12], () => {}); assert.ok(Object.keys((await t.s.load(t.pdf, 'key')).pages).length >= n);
});
test('the file follows its PDF to a new name, and never over another', async () => {
  const t = scanning({}, 1, () => PAGE); await t.s.read(t.pdf, 'key', [1], () => {});
  t.app.vault.rename(t.pdf, 'b/new.pdf'); await t.s.moved(t.pdf, 'a/s.pdf'); assert.deepEqual([...t.kept.keys()], ['b/new.text.json']);
  t.kept.set('c/x.text.json', 'his'); t.app.vault.rename(t.pdf, 'c/x.pdf'); await t.s.moved(t.pdf, 'b/new.pdf'); assert.equal(t.kept.get('c/x.text.json'), 'his');
});

const NOTE = `---\ntype: book\npdf: "[[paper.pdf]]"\n---\n\n## Notes\n`;
/** The whole plugin on a scan of four pages. */
async function start(say: (k: number) => string | Promise<string> = () => PAGE, there = true, texts: Record<number, string> = {}) {
  const t = scanning({ 'files/paper.pdf': '', 'lit/@paper.md': NOTE }, 4, say), p = new Reader(t.app);
  p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', read: 'eng', kinds: [] }); p.saveData = async () => {}; p.wire(); p.scans.find = there ? t.find : async () => null;
  const h: any = { known: p.known.bind(p), looked: p.looked.bind(p), capture: p.capture.bind(p), edit: p.edit.bind(p), names: p.names.bind(p), writing: p.writing.bind(p), refer: p.refer.bind(p), prefs: p.prefs, data: p.data };
  const r = await reading(texts, { ...h, looked() {} }, 'files/paper.pdf'), v = r.v;
  v.file = t.app.file('files/paper.pdf'); v.leaf.view = v; v.type = 'literature-reader'; v.leaf.getViewState = () => ({ type: 'literature-reader', state: { file: v.file.path } }); v.leaf.getRoot = () => t.app.workspace.rootSplit; v.leaf.parent = { setDimension() {}, parent: { children: [1, 2] } }; t.app.leaves.push(v.leaf);
  lib.text = null; await rest(10);
  const line = (): any => v.contentEl.querySelector('.pdfr-say'), press = (s: string): void => v.contentEl.querySelectorAll('.pdfr-say button').find((b: any) => b.text === s).fire('click');
  const says = (): string => line()?.children.map((c: any) => c.text).join(' ') ?? '';
  return { ...t, p, r, v, line, says, press };
}
/** The stand-in PDF was opened with text on it; here it has none. */
const bare = (v: any): void => { for (let i = 1; i <= 4; i++) { v.doc.bare.add(i); v.doc.texts.delete(i); } };

test('a scan is offered once; "Not now" is kept for this PDF', async () => {
  const s = await start(); bare(s.v); await s.p.looked(s.v);
  assert.match(s.says(), /This is a scan/); s.press('Not now');
  assert.equal(s.line(), null); assert.ok(s.v.state.unread);
  await s.p.looked(s.v); assert.equal(s.line(), null);
});
test('without Tesseract nothing is offered, and the command says what is missing', async () => {
  const s = await start(undefined, false); bare(s.v); await s.p.looked(s.v); assert.equal(s.line(), null);
  await s.p.recognise(s.v); assert.match(notices.join(), /Tesseract, which is not installed/); assert.equal(s.kept.size, 0);
});
test('a PDF with text is not offered anything, and the command says so', async () => {
  const long = 'A page with a text of its own on it.', s = await start(undefined, true, { 1: long, 2: long, 3: long, 4: long }); await s.p.looked(s.v); assert.equal(s.line(), null);
  await s.p.recognise(s.v); assert.match(notices.join(), /Every page of this PDF has text/);
});
test('recognised, a passage goes to the note as words, with a box for a link, and is found again', async () => {
  const s = await start(); bare(s.v); await s.p.recognise(s.v);
  assert.equal(s.line(), null); assert.deepEqual([...s.kept.keys()], ['files/paper.text.json']); assert.ok(s.v.doc.scanned(1));
  const items = await s.v.doc.items(1), from = items.findIndex((t: TextItem) => t.str === 'attempt'), to = items.findIndex((t: TextItem) => t.str === 'bridge');
  const pg = s.v.shown(1); pg.items = items; pg.found = scanWords(items, { w: 600, h: 800 }); s.v.marked = Promise.resolve();
  const own = s.app.show('lit/@paper.md');
  s.p.capture(s.v, { kind: 'text', parts: [{ page: 1, range: { from: { item: from, offset: 0 }, to: { item: to, offset: 6 } } }] }, { color: 'idea', tags: [], words: '', above: false, quoted: 'found' });
  await s.p.settled(); await rest(5);
  const [f] = findCallouts(own.editor.text, () => true);
  assert.equal(f.quote, 'attempt to bridge'); assert.equal(f.links[0].range, undefined); assert.equal(f.links[0].rect?.length, 4); assert.equal(f.picture, undefined);
  const [at] = await s.p.marks.of(s.v.file, s.v.doc);
  assert.deepEqual([at.lost, at.page, at.range.from.item, at.range.to.item], [false, 1, from, to]);
});
test('Stop keeps what is done, and the rest is read the next time', async () => {
  const go: (() => void)[] = [], s = await start(() => new Promise((r) => { go.push(() => { r(PAGE); }); }));
  bare(s.v); const first = s.p.recognise(s.v); await rest(20);
  assert.match(s.says(), /Reading the pages/); s.p.progress(s.v.file); s.press('Stop'); assert.match(s.says(), /Stopping/);
  for (const f of go) f(); await first; assert.equal(s.line(), null); assert.equal(s.p.scans.going.size, 0); assert.equal(notices.length, 0);
});
