// Literature Reader: a text quoted in a book becomes a note of its own (reading workflow, section 7).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, notices } from './adapter.ts';
import { COLORS, reading, reset, rest } from './literature-reader.ts';
import { HIS_KINDS as DEFAULT_KINDS, vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default;
beforeEach(async () => { await reset(); notices.length = 0; });

const LIT = '---\nauthor(s): "[[Somadeva Vasudeva]]"\nyear: 2004\npdf: "[[paper.pdf]]"\n---\n\nThe [[Kubjikāmatatantra]] and [[KubMaTa]], [[Trika]].\n\n---\n\n# Highlights\n', BOOK = '---\ntitle:\nauthor(s):\ntype:\n  - "[[books]]"\nrelated:\naliases:\n---\n', NAME = '01 library/kubjikāmatatantra-I-71-80.md';
/** Your form of a passage, as a template in your vault. */
const FORM = '---\ntitle:\ntype:\n  - "[[scriptures]]"\ncreated:\nstatus:\n  - raw\naliases:\nbook:\nchapter:\nverses:\ntranslation:\nsource:\n---\n';
const LIST = 'Abbreviations KubMaTa Kubjikāmatatantra TaĀl Tantrāloka';
/** The margin stands at the right of the first page; page 4 has the list of abbreviations. */
async function start(o: { margin?: string; list?: string; files?: Record<string, string>; data?: any } = {}) {
  const app = vault({ 'files/paper.pdf': '', 'lit/@paper.md': LIT, 'useful/templates/note-book-to-read.md': BOOK, 'useful/templates/note-quoted-source.md': FORM, ...o.files }), p = new Reader(app), was = p.prefs.bind(p); p.data = o.data ?? {};
  p.prefs = () => ({ ...was(), colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', kinds: DEFAULT_KINDS, folder: 'lit', books: 'books', quoted: 'useful/templates/note-quoted-source' }); p.saveData = async () => {}; p.wire(); app.workspace.getActiveFile = () => null;
  let w: any = null; const asked: Promise<any>[] = [], open = p.newSource.bind(p);
  const source = (...a: any[]) => { asked.push(open(...a).then((x: any) => { w = x; })); };
  const r = await reading({ 1: 'Thus following proper procedure', 4: o.list ?? LIST }, { data: p.data, prefs: p.prefs, capture: p.capture.bind(p), names: p.names.bind(p), writing: p.writing.bind(p), source }, 'files/paper.pdf');
  r.v.file = app.file('files/paper.pdf'); r.v.type = 'literature-reader'; r.v.leaf.view = r.v; r.v.leaf.getViewState = () => ({ type: 'literature-reader', state: { file: r.v.file.path } }); r.v.leaf.getRoot = () => app.workspace.rootSplit; r.v.leaf.parent = {}; app.leaves.push(r.v.leaf);
  const body = r.v.shown(1).items; for (let i = 1; i < 4; i++) body.push({ str: 'the text of the page goes on here', hasEOL: true, x: 50, y: 92 + 12 * i, w: 200, h: 10 });
  if (o.margin !== undefined) body.push({ str: o.margin, hasEOL: true, x: 300, y: 94, w: 50, h: 7 });
  const s = { ...r, app, p, w: () => w, f: (l: string) => w.contentEl.all().find((e: any) => e.attrs['aria-label'] === l), ask: async () => { r.v.picked(WE); assert.equal(r.press('s'), true); await Promise.all(asked); await rest(10); return w; }, enter: async () => { s.f('Reference').fire('keydown', { key: 'Enter', preventDefault() {} }); await rest(20); await p.settled(); } };
  return s;
}
const WE = { kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 0, offset: 4 } } }] };

test('S reads the margin and the list of abbreviations; the note and the book are made', async () => {
  const s = await start({ margin: 'KubMaTa 1.71–80' }); await s.ask(); assert.deepEqual(['Reference', 'Text', 'Chapter', 'Verses', 'Translation'].map((l) => s.f(l).value), ['KubMaTa 1.71–80', 'Kubjikāmatatantra', '1', '71–80', 'Somadeva Vasudeva']); assert.ok(!s.app.all.has(NAME));
  await s.enter(); const t = s.app.text(NAME); assert.match(t, /^book: "\[\[Kubjikāmatatantra\]\]"$/m); assert.match(t, /^source: "\[\[@paper\]\]"$/m); assert.match(t, /^translation: "\[\[Somadeva Vasudeva\]\]"$/m); assert.match(t, /^status:\n  - raw$/m);
  assert.match(t, /---\n> \[!hl\|\w+\] `1\.71–80` \[\[paper\.pdf#page=1&selection=0,0,0,4&color=\w+\|↗\]\]\n> Thus\n$/); assert.match(s.app.text('01 library/books/Kubjikāmatatantra.md'), /aliases:\n  - KubMaTa/); assert.equal(s.app.text('lit/@paper.md'), LIT); assert.deepEqual(notices, []);
  assert.ok(s.app.leaves.some((l: any) => l.view.file?.path === NAME)); await s.p.refresh(s.v); assert.ok(s.v.highlights.some((h: any) => h.note.path === NAME && !h.lost));
});
test('a note for the same text, chapter and verses opens, whatever it is called; nothing is made twice', async () => {
  const there = '---\ntype: "[[scriptures]]"\nbook: "[[Kubjikāmatatantra]]"\nchapter: 1\nverses: 71-80\n---\nHis own text.\n', s = await start({ margin: 'KubMaTa 1.71–80', files: { 'x/The myth.md': there, 'books/Kubjikāmatatantra.md': '---\naliases: [KubMaTa]\n---\n' } }); await s.ask(); assert.match(s.w().contentEl.querySelector('.pdfr-there').text, /The myth/); await s.enter();
  assert.equal(s.app.all.has(NAME), false); assert.equal(s.app.text('x/The myth.md'), there); assert.ok(s.app.leaves.some((l: any) => l.view.file?.path === 'x/The myth.md')); assert.equal([...s.app.all.keys()].filter((k: any) => /Kubjik/.test(k)).length, 1);
});
test('the same name for something else: you are told in the window, and nothing is written over', async () => {
  const s = await start({ margin: 'KubMaTa 1.71–80', files: { [NAME]: 'Something else.' } }); await s.ask(); await s.enter(); assert.equal(s.app.text(NAME), 'Something else.'); assert.match(s.w().contentEl.all().map((e: any) => e.text).join(' '), /another note called kubjikāmatatantra-I-71-80/); assert.ok(!s.app.all.has('01 library/books/Kubjikāmatatantra.md'));
});
test('nothing is made before you confirm; no reference in the margin leaves the fields empty', async () => {
  const s = await start({ margin: '12' }), before = [...s.app.all.keys()]; await s.ask(); assert.deepEqual(['Reference', 'Text', 'Chapter', 'Verses'].map((l) => s.f(l).value), ['', '', '', '']); s.w().close(); assert.deepEqual([...s.app.all.keys()], before); assert.equal(s.p.data.short, undefined);
});
test('what you typed for an abbreviation is known the next time, for this PDF', async () => {
  const s = await start({ margin: 'TaSadTa 3.129' }); await s.ask(); assert.equal(s.f('Text').value, ''); s.f('Text').type('Tantrasadbhāva'); await s.enter(); assert.ok(s.app.all.has('01 library/tantrasadbhāva-III-129.md')); assert.equal(JSON.stringify(Object.values(s.p.data.short)), '[{"TaSadTa":"Tantrasadbhāva"}]');
  await s.ask(); assert.equal(s.f('Text').value, 'Tantrasadbhāva');
});
test('Kubjikāmatatantra is proposed as a book and gets the alias KubMaTa', async () => {
  const s = await start({ margin: 'KubMaTa 1.71–80' }); s.p.data.files = { ...s.p.data.files, [s.v.fingerprint]: { page: 1, y: 0, file: 'files/paper.pdf' } }; s.p.data.short = { [s.v.fingerprint]: { KubMaTa: 'Kubjikāmatatantra' } }; const note = s.app.file('lit/@paper.md');
  const names = s.p.sitting.missing(note); assert.equal(JSON.stringify(names.map((n: any) => [n.name, n.kind])), JSON.stringify([['Somadeva Vasudeva', 'entity'], ['Kubjikāmatatantra', 'book'], ['KubMaTa', 'book'], ['Trika', null]]));
  await s.p.sitting.make(note, 'KubMaTa', DEFAULT_KINDS.find((k) => k.id === 'book')); assert.match(s.app.text('01 library/books/Kubjikāmatatantra.md'), /title: Kubjikāmatatantra\n[\s\S]*aliases:\n  - KubMaTa/); assert.match(s.app.text('lit/@paper.md'), /and \[\[Kubjikāmatatantra\|KubMaTa\]\]/); assert.ok(!s.app.all.has('01 library/books/KubMaTa.md'));
});
test('the pen says what stands in the margin; on a picture there is no source', async () => {
  const s = await start({ margin: 'KubMaTa 1.71–80' }); s.v.picked(WE); assert.match(s.v.contentEl.querySelector('.pdfr-from').all().map((e: any) => e.text).join(' '), /KubMaTa 1\.71–80/); s.v.unpick(); s.v.picked({ kind: 'box', page: 1, box: { x: 0, y: 0, w: 0.5, h: 0.5 } }); assert.equal(s.v.contentEl.querySelector('.pdfr-from'), null); assert.equal(s.press('s'), false);
});
test('a title a file cannot have: the source note leads to the book that was made, and is found again', async () => {
  const s = await start({ margin: 'KubMaTa 1.71–80' }); await s.ask(); s.f('Text').type('Tantra: the Path'); await s.enter(); const made = [...s.app.all.keys()].filter((k: any) => /tantra-the-path/i.test(k) || /Tantra the Path/.test(k)); assert.equal(made.length, 2, made.join()); assert.ok(s.app.all.has('01 library/books/Tantra the Path.md'));
  const note = made.find((k: any) => !/books/.test(k)) as string; assert.match(s.app.text(note), /^book: "\[\[Tantra the Path\]\]"$/m); await s.ask(); s.f('Text').type('Tantra: the Path'); assert.match(s.w().contentEl.all().map((e: any) => e.text).join(' '), /There is a note already/);
});
test('another field, another form: a chapter and verse in brackets after the passage; the note is found again', async () => {
  const s = await start({ list: 'Rom Romans', files: { 'useful/templates/note-quoted-source.md': '' } }); s.v.shown(1).items.splice(1, 0, { str: '(Rom 8:31–39).', hasEOL: true, x: 210, y: 92, w: 60, h: 10 });
  s.v.picked({ kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 0, offset: 31 } } }] }); assert.match(s.v.contentEl.querySelector('.pdfr-from').all().map((e: any) => e.text).join(' '), /Rom 8:31–39/); s.v.unpick();
  assert.equal(s.p.sourceOf('Romans', { short: 'Rom', chapter: 8, from: '31', to: '39' }), null);
});
test('a place that is no chapter and verse makes a note that is found again', async () => {
  const s = await start({ margin: 'Republic 514a–515c' }); await s.ask(); assert.deepEqual(['Reference', 'Text', 'Chapter', 'Verses'].map((l) => s.f(l).value), ['Republic 514a–515c', 'Republic', '', '514a–515c']); await s.enter();
  const t = s.app.text('01 library/republic-514a-515c.md'); assert.match(t, /^verses: "514a-515c"$/m); assert.match(t, /^chapter:$/m); assert.match(t, /`514a–515c`/); assert.deepEqual(notices, []); await s.ask(); assert.match(s.w().contentEl.querySelector('.pdfr-there').text, /republic-514a-515c/);
});
