// Literature Reader: a new concept note from the page you read (reading workflow, section 6).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, notices } from './adapter.ts';
import { COLORS, reading, reset, rest } from './literature-reader.ts';
import { HIS_KINDS as DEFAULT_KINDS, vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default;
beforeEach(async () => { await reset(); notices.length = 0; });

const LIT = '---\nauthor(s): "[[Somadeva Vasudeva]]"\nyear: 2004\npdf: "[[paper.pdf]]"\n---\n\n# [[paper.pdf|PDF]]\n\n## Introduction\n\n---\n\n# Highlights\n';
const CONCEPT = "---\ntitle:\nauthor(s):\nyear:\nsource:\ntype:\n  - \"[[concepts]]\"\ncreated: <% tp.date.now('YYYY-MM-DD') %>\n---\n\n\n\n---\n\n# Flashcards\n", NAME = 'archive/title-analysis.md';
async function start(files: Record<string, string> = {}, state: any = {}) {
  const app = vault({ 'files/paper.pdf': '', 'lit/@paper.md': LIT, 'forms/new-concept.md': CONCEPT, ...files }), p = new Reader(app); p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', kinds: DEFAULT_KINDS, folder: 'lit', books: 'books' }); p.saveData = async (d: any) => { p.kept = JSON.stringify(d); }; p.wire();
  let w: any = null; const asked: Promise<any>[] = [], open = p.newConcept.bind(p); p.newConcept = (...a: any[]) => { const r = open(...a).then((x: any) => { w = x; }); asked.push(r); return r; };
  const r = await reading({ 1: 'We attempt to bridge the gap' }, { data: p.data, prefs: p.prefs, capture: p.capture.bind(p), names: p.names.bind(p), writing: p.writing.bind(p), concept: (v: any) => p.newConcept(v, null) }, 'files/paper.pdf');
  r.v.file = app.file('files/paper.pdf'); r.v.type = 'literature-reader'; r.v.leaf.view = r.v; r.v.leaf.getViewState = () => ({ type: 'literature-reader', state: { file: r.v.file.path } }); r.v.leaf.getRoot = () => app.workspace.rootSplit; r.v.leaf.parent = { setDimension() {}, parent: { children: [1, 2] } }; app.leaves.push(r.v.leaf); Object.assign(r.v.state, state);
  const own = app.show('lit/@paper.md'), key = (k: string, target: any = null) => { for (const x of r.v.scope.keys.filter((x: any) => !x.mods.length && x.key === k)) x.fn({ target }); }, ask = async () => { key('n'); await Promise.all(asked); return w; };
  const f = (label: string) => w.contentEl.all().find((e: any) => e.attrs['aria-label'] === label), down = (label: string, k: string) => f(label).fire('keydown', { key: k, preventDefault() {}, stopPropagation() {} }), names = () => w.contentEl.querySelectorAll('.pdfr-names button').map((b: any) => b.all().map((e: any) => e.text).filter(Boolean).join(' '));
  return { ...r, app, p, own, key, ask, f, down, names, w: () => w, done: async () => { down('Title', 'Enter'); await rest(10); await p.settled(); } };
}
const WE = { kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 0, offset: 2 } } }] };

test('N: title, file and chapter; the note has its properties and its place in the index', async () => {
  const s = await start(); await s.ask(); assert.equal(s.f('Chapter').value, 'Introduction'); s.f('Title').type('Title Analysis'); assert.equal(s.f('File').value, 'title-analysis'); await s.done();
  assert.match(s.app.text(NAME), /^title: Title Analysis$[\s\S]*Somadeva Vasudeva[\s\S]*^year: 2004$[\s\S]*^source: "\[\[@paper\]\]"$/m); assert.equal(s.own.editor.text, LIT.replace('## Introduction\n', '## Introduction\n\n### [[title-analysis|Title Analysis]]\n')); assert.equal(s.w().shut, true); assert.equal(notices.length, 0);
});
test('N is a letter while you type in the pen', async () => { const s = await start(); s.key('n', { closest: () => ({}) }); await rest(5); assert.equal(s.w(), null); });
test('the chapter comes from the PDF if it has a list, else the one used last', async () => {
  const s = await start({ 'lit/@paper.md': LIT.replace('## Introduction', '## Yoga\n\n## Introduction') }, { chapter: 'Yoga' }); await s.ask(); assert.equal(s.f('Chapter').value, 'Yoga'); s.w().close();
  s.v.doc.outline = [{ title: 'Preface', depth: 0, page: 1 }, { title: 'Later', depth: 0, page: 4 }]; await s.ask(); assert.equal(s.f('Chapter').value, 'Preface'); s.f('Chapter').fire('focus'); assert.deepEqual(s.names(), ['Yoga', 'Introduction', 'Preface', 'Later']);
  s.f('Chapter').type('lat'); assert.deepEqual(s.names(), ['Later']); s.down('Chapter', 'ArrowDown'); s.down('Chapter', 'Enter'); assert.equal(s.f('Chapter').value, 'Later'); assert.equal(s.w().shut, false);
  s.f('Title').type('Title Analysis'); await s.done(); assert.match(s.own.editor.text, /## Introduction\n\n## Later\n\n### \[\[title-analysis\|/); assert.equal(s.v.state.chapter, 'Later'); assert.match(s.p.kept, /"chapter":"Later"/);
});
test('a title that has a note: it opens and joins the index, and you are told before', async () => {
  const s = await start({ 'z/Title Analysis.md': 'Mine.\n' }), n = s.app.all.size; await s.ask(); s.f('Title').type('title analysis'); assert.match(s.w().contentEl.all().map((e: any) => e.text).join(' '), /There is a note.*Title Analysis/); await s.done();
  assert.equal(s.app.all.size, n); assert.equal(s.app.text('z/Title Analysis.md'), 'Mine.\n'); assert.match(s.own.editor.text, /### \[\[Title Analysis\|title analysis\]\]/); assert.ok(s.app.leaves.some((l: any) => l.view.file?.path === 'z/Title Analysis.md')); await s.ask(); s.f('Title').type('title analysis'); await s.done(); assert.equal(s.own.editor.text.match(/###/g)!.length, 1);
});
test('the file name follows the title until you change it yourself', async () => {
  const s = await start(); await s.ask(); s.f('Title').type('Mālinī’s Name'); assert.equal(s.f('File').value, 'mālinīs-name'); s.f('File').type('my name'); s.f('Title').type('Something else'); assert.equal(s.f('File').value, 'my name');
  s.f('File').type(''); s.f('Title').type('A third'); assert.equal(s.f('File').value, 'a-third'); s.f('File').type('my: name'); await s.done(); assert.match(s.app.text('archive/my name.md'), /^title: A third$/m); assert.match(s.own.editor.text, /\[\[my name\|A third\]\]/);
});
test('the new note opens in a tab of its own beside the PDF, cursor above # Flashcards; your next words go there', async () => {
  const s = await start(); await s.p.pairs.open(s.v.leaf, s.app.file('lit/@paper.md')); await s.ask(); s.f('Title').type('Title Analysis'); await s.done(); const v = s.app.leaves.find((l: any) => l.view.file?.path === NAME).view;
  assert.ok(s.app.leaves.includes(s.own.leaf)); assert.equal(s.own.leaf.view.file.path, 'lit/@paper.md'); assert.equal(v.leaf.opened.active, false); assert.equal(v.leaf.opened.state.mode, 'source'); assert.equal(s.app.revealed, v.leaf); assert.equal(v.focused, false);
  const t = v.editor.text, at = v.editor.at; assert.ok(at > t.indexOf('\n---\n') + 4 && at < t.indexOf('# Flashcards') - 5, String(at)); assert.equal(s.p.writing(s.v).path, NAME);
  s.p.capture(s.v, WE, { color: 'idea', tags: [], words: 'Mine.', above: false, quoted: 'found' }); await s.p.settled(); assert.match(v.editor.text, /---\n\nMine\. \[\[paper\.pdf#[^\]]*\]\]\n+---\n\n# Flashcards\n$/); assert.doesNotMatch(v.editor.text, /\n{5}/);
});
test('no title, or the name of the literature note itself: the window stays and says why', async () => {
  const s = await start(), n = s.app.all.size; await s.ask(); await s.done(); assert.equal(s.w().shut, false); assert.match(s.w().contentEl.querySelector('.pdfr-wrong').text, /title/); s.f('Title').type('@paper'); await s.done(); assert.equal(s.w().shut, false); assert.match(s.w().contentEl.querySelector('.pdfr-wrong').text, /literature note/); assert.equal(s.app.all.size, n); assert.equal(s.own.editor.text, LIT);
});
test('the note cannot be made: the window stays with what you typed; the index cannot be written: the note is there and you are told', async () => {
  const s = await start(), create = s.app.vault.create; s.app.vault.create = async () => { throw new Error('disk'); }; await s.ask(); s.f('Title').type('Title Analysis'); await s.done(); assert.equal(s.w().shut, false); assert.match(s.w().contentEl.querySelector('.pdfr-wrong').text, /disk/); assert.equal(s.own.editor.text, LIT);
  s.app.vault.create = create; s.own.editor.transaction = () => { throw new Error('editor'); }; await s.done(); assert.equal(s.w().shut, true); assert.ok(s.app.file(NAME)); assert.match(notices.join(), /title-analysis.*index/);
});
test('Enter twice makes one note and one line', async () => { const s = await start(); await s.ask(); s.f('Title').type('Title Analysis'); s.down('Title', 'Enter'); await s.done(); assert.equal(s.own.editor.text.match(/###/g)!.length, 1); assert.equal(notices.length, 0); });
test('from the literature note, with no PDF open or none at all: the note opens and the keyboard goes there', async () => {
  const s = await start({ 'lit/@book.md': '---\ntitle: Yoga\n---\n' }); s.app.leaves.splice(s.app.leaves.indexOf(s.v.leaf), 1); await s.p.newConcept(null, s.app.file('lit/@book.md')); assert.equal(s.f('Chapter').value, ''); s.f('Title').type('Title Analysis'); await s.done();
  const v = s.app.leaves.find((l: any) => l.view.file?.path === NAME).view; assert.equal(v.focused, true); assert.match(s.app.text('lit/@book.md'), /---\n\n### \[\[title-analysis\|Title Analysis\]\]\n$/); assert.match(s.app.text(NAME), /source: "\[\[@book\]\]"/);
});
test('a closed # Highlights stays closed when the index grows', async () => {
  const s = await start(); let now: any = null; const lines = () => s.own.editor.text.split('\n').length; s.own.currentMode = { getFoldInfo: () => ({ folds: [{ from: 12, to: 13 }], lines: lines() }), applyFoldInfo: (i: any) => { now = i; } }; s.own.onMarkdownFold = () => {};
  await s.ask(); s.f('Title').type('Title Analysis'); await s.done(); assert.equal(now.folds[0].from, s.own.editor.text.split('\n').indexOf('# Highlights'));
});
test('Cmd+Z after a new concept note does not take an older highlight instead', async () => {
  const s = await start(); s.p.capture(s.v, WE, { color: 'idea', tags: [], words: '', above: false, quoted: 'found' }); await s.p.settled(); await s.ask(); s.f('Title').type('Title Analysis'); await s.done(); const was = s.own.editor.text; assert.match(was, /> We/);
  s.p.undoMark(s.v); await s.p.settled(); assert.equal(s.own.editor.text, was); assert.match(notices.at(-1)!, /title-analysis.*stays/); s.p.undoMark(s.v); await s.p.settled(); assert.doesNotMatch(s.own.editor.text, /> We/);
});

test('Chapter note: made from the literature note with number and pages, linked in its heading, opened beside the page; the second time it opens', async () => {
  const s = await start({ 'forms/new-chapter.md': "---\ntitle:\nauthor(s):\nsource:\nchapter:\npages:\n---\n" }), OF = 'archive/title-of-the-tantra.md';
  s.v.doc.outline = [{ title: '1. Title of the Tantra', page: 1, depth: 0 }, { title: '2. Later', page: 2, depth: 0 }]; s.v.labels = { of: (n: number) => ({ text: String(n + 142), sure: true }) };
  const at = await s.p.chapterNote(s.v, null, '1. Title of the Tantra'); assert.deepEqual(notices, []); assert.equal(at.path, OF);
  assert.match(s.app.text(OF), /^title: Title of the Tantra$[\s\S]*Somadeva Vasudeva[\s\S]*^source: "\[\[@paper\]\]"$[\s\S]*^chapter: 1$\n^pages: "?143"?$/m); assert.match(s.app.text('lit/@paper.md') + s.own.editor.text, /## 1\. \[\[title-of-the-tantra\|Title of the Tantra\]\]/);
  const n = s.app.all.size; assert.equal(await s.p.chapterNote(s.v, null, '1. Title of the Tantra'), at); assert.equal(s.app.all.size, n);
});
test('the note of a chapter made when Two in its title was still read as a number opens again; a new one has the whole title and no number', async () => {
  const lit = '---\ntitle: Snow\n---\n\n## Two [[cultures|Cultures]]\n\nMine.\n\n## C Programming\n', s = { app: vault({ 'lit/snow.md': lit, 'library/chapters/cultures.md': '---\ntitle: Cultures\nchapter: 2\n---\nHis.\n' }) } as any, p = new Reader(s.app);
  p.prefs = () => ({ colors: COLORS, kinds: DEFAULT_KINDS.map((k: any) => ({ ...k, template: '' })) }); p.saveData = async () => {}; p.loadData = async () => null; p.wire(); const own = s.app.file('lit/snow.md'), n = s.app.all.size;
  const old = await p.chapterNote(null, own, 'Two Cultures'); assert.equal(old.path, 'library/chapters/cultures.md'); assert.equal(s.app.text(old.path), '---\ntitle: Cultures\nchapter: 2\n---\nHis.\n'); assert.equal(s.app.all.size, n); assert.equal(await p.writer.text(own), lit);
  const made = await p.chapterNote(null, own, 'C Programming'); assert.match(made.path, /\/c-programming\.md$/); assert.match(s.app.text(made.path), /title: C Programming\n/); assert.doesNotMatch(s.app.text(made.path), /chapter: \d/); assert.equal(await p.writer.text(own), lit.replace('## C Programming', '## [[c-programming|C Programming]]'));
});
