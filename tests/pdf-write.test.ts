// Literature Reader: a mark into the note, and the marks back out of the notes.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { addConcept, again, findCallouts, recolour, removeCallout, requote } from '../src/core/pdf-callout.ts';
import { rankNames } from '../src/core/pdf-names.ts';
import { adapter, notices } from './adapter.ts';
import { COLORS, lib, reading, reset, rest } from './literature-reader.ts';
import { HIS_KINDS as DEFAULT_KINDS, vault } from './pdf-vault.ts';

const Reader = (adapter<any>('src/literature-reader/main.ts')).default;
const copied: string[] = [];
beforeEach(async () => { await reset(); notices.length = 0; copied.length = 0; });

const NOTE = `---\ntype: article-journal\npdf: "[[paper.pdf]]"\n---\n\n# [[paper.pdf|PDF]]\n\n\n## Notes\n\nMy own words.\n`;
const mark = (q: string, color = 'idea', sel = '0,0,0,3') => `> [!hl|${color}] \`p 1\` [[paper.pdf#page=1&selection=${sel}&color=${color}|↗]]\n> ${q}`;
/** What the pen hands over. */
const M = (color: string, more: any = {}) => ({ color, tags: [], words: '', above: false, quoted: 'found', ...more });
/** A plugin on a vault, with the PDF open and its text on the pages. */
async function start(files: Record<string, string> = {}, texts: Record<number, string> = { 1: 'We attempt to bridge the gap', 2: 'four five six' }) {
  const app = vault({ 'files/paper.pdf': '', 'lit/@paper.md': NOTE, 'other.md': 'Something else.\n', 'autism.md': '', ...files });
  const p = new Reader(app); p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', kinds: DEFAULT_KINDS }); p.clipboard = async (t: string) => { copied.push(t); }; p.saveData = async (d: any) => { p.kept = JSON.stringify(d); }; p.wire();
  app.views['literature-reader-which'] = (l: any) => p.whichView(l);
  const r = await reading(texts, { prefs: p.prefs, capture: p.capture.bind(p), edit: p.edit.bind(p), undoMark: p.undoMark.bind(p), names: p.names.bind(p), writing: p.writing.bind(p), home: p.home.bind(p), refer: p.refer.bind(p) }, 'files/paper.pdf');
  r.v.file = app.file('files/paper.pdf'); r.v.leaf.view = r.v; r.v.type = 'literature-reader'; r.v.leaf.getViewState = () => ({ type: 'literature-reader', state: { file: r.v.file.path } }); r.v.leaf.getRoot = () => app.workspace.rootSplit; r.v.leaf.parent = { setDimension() {}, parent: { children: [1, 2] } }; app.leaves.push(r.v.leaf);
  const pick = (a: number, b: number, color = '1', pg = 1): void => { r.drag(r.at(pg, a), r.at(pg, b)); r.press(color); };
  const settled = async (): Promise<void> => { await p.settled(); await rest(5); };
  return { ...r, app, p, pick, settled };
}

test('the mark goes to the note of the PDF, even when another note is open in front', async () => {
  const s = await start(), other = s.app.show('other.md'), own = s.app.show('lit/@paper.md'); own.leaf.shown = false;
  s.pick(5, 16, '3'); await s.settled();
  assert.equal(other.editor.text, 'Something else.\n');
  assert.equal(own.editor.text, `${NOTE}\n---\n\n# Highlights\n\n> [!hl|concept] \`pdf p 1\` [[paper.pdf#page=1&selection=0,3,0,20&color=concept|↗]]\n> attempt to bridge\n`);
});
test('three marks at once stand in the order of the book', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md');
  s.pick(21, 27); s.pick(0, 1); s.pick(11, 13); await s.settled();
  assert.deepEqual(findCallouts(own.editor.text, () => true).map((f) => f.quote), ['We', 'to', 'the gap']);
});
test('wherever your cursor is, the mark goes to the section; cursor, keyboard and scrolling stay', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'), at = NOTE.indexOf('own words'); let scrolled = 0; own.editor.scrollIntoView = () => { scrolled++; };
  own.editor.at = at; s.p.writer.touched({ type: 'pointerdown', target: own.content });
  s.pick(0, 1); await s.settled(); assert.ok(own.editor.text.startsWith(NOTE)); assert.match(own.editor.text, /# Highlights\n\n> \[!hl\|idea\].*\n> We\n$/);
  assert.equal(own.editor.at, at); assert.equal(own.focused, false); assert.equal(scrolled, 0); assert.equal(notices.length, 0);
});
test('a note in reading view gets it in the section and stays in reading view', async () => {
  const text = `${NOTE}\n${mark('an old one')}\n\nAfter it.\n`, s = await start({ 'lit/@paper.md': text }), own = s.app.show('lit/@paper.md', 'preview');
  s.pick(0, 1); await s.settled();
  assert.equal(own.getMode(), 'preview'); assert.equal(own.saves, 1); assert.match(s.app.text('lit/@paper.md'), /an old one\n\nAfter it\.\n\n---\n\n# Highlights\n\n> \[!hl\|idea\].*\n> We\n$/); assert.equal(own.focused, false);
});

/** Straight into the note you write in: for what you will put there yourself. */
const into = (s: any, q: string, sel = '0,0,0,3') => s.p.writer.add(s.app.file('lit/@paper.md'), s.app.file('files/paper.pdf'), findCallouts(mark(q, 'idea', sel), () => true)[0]);
test('at your cursor: one put there by Obsidian does not count; one you put there does', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'), old = `${NOTE}\n---\n\n# Flashcards\n`; own.editor.text = old; own.editor.at = 3;
  await into(s, 'We'); assert.ok(own.editor.text.indexOf('> We') > own.editor.text.indexOf('own words') && own.editor.text.indexOf('> We') < own.editor.text.indexOf('# Flashcards'));
  own.editor.at = own.editor.text.indexOf('## Notes'); s.p.writer.touched({ type: 'pointerdown', target: own.content });
  await into(s, 'to'); assert.ok(own.editor.text.indexOf('> to') < own.editor.text.indexOf('own words')); assert.equal(own.editor.getCursor().ch, 0);
});
test('Command alone, undo and a click in the properties do not place the cursor', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); own.editor.at = NOTE.indexOf('## Notes');
  for (const e of [{ type: 'keydown', key: 'Meta', target: own.content }, { type: 'keydown', key: 'z', metaKey: true, target: own.content }, { type: 'pointerdown', target: own.contentEl.createDiv({ cls: 'metadata-container' }) }]) s.p.writer.touched(e);
  await into(s, 'We'); assert.ok(own.editor.text.indexOf('> We') > own.editor.text.indexOf('own words'));
});
test('you type while two arrive at your cursor: it stays, and they stand in order below your paragraph', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md');
  own.editor.at = NOTE.indexOf('own words'); s.p.writer.touched({ type: 'keydown', key: 'a', target: own.content }); own.editor.typing = true; await into(s, 'We'); await into(s, 'to', '0,11,0,13');
  assert.equal(own.editor.at, NOTE.indexOf('own words')); assert.deepEqual(findCallouts(own.editor.text, () => true).map((f) => f.quote), ['We', 'to']); assert.ok(own.editor.text.indexOf('> We') > own.editor.at);
});
test('a note that is not open is written through the vault', async () => {
  const s = await start(); s.pick(0, 1); await s.settled(); assert.match(s.app.text('lit/@paper.md'), /> We\n/);
});
test('if the callout did not arrive you are told, and it is on the clipboard', async () => {
  const s = await start(); s.app.vault.process = async () => { throw new Error('disk'); };
  s.pick(0, 1); await s.settled(); assert.match(notices.join(), /could not be written.*clipboard/i); assert.match(copied[0], /^> \[!hl\|idea\]/);
  const own = s.app.show('lit/@paper.md'); own.editor.transaction = () => {}; s.pick(11, 13); await s.settled(); assert.match(copied[1], /> to$/);
});
test('undo gives the note back exactly', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.pick(0, 1); await s.settled(); assert.notEqual(own.editor.text, NOTE); own.editor.undo(); assert.equal(own.editor.text, NOTE);
});
test('marks show from every note that has them; deleting a callout by hand takes its mark away', async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('We')}\n`, 'other.md': `${mark('attempt to', 'concept', '0,3,0,13')}\n` });
  await s.p.refresh(s.v); assert.equal(s.v.highlights.map((h: any) => `${h.note.path} ${h.lost}`).join(), 'lit/@paper.md false,other.md false');
  assert.equal(s.v.contentEl.querySelectorAll('.pdfr-m').length, 2);
  const own = s.app.show('lit/@paper.md'); own.editor.text = NOTE; s.app.fire('editor-change'); await rest(5); await s.settled();
  assert.equal(s.v.highlights.map((h: any) => h.note.path).join(), 'other.md'); assert.equal(s.v.contentEl.querySelectorAll('.pdfr-m').length, 1);
});
test('a quote that is no longer there has no mark, and its link says so', async () => {
  const s = await start({ 'other.md': `${mark('words that this PDF does not have')}\n` });
  s.v.marked = s.p.refresh(s.v); await s.v.marked; assert.equal(s.v.highlights[0].lost, true); assert.equal(s.v.contentEl.querySelectorAll('.pdfr-m').length, 0);
  await s.v.passage('#page=1&selection=0,0,0,3&color=idea'); assert.match(notices.join(), /not found/);
});
test('a link to a passage goes there, and Back returns', async () => {
  const s = await start({ 'other.md': `${mark('four', 'idea', '0,0,0,4').replace('page=1', 'page=2')}\n` });
  s.v.marked = s.p.refresh(s.v); await s.v.passage('#page=2&selection=0,0,0,4&color=idea'); assert.equal(s.v.current(), 2); assert.equal(s.v.back(), true); assert.equal(s.v.current(), 1);
  assert.equal(notices.length, 0);
});
test('a note renamed between marking and writing still gets it', async () => {
  const s = await start(); let go!: () => void; s.v.numbered = new Promise<void>((r) => { go = r; });
  s.pick(0, 1); s.app.vault.rename(s.app.file('lit/@paper.md'), 'lit/renamed.md'); go(); await s.settled(); assert.match(s.app.text('lit/renamed.md'), /> We\n/);
});
test('a picture is saved beside the PDF under a new name, and stays when its callout goes', async () => {
  const s = await start({ 'files/paper-p1-1.webp': 'his' }); s.v.doc.picture = async () => new ArrayBuffer(7);
  s.drag(s.at(1, 0), { ...s.at(1, 30), clientY: s.at(1, 0).clientY + 200 }, { altKey: true }); s.press('2'); await s.settled();
  assert.deepEqual(s.app.made, ['files/paper-p1-2.webp']); assert.equal(s.app.text('files/paper-p1-1.webp'), 'his');
  assert.match(s.app.text('lit/@paper.md'), /\[!hl\|important\] `pdf p 1` \[\[paper\.pdf#page=1&rect=\d+,\d+,\d+,\d+&color=important\|↗\]\]\n> !\[\[paper-p1-2\.webp\]\]/);
  await s.p.refresh(s.v); const h = s.v.highlights[0]; assert.ok(h.box.w > 0.25 && Math.abs(h.box.x - 0.1) < 0.03, JSON.stringify(h.box));
  s.p.edit(s.v, h.id); s.v.contentEl.button('Remove').fire('click'); await s.settled(); assert.equal(await s.p.writer.text(s.app.file('lit/@paper.md')), `${NOTE}\n---\n\n# Highlights\n`); assert.ok(s.app.all.has('files/paper-p1-2.webp'));
});
test('a passage over a page break: one callout, both pages, an arrow for each', async () => {
  const s = await start(); s.drag(s.at(1, 25), s.at(2, 3)); s.press('1'); await s.settled();
  assert.match(s.app.text('lit/@paper.md'), /`pdf p 1–2` \[\[paper\.pdf#page=1&[^\]]*\]\] \[\[paper\.pdf#page=2&[^\]]*\]\]\n> gap four\n/);
  await s.p.refresh(s.v); assert.equal(s.v.highlights.length, 2); assert.equal(s.v.highlights.map((h: any) => h.lost).join(), 'false,false');
});
test('a click on a mark: another colour, a concept, remove; what you wrote around it stays', async () => {
  const s = await start({ 'lit/@paper.md': `Before.\n\n${mark('We')}\n\nAfter.\n` }); s.app.metadataCache.getFileCache = () => ({ frontmatter: { pdf: '[[paper.pdf]]' } });
  await s.p.refresh(s.v); const id = (): string => s.v.highlights[0].id, own = s.app.show('lit/@paper.md');
  s.p.edit(s.v, id()); s.press('2'); await s.settled(); assert.equal(own.editor.text, `Before.\n\n${mark('We', 'important')}\n\nAfter.\n`);
  s.p.edit(s.v, id()); s.press('['); const f = s.v.contentEl.querySelector('.pdfr-pen input')!; f.type('auti'); f.fire('keydown', { key: 'Enter' }); await s.settled(); assert.match(own.editor.text, /`p 1` \[\[autism\]\] \[\[paper/); f.fire('keydown', { key: 'Backspace' }); await s.settled(); assert.match(own.editor.text, /`p 1` \[\[paper/); assert.ok(s.v.busy());
  s.p.edit(s.v, id()); s.v.contentEl.button('Remove').fire('click'); await s.settled(); assert.equal(own.editor.text, 'Before.\n\nAfter.\n'); own.editor.undo(); assert.match(own.editor.text, /> We/);
});
test('a callout is found again after you wrote above it; of two alike, the nearest', () => {
  const pdf = () => true, a = `${mark('We')}\n`, f = findCallouts(a, pdf)[0], later = `New.\n\n${mark('We', 'concept')}\n\n${mark('We')}\n`;
  assert.equal(again(later, pdf, f)?.from, 6); assert.equal(again('nothing', pdf, f), null);
  assert.ok(recolour(a, f, 'x').length && addConcept(a, f, 'y').length && removeCallout(a, f));
});
test('opening a PDF opens its note beside it, once; a note that is open already is used', async () => {
  const s = await start(); await s.p.opened(s.v);
  assert.equal(s.app.split.from, s.v.leaf); assert.equal(s.app.split.before, false); assert.equal(s.app.split.leaf.view.file.path, 'lit/@paper.md'); assert.equal(s.app.split.leaf.opened.active, false);
  s.app.split = null; await s.p.opened(s.v); assert.equal(s.app.split, null); assert.equal(s.app.revealed.view.file.path, 'lit/@paper.md');
});
test('another PDF in the same place: its note takes the place of the last one, unless you opened something else there', async () => {
  const s = await start({ 'files/b.pdf': '', 'lit/@b.md': '---\npdf: "[[b.pdf]]"\n---\n' }); await s.p.opened(s.v); const l = s.app.split.leaf; s.app.split = null;
  s.v.file = s.app.file('files/b.pdf'); await s.p.opened(s.v); assert.equal(s.app.split, null); assert.equal(l.view.file.path, 'lit/@b.md');
});
test('a link in a note: the open PDF is used, else it opens on the other side of the note', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.app.active = own.leaf; const seen: any[] = []; s.v.setEphemeralState = (e: any) => seen.push(e.subpath);
  assert.equal(await s.p.pairs.follow('paper.pdf#page=2', 'lit/@paper.md', own.leaf), true); assert.deepEqual(seen, ['#page=2']); assert.equal(s.app.active, s.v.leaf);
  s.app.leaves.splice(s.app.leaves.indexOf(s.v.leaf), 1);
  assert.equal(await s.p.pairs.follow('paper.pdf#page=2', 'lit/@paper.md', own.leaf), true); assert.equal(s.app.split.from, own.leaf); assert.equal(s.app.split.before, true); assert.equal(s.app.split.leaf.opened.eState.subpath, '#page=2');
  assert.equal(await s.p.pairs.follow('other', 'lit/@paper.md', own.leaf), false);
});
test('names: beginning, then a word in it, then anywhere; accents do not matter', () => {
  const n = ['Neurodevelopment', 'autism', 'Mālinī', 'mouse models of autism', 'Dautism', 'Austin'];
  const rank = (q: string) => rankNames(n.map((name) => ({ name, also: [], first: false })), q).map((i) => n[i]);
  assert.deepEqual(rank('aut'), ['autism', 'mouse models of autism', 'Dautism']); assert.deepEqual(rank('mali'), ['Mālinī']); assert.deepEqual(rank(''), []);
});
test('tags and ideas come before other notes; tantra finds tantric yoga by its alias; the name itself comes first of all', () => {
  const n = [{ name: 'tantrāloka', also: [], first: false }, { name: 'tantric yoga', also: ['tantra yoga'], first: false }, { name: 'the tantras', also: [], first: true }, { name: 'kashmir', also: ['Tantra'], first: false }];
  assert.deepEqual(rankNames(n, 'tantra').map((i) => n[i].name), ['kashmir', 'the tantras', 'tantrāloka', 'tantric yoga']); assert.deepEqual(rankNames(n, 'tantraloka'), [0]);
});
test('long properties push the text out of sight: the text is brought into the pane first, or the editor does not scroll', () => {
  const { show } = adapter<any>('src/literature-reader/fly.ts'), asked: any[] = [], scroller = { scrollTop: 0, getBoundingClientRect: () => ({ top: 90, bottom: 950, height: 860 }) };
  const at = (top: number) => ({ editor: { offsetToPos: (n: number) => n, scrollIntoView: (r: any, c: boolean) => asked.push([scroller.scrollTop, r.from, c]), cm: { scrollDOM: scroller, contentDOM: { getBoundingClientRect: () => ({ top }) }, coordsAtPos: () => ({ top: top + 40, bottom: top + 60 }) } } });
  show(at(1250), 5, 9); assert.ok(1250 - scroller.scrollTop > 90 && 1250 - scroller.scrollTop < 600, String(scroller.scrollTop)); assert.equal(asked.length, 1);
  scroller.scrollTop = 0; show(at(200), 5, 9); assert.equal(scroller.scrollTop, 0); assert.equal(asked.length, 1); // in sight already
});
test('an arrow followed from any note leaves that note where it is; the next PDF gets its note in a tab beside it', async () => {
  const s = await start({ 'files/b.pdf': '', 'lit/@b.md': '---\npdf: "[[b.pdf]]"\n---\n' }), other = s.app.show('other.md'); s.app.leaves.splice(s.app.leaves.indexOf(s.v.leaf), 1);
  await s.p.pairs.follow('paper.pdf#page=2', 'other.md', other.leaf); const pdf = s.app.split.leaf; s.app.split = null;
  await s.p.pairs.open(pdf, s.app.file('lit/@paper.md')); assert.equal(other.leaf.view.file.path, 'other.md'); assert.equal(s.app.split, null); assert.equal(s.app.leaves.length, 2);
  pdf.view.file = s.app.file('files/b.pdf'); await s.p.pairs.open(pdf, s.app.file('lit/@b.md')); assert.equal(other.leaf.view.file.path, 'other.md'); assert.equal(s.app.split, null); assert.equal(s.app.tab.parent, other.leaf.parent); assert.equal(s.app.tab.leaf.view.file.path, 'lit/@b.md');
});
test('with the note in reading view the new mark shows in the PDF too', async () => {
  const s = await start(); s.app.show('lit/@paper.md', 'preview'); s.pick(5, 16, '3'); await s.settled(); assert.equal(s.v.highlights.length, 1);
});

// ---- what happens between the mark and the note

const later = (): [Promise<void>, () => void] => { let go!: () => void; return [new Promise<void>((r) => { go = r; }), go]; };
/** The note is not known before `go`. */
function held(s: any): () => void { const [wait, go] = later(), old = s.p.adding.noteFor.bind(s.p.adding); s.p.adding.noteFor = async (f: any) => { await wait; return old(f); }; return go; }
const box = (s: any): void => { s.drag(s.at(1, 0), { ...s.at(1, 30), clientY: s.at(1, 0).clientY + 200 }, { altKey: true }); s.press('2'); };
async function quiet(run: () => Promise<void>): Promise<void> { const e = console.error; console.error = () => {}; try { await run(); } finally { console.error = e; } }

test('another PDF opens in the tab while a mark waits: the mark keeps its own page number', async () => {
  lib.labels = ['101', '102', '103', '104']; const s = await start({ 'files/b.pdf': '' }), go = held(s);
  s.pick(0, 1); s.pick(11, 13); await rest(5);
  await s.v.onUnloadFile(); lib.labels = ['i', 'ii', 'iii', 'iv']; s.v.file = s.app.file('files/b.pdf'); await s.v.onLoadFile(s.v.file); await rest(5);
  go(); await s.settled(); assert.deepEqual([...s.app.text('lit/@paper.md').matchAll(/`(.*?)`/g)].map((m: any) => m[1]), ['p 101', 'p 101']);
});
test('a box is measured when you draw it, not when it is written', async () => {
  const s = await start(), [wait, go] = later(); let shut = false; s.v.numbered = wait;
  s.v.doc.picture = async () => new ArrayBuffer(7); s.v.doc.rect = async () => { if (shut) throw new Error('closed'); return [1, 2, 3, 4]; };
  box(s); await rest(1); shut = true; go(); await s.settled(); assert.match(s.app.text('lit/@paper.md'), /rect=1,2,3,4/);
});
test('whatever fails on the way to the note, you are told and the mark is on the clipboard', async () => {
  const s = await start(); s.v.doc.picture = async () => new ArrayBuffer(7); s.v.doc.rect = async () => { throw new Error('closed'); };
  await quiet(async () => { box(s); await s.settled(); }); assert.match(notices.join(), /clipboard/); assert.match(copied[0], /page=1&color=important/);
});
test('two that fail: the clipboard holds both', async () => {
  const s = await start(); s.app.vault.process = async () => { throw new Error('disk'); }; await quiet(async () => { s.pick(0, 1); s.pick(11, 13); await s.settled(); }); assert.match(copied.at(-1)!, /> We\n\n[^]*> to$/);
});
test('the clipboard refuses too: you are told, and the mark is kept and written at the next start', async () => {
  const s = await start(), write = s.app.vault.process; s.p.clipboard = async () => { throw new Error('not focused'); }; s.app.vault.process = async () => { throw new Error('disk'); };
  await quiet(async () => { s.pick(0, 1); await s.settled(); }); assert.match(notices.join(), /kept/); assert.doesNotMatch(notices.join(), /on the clipboard/);
  s.app.vault.process = write; const q = new Reader(s.app); q.data = JSON.parse(s.p.kept); q.prefs = s.p.prefs; q.wire(); q.resume(); await q.settled();
  assert.match(s.app.text('lit/@paper.md'), /`pdf p 1` \[\[paper\.pdf#page=1&selection=0,0,0,2&color=idea\|↗\]\]\n> We\n/); assert.equal(q.data.waiting.length, 0);
});
test('a waiting mark from before several tags is written with its one tag', async () => {
  const s = await start(); s.p.data.waiting = [{ pdf: 'files/paper.pdf', picked: { kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 0, offset: 2 } } }] }, color: 'idea', concept: 'autism', quote: 'We' }];
  s.p.resume(); await s.settled(); assert.match(s.app.text('lit/@paper.md'), /p 1` \[\[autism\]\] \[\[paper\.pdf#page=1&selection=0,0,0,2&color=idea\|↗\]\]\n> We\n/);
});
test('a mark that waits is on the page at once and on the disk; when it is written it is there once', async () => {
  const s = await start(), go = held(s); s.pick(0, 1); await rest(5);
  assert.equal(s.v.contentEl.querySelectorAll('.pdfr-m').length, 1); assert.equal(JSON.parse(s.p.kept).waiting.length, 1);
  go(); await s.settled(); assert.equal(s.v.contentEl.querySelectorAll('.pdfr-m').length, 1); assert.equal(s.v.highlights.length, 1); assert.equal(JSON.parse(s.p.kept).waiting.length, 0);
});
test('Obsidian restarts while marks wait, and the PDF was renamed meanwhile: words and boxes are written, in order, once', async () => {
  const s = await start(); held(s); s.v.doc.picture = async () => new ArrayBuffer(7); s.pick(0, 1); box(s); await rest(5); s.app.vault.rename(s.app.file('files/paper.pdf'), 'files/new.pdf'); s.app.all.get('lit/@paper.md').text = NOTE.replaceAll('paper.pdf', 'new.pdf'); await rest(5);
  const kept = s.p.kept, q = new Reader(s.app); q.data = JSON.parse(kept); q.prefs = s.p.prefs; q.wire(); q.adding.noteFor = async () => s.app.file('lit/@paper.md');
  q.resume(); q.resume(); await q.settled(); q.resume(); await q.settled();
  assert.deepEqual(findCallouts(s.app.text('lit/@paper.md'), () => true).map((f) => [f.color, f.quote]), [['idea', 'We'], ['important', '![[new-p1-1.webp]]']]);
});
test('Obsidian has not read all notes yet: no second note is made', async () => {
  const s = await start(), old = s.app.metadataCache.getFileCache; s.app.metadataCache.getFileCache = () => null; s.pick(0, 1); await rest(20);
  assert.equal([...s.app.all.keys()].filter((k: string) => k.endsWith('.md')).length, 3); s.app.metadataCache.getFileCache = old; await rest(300); await s.settled(); assert.match(s.app.text('lit/@paper.md'), /> We/);
});

test('two notes name the PDF: you are asked which, the mark waits, the answer is kept, and no note is made', async () => {
  const own = '---\npdf: "[[paper.pdf]]"\n---\n', s = await start({ 'lit/@paper.md': '', 'a.md': own, 'a 1.md': own }), md = (): string[] => [...s.app.all.keys()].filter((k: string) => k.endsWith('.md')), had = md();
  s.pick(0, 1); await rest(10); const w = s.app.leaves.find((l: any) => l.view.type === 'literature-reader-which').view, all = w.contentEl.all().map((e: any) => e.text).join(' '); assert.match(all, /Which note/); assert.match(all, /a 1/); assert.equal(w.getDisplayText(), 'Which note is it?'); assert.ok(all.indexOf('a 1.md') < all.indexOf('a.md'));
  assert.deepEqual(md(), had); w.contentEl.querySelectorAll('button').find((b: any) => b.all().some((e: any) => e.text === 'a 1')).fire('click'); await s.settled();
  assert.match(s.app.text('a 1.md') + (s.app.leaves.find((l: any) => l.view.file?.path === 'a 1.md')?.view.editor.text ?? ''), /> We/); assert.deepEqual(md(), had);
  const q = new Reader(s.app); q.data = JSON.parse(s.p.kept); q.prefs = s.p.prefs; q.wire(); assert.equal(q.pairs.noteOf(s.app.file('files/paper.pdf'))?.path, 'a 1.md');
});
test('you close that question: the mark is kept, you are told, and the question comes with your next mark', async () => {
  const own = '---\npdf: "[[paper.pdf]]"\n---\n', s = await start({ 'lit/@paper.md': '', 'a.md': own, 'a 1.md': own }), q = (): any => s.app.leaves.find((l: any) => l.view.type === 'literature-reader-which');
  const asked = async () => { for (let i = 0; i < 200 && !q(); i++) await rest(5); }; s.pick(0, 1); s.pick(11, 13); await asked(); q().detach(); await s.settled(); assert.equal(q(), undefined); assert.equal(s.p.data.waiting.length, 2); assert.equal(notices.filter((n) => /which note/i.test(n)).length, 1); assert.equal(copied.length, 0);
  s.pick(21, 27); await asked(); q().view.contentEl.querySelectorAll('button')[0].fire('click'); await s.settled(); const n = s.app.leaves.find((l: any) => l.view.editor).view.editor.text; assert.deepEqual(findCallouts(n, () => true).map((f) => f.quote), ['We', 'to', 'the gap']);
});
test('a name Obsidian cannot link to: nothing is written before you have renamed it', async () => {
  const s = await start({ 'files/Lecture #3.pdf': '', 'lit/@paper.md': '' }), f = s.app.file('files/Lecture #3.pdf'); s.v.file = f; const had = s.app.all.size;
  s.pick(0, 1); await rest(10); assert.equal(s.app.all.size, had); const w = s.app.leaves.find((l: any) => l.view.type === 'literature-reader-which').view; assert.match(w.contentEl.all().map((e: any) => e.text).join(' '), /Lecture 3\.pdf/);
  w.contentEl.querySelectorAll('button')[0].fire('click'); await rest(10); await s.settled(); assert.equal(f.path, 'files/Lecture 3.pdf'); assert.match(s.app.text(s.p.pairs.noteOf(f).path) + (s.app.leaves.find((l: any) => l.view.editor)?.view.editor.text ?? ''), /pdf: "\[\[Lecture 3\.pdf\]\]"[^]*> We/);
});

test('you type in the note while two marks arrive: your cursor and the text above the section stay', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'), go = held(s); s.pick(11, 13); s.pick(0, 1); await rest(5);
  own.editor.at = NOTE.indexOf('own words'); s.p.writer.touched({ type: 'keydown', key: 'a', target: own.content }); own.editor.typing = true; go(); await s.settled();
  assert.equal(own.editor.at, NOTE.indexOf('own words')); assert.ok(own.editor.text.startsWith(NOTE)); assert.deepEqual(findCallouts(own.editor.text, () => true).map((f) => f.quote), ['We', 'to']);
});

// ---- the fold of the section, and taking a mark back

/** Obsidian's folds of an open note, and what it remembers of them. */
function folding(s: any, own?: any) {
  const kept: any = {}, set: any[] = [], lines = (): number => own.editor.text.split('\n').length; let now: any[] = [];
  s.app.foldManager = { load: (f: any) => kept[f.path] ?? null, save: (f: any, i: any) => { kept[f.path] = i; } };
  if (own) { own.currentMode = { getFoldInfo: () => ({ folds: now, lines: lines() }), applyFoldInfo: (i: any) => { if (i.lines !== lines()) return; now = i.folds; set.push(i); } }; own.onMarkdownFold = () => { kept[own.file.path] = { folds: now, lines: lines() }; }; }
  return { kept, set, open: () => { now = []; }, closed: () => now.length > 0 };
}
const head = (t: string): number => t.split('\n').indexOf('# Highlights');
test('the new section is folded once; opened by you it stays open; folded it stays folded over the next mark', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'), f = folding(s, own);
  s.pick(0, 1); await s.settled(); assert.equal(f.set.length, 1); assert.equal(f.set[0].folds.map((x: any) => x.from).join(), String(head(own.editor.text))); assert.ok(f.kept['lit/@paper.md']);
  s.pick(11, 13); await s.settled(); assert.equal(f.set.length, 2); assert.equal(f.set[1].folds[0].to, own.editor.text.split('\n').length - 1);
  f.open(); s.pick(21, 27); await s.settled(); assert.equal(f.set.length, 2);
});
test('a note that is not open keeps its folds too, with the new number of lines', async () => {
  const s = await start(), f = folding(s); f.kept['lit/@paper.md'] = { folds: [{ from: 0, to: 0 }], lines: NOTE.split('\n').length };
  s.pick(0, 1); await s.settled(); const t = s.app.text('lit/@paper.md'), k = f.kept['lit/@paper.md']; assert.equal(k.lines, t.split('\n').length); assert.equal(k.folds.map((x: any) => x.from).join(), `0,${head(t)}`);
});
test('a mark removed from a note that is not open, and put back: # Highlights and what you folded yourself stay folded', async () => {
  const s = await start(), f = folding(s), all = (): string => s.app.text('lit/@paper.md'); s.pick(0, 1); s.pick(11, 13); await s.settled(); const was = structuredClone(f.kept['lit/@paper.md']), two = all();
  was.folds.unshift({ from: 0, to: 0 }); f.kept['lit/@paper.md'] = structuredClone(was); await s.settled();
  s.p.edit(s.v, s.v.highlights[0].id); await rest(5); s.v.contentEl.button(/Remove/).fire('click'); await s.settled(); assert.notEqual(all(), two);
  const k = f.kept['lit/@paper.md'], n = all().split('\n').length; assert.equal(k.lines, n); assert.deepEqual(structuredClone(k.folds), [{ from: 0, to: 0 }, { from: head(all()), to: n - 1 }]);
  await back(s); assert.equal(all(), two); assert.deepEqual(structuredClone(f.kept['lit/@paper.md']), was);
});
test('Obsidian without these folds, or folds that fail: the mark is written all the same, and you are not bothered', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.app.foldManager = { load() { throw new Error('gone'); } }; own.currentMode = { getFoldInfo() { throw new Error('gone'); } };
  await quiet(async () => { s.pick(0, 1); await s.settled(); }); assert.match(own.editor.text, /> We\n$/); assert.equal(notices.length, 0); assert.equal(copied.length, 0);
});
test('a click on a mark in the folded section opens the pen and leaves the note alone', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'), f = folding(s, own); s.pick(0, 1); await s.settled(); let scrolled = 0; own.editor.scrollIntoView = () => { scrolled++; };
  s.p.edit(s.v, s.v.highlights[0].id); await rest(5); assert.ok(s.v.busy()); assert.equal(scrolled, 0); assert.ok(f.closed());
  s.v.contentEl.button(/Show in note/).fire('click'); await rest(5); assert.equal(scrolled, 1); assert.equal(f.closed(), false); assert.equal(s.v.busy(), false);
});
const back = async (s: any): Promise<void> => { s.v.scope.keys.find((k: any) => k.mods.includes('Mod') && k.key === 'z').fn({ target: null }); await s.settled(); };
test('Cmd+Z on the page takes back the last mark and nothing else, then the one before', async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('four', 'idea', '0,0,0,4').replace('page=1', 'page=2')}\n` }), own = s.app.show('lit/@paper.md'), quotes = (): string[] => findCallouts(own.editor.text, () => true).map((f) => f.quote);
  s.pick(11, 13); s.pick(0, 1); await s.settled(); assert.deepEqual(quotes(), ['four', 'We', 'to']);
  await back(s); assert.deepEqual(quotes(), ['four', 'to']); await back(s); assert.deepEqual(quotes(), ['four']); await back(s); assert.deepEqual(quotes(), ['four']); assert.equal(notices.length, 0);
});
test('Cmd+Z at once, before the mark is written: it goes too', async () => {
  const s = await start(), go = held(s); s.pick(0, 1); await rest(5); s.v.scope.keys.find((k: any) => k.mods.includes('Mod') && k.key === 'z').fn({ target: null }); go(); await s.settled();
  assert.equal(findCallouts(s.app.text('lit/@paper.md'), () => true).length, 0); assert.equal(s.v.highlights.length, 0);
});
test('a mark you have changed since is left, and you are told', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.pick(0, 1); await s.settled(); own.editor.text = own.editor.text.replace('> We', '> We\n> and I'); const t = own.editor.text;
  await back(s); assert.equal(own.editor.text, t); assert.match(notices.join(), /changed.*stays/i);
});
test('another PDF in the tab: Cmd+Z there does not reach back into the first', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.pick(0, 1); await s.settled(); const t = own.editor.text; await s.p.opened(s.v); await back(s); assert.equal(own.editor.text, t);
});
test('a page that cannot be read loses its own mark, not the marks of the whole PDF', async () => {
  const box = '> [!hl|idea] `p 2` [[paper.pdf#page=2&rect=10,20,300,400&color=idea|↗]]\n> ![[x.webp]]', s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('We attempt', 'idea', '0,0,0,10')}\n\n${box}\n` });
  lib.size = (n) => { if (n === 2) throw new Error('broken page'); return [600, 800]; };
  await s.p.refresh(s.v);
  assert.equal(JSON.stringify(s.v.highlights.map((h: any) => [h.page, h.lost])), '[[1,false],[2,true]]');
});
test('a removed type is not in the pen, 2 marks with the next one; a mark in it keeps its colour and can be given another', async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('We', 'important')}\n` }), own = s.app.show('lit/@paper.md'), colors = [COLORS[0], { ...COLORS[1], gone: true }, COLORS[2]];
  const prefs = () => ({ colors, dropRefs: true, noteSide: 'right', opens: 'reader', kinds: DEFAULT_KINDS }); s.p.prefs = prefs; s.v.host.prefs = prefs; await s.p.refresh(s.v);
  assert.equal(s.v.highlights[0].hex, '#ff0000'); s.pick(11, 13, '2'); await s.settled(); assert.match(own.editor.text, /\[!hl\|concept\].*\n> to\n$/);
  s.p.edit(s.v, s.v.highlights.find((h: any) => h.found.quote === 'We').id); assert.equal(s.v.contentEl.querySelectorAll('.pdfr-stroke').length, 2); s.press('1'); await s.settled(); assert.match(own.editor.text, /\[!hl\|idea\].*\n> We\n/);
});

// ---- the author and what the author quotes

/** A page of a book: text, two smaller lines set in with a reference beside the first, text. */
const QUOTING = ([[12, 50, 'The author says of it:'], [11, 64, '“The words of an-'], [8, 372, 'Ab 1.2'], [11, 64, 'other” and more'], [12, 50, 'and goes on from there'], [12, 50, 'for a while']] as const)
  .map(([h, x, str], i) => ({ str, hasEOL: i !== 1, x, y: (i === 2 ? 114 : 100 + i * 14) - h * 0.8, w: x > 300 ? 30 : 300, h }));
const SET_IN = '> The author says of it:\n>\n> > “The words of another” and more\n>\n> and goes on from there\n';
const book = async () => {
  const s = await start(); s.v.drawn.get(1).items = QUOTING;
  return { ...s, whole: () => s.p.capture(s.v, { kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 4, offset: 22 } } }] }, M('idea')) };
};
test('what the author quotes stands one step further in, and the margin stays out', async () => {
  const s = await book(), own = s.app.show('lit/@paper.md'); s.whole(); await s.settled(); assert.ok(own.editor.text.endsWith(SET_IN), own.editor.text.slice(-260));
  await back(s); assert.equal(findCallouts(own.editor.text, () => true).length, 0);
});
test('Cmd+C gives the words without marks of quoting', async () => {
  const s = await book(); s.v.pick = { kind: 'text', parts: [{ page: 1, range: { from: { item: 1, offset: 0 }, to: { item: 3, offset: 15 } } }] }; assert.equal(s.v.copy(), '“The words of another” and more');
});
test('Obsidian restarts before such a mark is written: it is still told apart', async () => {
  const s = await book(); held(s); s.whole(); await rest(5);
  const q = new Reader(s.app); q.data = JSON.parse(s.p.kept); q.prefs = s.p.prefs; q.wire(); q.adding.noteFor = async () => s.app.file('lit/@paper.md');
  q.resume(); await q.settled(); assert.ok(s.app.text('lit/@paper.md').endsWith(SET_IN), s.app.text('lit/@paper.md').slice(-260));
});
test('Q: all of it, or none of it, whatever the page says', async () => {
  const s = await book(), own = s.app.show('lit/@paper.md'), part = { kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 4, offset: 22 } } }] };
  s.p.capture(s.v, part, M('idea', { quoted: 'none' })); await s.settled(); assert.doesNotMatch(own.editor.text, /^> >/m); assert.match(own.editor.text, /^> “The words of another” and more/m); await back(s);
  s.p.capture(s.v, part, M('idea', { quoted: 'all' })); await s.settled(); assert.match(own.editor.text, /^> > The author/m); assert.match(own.editor.text, /^> > “The words of another” and more/m); assert.doesNotMatch(own.editor.text, /^> [^>[]/m);
});
test('the pen says which lines are quoted', async () => {
  const s = await book(), says = (from: number, to: number) => { s.v.openPen({ kind: 'text', parts: [{ page: 1, range: { from: { item: from, offset: 0 }, to: { item: to, offset: 5 } } }] }); return s.v.contentEl.querySelector('.pdfr-quoted')?.all().map((e: any) => e.text).join(' ') ?? ''; };
  s.v.where = () => ({ right: 10, top: 10, bottom: 20 }); assert.match(says(0, 4), /lines 2 to 3 of 4/); assert.match(says(1, 3), /all of it/); assert.equal(says(4, 5), '');
});
test('Q on a mark that is in the note: all, none, and as it was; the words stay, and undo takes one step', async () => {
  const s = await book(), own = s.app.show('lit/@paper.md'); s.whole(); await s.settled(); const was = own.editor.text; s.v.where = () => ({ right: 10, top: 10, bottom: 20 }); s.p.edit(s.v, s.v.highlights[0].id);
  s.press('q'); await s.settled(); assert.ok(own.editor.text.endsWith('> > The author says of it:\n>\n> > “The words of another” and more\n>\n> > and goes on from there\n')); s.press('q'); await s.settled(); assert.doesNotMatch(own.editor.text, /^> >/m); assert.match(own.editor.text, /^> “The words of another” and more$/m);
  s.press('q'); await s.settled(); assert.equal(own.editor.text, was); own.editor.undo(); assert.doesNotMatch(own.editor.text, /^> >/m);
});
test('a quotation set close to the words above it keeps its own paragraph', () => {
  const yes = () => true, a = '> [!hl|idea] `p 1` [[paper.pdf#page=1&selection=0,0,0,3|↗]]\n> one\n> > two\n> > \n> > three\n> \n> four', f = findCallouts(a, yes)[0]; assert.deepEqual(f.quoted, [1, 2]);
  const to = (q: any) => requote(a, f, q).sort((x, y) => y.from - x.from).reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), a);
  assert.equal(findCallouts(to([]), yes)[0].quoted, undefined); assert.equal(findCallouts(to([]), yes)[0].quote.split(/\n\n/).length, 4); assert.deepEqual(findCallouts(to('all'), yes)[0].quoted, [0, 1, 2, 3]); assert.deepEqual(requote(a, f, [1, 2]), []);
});

// ---- tags and your own words

const TAG = "---\ntitle:\ntype:\n  - \"[[tags]]\"\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\n---\n", KEPT = '[[paper.pdf#page=1&selection=0,0,0,2|pdf p 1]]';
const WE = { kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 0, offset: 2 } } }] };
test('a new tag is made when the highlight is written, with its properties; closing the pen makes no note', async () => {
  const s = await start({ 'forms/new-tag.md': TAG }), own = s.app.show('lit/@paper.md'), n = s.app.all.size; s.drag(s.at(1, 0), s.at(1, 1)); s.press('['); const f = () => s.v.contentEl.querySelector('.pdfr-pen input')!;
  f().type('What is a self?'); f().fire('keydown', { key: 'Enter' }); f().fire('keydown', { key: 'Escape' }); s.press('Escape'); await s.settled(); assert.equal(s.app.all.size, n);
  s.drag(s.at(1, 0), s.at(1, 1)); s.press('['); f().type('What is a self?'); f().fire('keydown', { key: 'Enter' }); f().type('auti'); f().fire('keydown', { key: 'Enter' }); f().fire('keydown', { key: 'Enter' }); await s.settled();
  assert.match(s.app.text('archive/tags/What is a self.md'), /^title: What is a self\?$[\s\S]*^related:\n {2}- "\[\[@paper\]\]"$/m); assert.match(own.editor.text, /`pdf p 1` \[\[What is a self\]\] \[\[autism\]\] \[\[paper\.pdf/); assert.deepEqual(notices, []);
});
const CONCEPT = "---\ntitle:\nauthor(s):\nyear:\nsource:\ntype:\n  - \"[[concepts]]\"\ntags:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\n---\n", WORK = NOTE.replace('type: article-journal', 'type: article-journal\nauthor(s): "[[A. Author]]"\nyear: 2004');
test('New concept: the note has author, year, source and the other tags; the index lists it under the chapter; the highlight names it', async () => {
  const s = await start({ 'forms/new-concept.md': CONCEPT, 'lit/@paper.md': WORK }), own = s.app.show('lit/@paper.md'); s.v.doc.outline = [{ title: 'One', depth: 0, page: 1 }, { title: 'Notes', depth: 0, page: 5 }];
  s.p.capture(s.v, WE, M('idea', { tags: [{ name: 'Systems of Yoga', isNew: 'concept' }, { name: 'autism' }] })); await s.settled(); const t = s.app.text('archive/systems-of-yoga.md');
  assert.match(t, /^title: Systems of Yoga$[\s\S]*A\. Author[\s\S]*^year: 2004$[\s\S]*^source: "\[\[@paper\]\]"$[\s\S]*^related:\n {2}- "\[\[autism\]\]"$/m); assert.match(own.editor.text, /## One\n\n### \[\[systems-of-yoga\|Systems of Yoga\]\]\n+## Notes/); assert.match(own.editor.text, /`pdf p 1` \[\[systems-of-yoga\]\] \[\[autism\]\] \[\[paper/); assert.deepEqual(notices, []);
});
test('New concept on a highlight that is there: the same', async () => {
  const s = await start({ 'forms/new-concept.md': CONCEPT, 'lit/@paper.md': `${WORK}\n---\n\n# Highlights\n\n${mark('We').replace('[[', '[[autism]] [[')}\n` }), own = s.app.show('lit/@paper.md'); await s.p.refresh(s.v); s.p.edit(s.v, s.v.highlights[0].id); s.press('['); const f = s.v.contentEl.querySelector('.pdfr-pen input')!;
  f.type('Systems of Yoga'); f.fire('keydown', { key: 'ArrowDown' }); f.fire('keydown', { key: 'Enter' }); await s.settled(); assert.match(s.app.text('archive/systems-of-yoga.md'), /^related:\n {2}- "\[\[autism\]\]"$/m); assert.match(own.editor.text, /## Notes\n\nMy own words\.\n\n### \[\[systems-of-yoga\|/); assert.match(own.editor.text, /`p 1` \[\[autism\]\] \[\[systems-of-yoga\]\] \[\[paper/);
});
test('the tag cannot be made: the highlight is there and you are told', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'), create = s.app.vault.create; s.app.vault.create = async () => { throw new Error('disk'); };
  s.p.capture(s.v, WE, M('idea', { tags: [{ name: 'play?', isNew: 'tag' }] })); await s.settled(); s.app.vault.create = create; assert.match(own.editor.text, /\[\[play\]\] \[\[paper\.pdf.*\n> We\n$/); assert.match(notices.join(), /play.*could not be made.*nowhere/i); assert.equal(copied.length, 0);
});
test('a new tag on a mark that is in the note, and away again', async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('We')}\n` }), own = s.app.show('lit/@paper.md'); await s.p.refresh(s.v); s.p.edit(s.v, s.v.highlights[0].id); s.press('['); const f = s.v.contentEl.querySelector('.pdfr-pen input')!;
  f.type('a: b'); f.fire('keydown', { key: 'Enter' }); await s.settled(); assert.match(own.editor.text, /`p 1` \[\[a b\]\] \[\[paper/); assert.ok(s.app.file('archive/tags/a b.md')); f.fire('keydown', { key: 'Backspace' }); await s.settled(); assert.match(own.editor.text, /`p 1` \[\[paper/);
});
/** The literature note as it is after a comment: in the index, under its only chapter. */
const indexed = (words: string): string => NOTE.replace('My own words.\n', `My own words.\n\n${words} ${KEPT}\n`);
test('no other note: your words stand in the index as plain text, ending in the reference, and the highlight in the section', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.p.capture(s.v, WE, M('idea', { words: ' She does not know\n\nwho made her. ' })); await s.settled();
  assert.ok(own.editor.text.startsWith(indexed('She does not know\nwho made her.')), own.editor.text); assert.match(own.editor.text, /# Highlights\n\n> \[!hl[^\n]*\n> We\n$/);
});
test('the highlights stay in the order of the book with nothing of your among them', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.pick(11, 13); await s.settled(); s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); s.pick(21, 27); await s.settled(); assert.match(own.editor.text, /# Highlights\n\n> \[!hl[^\n]*\n> We\n\n> \[!hl[^\n]*\n> to\n\n> \[!hl[^\n]*\n> the gap\n$/);
});
test('Cmd+Z takes back highlight and words; words you have changed since stay', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.pick(11, 13); await s.settled(); const was = own.editor.text; s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); await back(s); assert.equal(own.editor.text, was);
  s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); own.editor.text = own.editor.text.replace('Mine.', 'Mine, better.'); await back(s); assert.equal(findCallouts(own.editor.text, () => true).length, 1); assert.match(own.editor.text, /Mine, better\. \[\[paper/); assert.match(notices.at(-1)!, /changed.*stay/);
});
test('words added to a mark go into the index after those that are there; words of yours from before stay where they are', async () => {
  const ref = '[[paper.pdf#page=1&selection=0,0,0,3|p 1]]', old = `${NOTE}\n---\n\n# Highlights\n\n${mark('We')}\n\nFrom before. ${ref}\n`, s = await start({ 'lit/@paper.md': old }), own = s.app.show('lit/@paper.md'); await s.p.refresh(s.v);
  const add = async (t: string) => { s.p.edit(s.v, s.v.highlights[0].id); s.press('['); const w = s.v.contentEl.querySelector('.pdfr-pen textarea')!; w.type(t); w.fire('keydown', { key: 'Enter' }); await s.settled(); };
  await add('First.'); await add('Second.'); assert.equal(own.editor.text, old.replace('My own words.\n', `My own words.\n\nFirst. ${ref}\n\nSecond. ${ref}\n`)); assert.equal(s.v.busy(), false);
});
test('the highlight cannot be written: your words are on the clipboard with it', async () => {
  const s = await start(); s.app.vault.process = async () => { throw new Error('disk'); }; s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); assert.match(copied[0], /\n> We\n\nMine\. \[\[paper\.pdf#page=1&selection=0,0,0,2\|pdf p 1\]\]$/);
});
test('Obsidian restarts while it waits: tag, highlight and words are written once', async () => {
  const s = await start({ 'forms/new-tag.md': TAG }); held(s); s.p.capture(s.v, WE, M('idea', { words: 'Mine.', tags: [{ name: 'play', isNew: 'tag' }] })); await rest(5);
  const q = new Reader(s.app); q.data = JSON.parse(s.p.kept); q.prefs = s.p.prefs; q.wire(); q.adding.noteFor = async () => s.app.file('lit/@paper.md'); q.resume(); await q.settled(); q.resume(); await q.settled();
  const t = s.app.text('lit/@paper.md'); assert.equal(t.match(/Mine\./g)!.length, 1); assert.ok(t.startsWith(indexed('Mine.'))); assert.match(t, /\[\[play\]\] \[\[paper\.pdf.*\n> We\n$/); assert.ok(s.app.file('archive/tags/play.md'));
});
test('the colour used last is kept for the next passage', async () => {
  const s = await start(); s.v.host.data = s.p.data; s.pick(0, 1, '3'); await s.settled(); assert.equal(JSON.parse(s.p.kept).color, 'concept'); s.drag(s.at(1, 11), s.at(1, 13)); s.press('['); s.v.contentEl.querySelector('.pdfr-pen input')!.fire('keydown', { key: 'Enter' }); await s.settled(); assert.match(s.app.text('lit/@paper.md'), /\[!hl\|concept\].*\n> to\n/);
});
test('names for tags: your folder of tags first, your ideas like any other note, by alias too, no literature notes; with nothing typed those used in this PDF', async () => {
  const s = await start({ 'z/yoga sutra.md': '', 'archive/tags/the word yoga.md': '', 'drafts/tantric yoga.md': '---\naliases: [tantra]\n---\n', 'lit/@paper.md': `${NOTE}\n${mark('We').replace('[[', '[[creation as play]] [[')}\n` }); await s.p.refresh(s.v); const names = s.p.names(s.v), got = (q: string) => JSON.parse(JSON.stringify(names(q)));
  assert.deepEqual(got('yoga').map((n: any) => n.text), ['the word yoga', 'yoga sutra', 'tantric yoga']); assert.deepEqual(got('tantra'), [{ link: 'tantric yoga', text: 'tantric yoga', small: 'tantra', exact: true }]); assert.deepEqual(got('paper'), []); assert.deepEqual(got('').map((n: any) => n.link), ['creation as play']);
});

// ---- your words in the note you are writing

const IDEA = '# Title analysis\n\nFirst thought.\n\nSecond thought.\n';
/** The literature note and a concept note beside the PDF; your cursor stands in the first thought. */
const writing = async (mode = 'source', files: Record<string, string> = {}) => {
  const s = await start({ 'ideas/title.md': IDEA, ...files }), own = s.app.show('lit/@paper.md'), idea = s.app.show('ideas/title.md', mode), f = s.app.file('ideas/title.md');
  idea.editor.at = IDEA.indexOf('thought'); s.p.writer.touched({ type: 'pointerdown', target: idea.content });
  return { ...s, own, idea, f, mark: async (more: any = {}) => { s.p.capture(s.v, WE, M('idea', { words: 'Mine.', ...more })); await s.settled(); } };
};
const STORED = /# Highlights\n\n> \[!hl\|idea\] `pdf p 1` \[\[paper\.pdf#page=1&selection=0,0,0,2&color=idea\|↗\]\]\n> We\n$/;
test('Enter: the highlight in the literature note, your words below the block with your cursor in the concept note', async () => {
  const s = await writing(); await s.mark(); assert.match(s.own.editor.text, STORED); assert.equal(s.idea.editor.text.replace(/\n{3,}/, '\n\n'), `# Title analysis\n\nFirst thought.\n\nMine. ${KEPT}\n\nSecond thought.\n`);
  await s.mark({ words: 'And this.' }); assert.ok(s.idea.editor.text.indexOf('Mine.') < s.idea.editor.text.indexOf('And this.') && s.idea.editor.text.indexOf('And this.') < s.idea.editor.text.indexOf('Second')); assert.equal(s.idea.focused, false); assert.deepEqual(notices, []); assert.equal(s.p.data.waiting.length, 0);
});
test('in reading view, and without a cursor of yours: at the end of your text', async () => {
  const s = await writing('preview', { 'ideas/title.md': `${IDEA}\n---\n\n# Flashcards\n` }); await s.mark(); assert.match(s.app.text('ideas/title.md'), /Second thought\.\n\nMine\. \[\[paper.*\]\]\n+---\n\n# Flashcards\n$/); assert.equal(s.idea.getMode(), 'preview');
});
test('Cmd+Enter: the highlight in the literature note, and a copy with its tags above your words in the concept note', async () => {
  const s = await writing(); await s.mark({ above: true, tags: [{ name: 'autism' }] }); assert.match(s.own.editor.text, /# Highlights\n\n> \[!hl\|idea\] `pdf p 1` \[\[autism\]\] \[\[paper[^\n]*\n> We\n$/); assert.ok(s.own.editor.text.startsWith(NOTE));
  assert.match(s.idea.editor.text, /First thought\.\n\n> \[!hl\|idea\] `pdf p 1` \[\[autism\]\] \[\[paper[^\n]*\n> We\n\nMine\. \[\[paper.*\]\]\n+Second/); assert.equal(s.v.highlights.length, 1); assert.equal(s.v.highlights[0].note.path, 'lit/@paper.md'); assert.equal(s.idea.focused, false); assert.equal(s.p.data.waiting.length, 0);
  await back(s); assert.doesNotMatch(s.idea.editor.text, /Mine|> We/); assert.equal(findCallouts(s.own.editor.text, () => true).length, 0);
  await s.mark({ above: true, words: '' }); assert.equal(s.idea.focused, true); assert.equal(s.app.active, s.idea.leaf); assert.equal(s.idea.editor.text.slice(0, s.idea.editor.at).trimEnd().endsWith('> We'), true); assert.deepEqual(notices.filter((n) => /could not/.test(n)), []);
});
test('Cmd+Enter, and the copy cannot be written: the highlight is safe, the copy with your words on the clipboard', async () => {
  const s = await writing(); s.idea.editor.transaction = () => { throw new Error('editor'); }; await s.mark({ above: true }); assert.match(s.own.editor.text, STORED); assert.equal(copied.length, 1); assert.match(copied[0], /^> \[!hl\|idea\][^\n]*\n> We\n\nMine\. \[\[paper/); assert.equal(s.p.data.waiting.length, 0);
});
test('Obsidian restarts between the highlight and its copy: each is written once', async () => {
  const s = await writing('preview'), process = s.app.vault.process; s.app.vault.process = async (f: any, fn: any) => { if (f === s.f) throw new Error('disk'); return process(f, fn); }; s.p.clipboard = async () => { throw new Error('no clipboard'); }; await s.mark({ above: true }); s.app.vault.process = process; await s.own.save();
  const q = new Reader(s.app); q.data = JSON.parse(s.p.kept); q.prefs = s.p.prefs; q.saveData = async () => {}; q.wire(); q.resume(); await q.settled(); q.resume(); await q.settled(); assert.match(s.own.editor.text, STORED); assert.equal(quotes(s.app.text('ideas/title.md')), 'We'); assert.equal(s.app.text('ideas/title.md').match(/Mine\./g)!.length, 1); assert.equal(q.data.waiting.length, 0);
});
test('Remove, and the passage is quoted in another note: you are told why its colour stays on the page', async () => {
  const s = await writing(); await s.mark({ above: true }); s.p.edit(s.v, s.v.highlights[0].id); s.v.contentEl.button('Remove').fire('click'); await s.settled(); assert.equal(findCallouts(s.own.editor.text, () => true).length, 0); assert.match(s.idea.editor.text, /> We/); assert.match(notices.at(-1)!, /still quoted in title/);
});
test('the quotation of a mark that is there: a copy in the note beside the PDF, one mark on the page, and Cmd+Z takes the copy back', async () => {
  const s = await writing(); await s.mark({ words: '' }); const was = s.idea.editor.text, own = s.own.editor.text; s.p.edit(s.v, s.v.highlights[0].id); await rest(5); s.press('[');
  assert.equal(s.v.contentEl.querySelector('.pdfr-into').textContent, 'Add comments to title'); s.v.contentEl.querySelector('.pdfr-pen textarea').type('Mine.'); s.v.contentEl.querySelector('.pdfr-quote').fire('click'); await s.settled();
  assert.equal(s.own.editor.text, own); assert.match(s.idea.editor.text, /First thought\.\n\n> \[!hl\|idea\] `pdf p 1` \[\[paper.*\n> We\n\nMine\. \[\[paper.*\]\]\n+Second/); assert.equal(s.v.highlights.length, 1); assert.equal(s.v.highlights[0].note.path, 'lit/@paper.md');
  s.p.edit(s.v, s.v.highlights[0].id); await rest(5); s.press('2'); await s.settled(); assert.equal(s.v.highlights.length, 1); assert.equal(s.v.highlights[0].found.color, 'important'); // another colour in the store is no second mark
  await back(s); await back(s); assert.equal(s.idea.editor.text, was); assert.equal(s.own.editor.text, own);
});
test('what you have marked inside a highlight is in the copy as it stands, and Cmd+Z takes the copy back', async () => {
  const s = await writing(); await s.mark({ words: '' }); s.own.editor.text = s.own.editor.text.replace('> We', '> **We** \\_'); await s.p.refresh(s.v); const was = s.idea.editor.text; s.p.edit(s.v, s.v.highlights[0].id); await rest(5); s.press('['); s.v.contentEl.querySelector('.pdfr-quote').fire('click'); await s.settled();
  assert.match(s.idea.editor.text, /\n> \*\*We\*\* \\_\n/); await back(s); assert.equal(s.idea.editor.text, was);
});
test('a tag given to a mark or taken from it is given to and taken from its quotation in another note too, and one Cmd+Z takes both back; a quotation keeps its colour', async () => {
  const s = await writing(); await s.mark({ above: true, tags: [{ name: 'autism' }] }); const was = s.idea.editor.text, own = s.own.editor.text, edit = async (): Promise<void> => { s.p.edit(s.v, s.v.highlights[0].id); await rest(5); };
  await edit(); s.press('['); s.v.contentEl.querySelector('.pdfr-pen').all().find((e: any) => e.attrs['aria-label'] === 'Without autism').fire('click'); await s.settled(); assert.doesNotMatch(s.idea.editor.text, /autism/); assert.doesNotMatch(s.own.editor.text, /autism/); assert.match(s.idea.editor.text, /Mine\./);
  await back(s); assert.equal(s.idea.editor.text, was); assert.equal(s.own.editor.text, own);
  await edit(); s.press('2'); await s.settled(); assert.match(s.idea.editor.text, /\[!hl\|idea\] `pdf p 1` \[\[autism\]\]/); assert.match(s.own.editor.text, /\[!hl\|important\]/); assert.equal(s.v.highlights.length, 1);
});
test('another note is opened beside the PDF while you write: the pen names it, and your words go there', async () => {
  const s = await writing('source', { 'ideas/second.md': '# Second\n\nText.\n' }); s.drag(s.at(1, 0), s.at(1, 1)); s.press('['); assert.equal(s.v.contentEl.querySelector('.pdfr-into').textContent, 'Add comments to title');
  s.v.contentEl.querySelector('.pdfr-pen textarea').type('Mine.'); s.idea.leaf.shown = false; const second = s.app.show('ideas/second.md'); s.p.look(); assert.equal(s.v.contentEl.querySelector('.pdfr-into').textContent, 'Add comments to second');
  s.press('1'); await s.settled(); assert.match(second.editor.text, /Mine\./); assert.doesNotMatch(s.idea.editor.text, /Mine/);
});
test('only the literature note is open: your words go into the index, wherever your cursor is; Cmd+Enter is the same as Enter', async () => {
  for (const above of [false, true]) { const s = await start(), own = s.app.show('lit/@paper.md'), hidden = s.app.show('other.md'); hidden.leaf.shown = false; own.editor.at = 0; s.p.writer.touched({ type: 'pointerdown', target: own.content });
    s.p.capture(s.v, WE, M('idea', { words: 'Mine.', above })); await s.settled(); assert.ok(own.editor.text.startsWith(indexed('Mine.'))); assert.match(own.editor.text, /# Highlights\n\n> [^\n]*\n> We\n$/); assert.equal(hidden.editor.text, 'Something else.\n'); }
});
test('the index follows the chapters of the PDF: a new one in the order of the book, away again with Cmd+Z', async () => {
  const s = await start({ 'lit/@paper.md': NOTE.replace('## Notes', '## Three') }), own = s.app.show('lit/@paper.md'), was = own.editor.text; s.v.doc.outline = ['One', 'Two', 'Three'].map((title, i) => ({ title, depth: 0, page: [1, 2, 9][i] })); const two = { kind: 'text', parts: [{ page: 2, range: { from: { item: 0, offset: 0 }, to: { item: 0, offset: 4 } } }] };
  s.p.capture(s.v, two, M('idea', { words: 'Later.' })); await s.settled(); s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); assert.match(own.editor.text, /## One\n\nMine\. [^\n]*\n\n## Two\n\nLater\. [^\n]*\n\n+## Three\n/);
  s.p.capture(s.v, WE, M('idea', { words: 'More.' })); await s.settled(); await back(s); assert.match(own.editor.text, /## One\n\nMine\. [^\n]*\n\n## Two/); await back(s); assert.doesNotMatch(own.editor.text, /## One/); await back(s); assert.doesNotMatch(own.editor.text, /## Two/); assert.ok(own.editor.text.replace(/\n{3,}/g, '\n\n').startsWith(was.replace(/\n{3,}/g, '\n\n').trimEnd()));
});
test('a PDF without a list of chapters: the pen names the chapter your words will go under, and they go there', async () => {
  const s = await start({ 'lit/@paper.md': NOTE.replace('My own words.', 'Before. [[paper.pdf#page=1|p 1]]\n\n## Later') }), own = s.app.show('lit/@paper.md'), says = () => s.v.contentEl.querySelector('.pdfr-into').textContent; s.p.data.files = {}; s.v.state.chapter = 'Notes';
  s.drag(s.at(1, 0), s.at(1, 1)); s.press('['); await rest(20); assert.equal(says(), 'Add comments to @paper › Notes'); s.press('Escape'); s.drag(s.at(2, 0), s.at(2, 3)); s.press('['); await rest(20); assert.equal(says(), 'Add comments to @paper › Later');
  s.v.contentEl.querySelector('.pdfr-pen textarea').type('Mine.'); s.v.contentEl.querySelector('.pdfr-pen textarea').fire('keydown', { key: 'Enter' }); await s.settled(); assert.match(own.editor.text, /## Later\n\nMine\. \[\[paper\.pdf#page=2/);
});
test('a page before the first chapter of the PDF: your words stand above the chapters', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.v.doc.outline = [{ title: 'Notes', depth: 0, page: 5 }, { title: 'More', depth: 0, page: 9 }]; s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); assert.ok(own.editor.text.indexOf('Mine.') < own.editor.text.indexOf('## Notes')); assert.ok(own.editor.text.indexOf('Mine.') > own.editor.text.indexOf('|PDF]]'));
});
test('three panes: the note at the right of the PDF is meant, also after you were in the one at the left', async () => {
  const s = await writing('source', { 'left.md': 'Left.\n' }), left = s.app.show('left.md'), at = (v: any, x: number): void => { v.containerEl.getBoundingClientRect = () => ({ left: x, right: x + 300, top: 0, bottom: 600, width: 300, height: 600 }); };
  at(left, 0); at(s.v, 300); at(s.idea, 600); at(s.own, 600); s.p.writer.touched({ type: 'pointerdown', target: left.content }); assert.equal(s.p.writing(s.v).path, 'ideas/title.md');
  s.idea.leaf.shown = false; assert.equal(s.p.writing(s.v), null); // the literature note stands there
  s.own.leaf.shown = false; assert.equal(s.p.writing(s.v).path, 'left.md'); // nothing at the right
  s.idea.leaf.shown = s.own.leaf.shown = true; const was = s.p.prefs; s.p.prefs = () => ({ ...was(), noteSide: 'left' }); assert.equal(s.p.writing(s.v).path, 'left.md');
});
test('two notes beside the PDF: the one you were in last', async () => {
  const s = await writing(), other = s.app.show('other.md'); assert.equal(s.p.writing(s.v).path, 'ideas/title.md'); s.p.writer.touched({ type: 'pointerdown', target: other.content }); await s.mark(); assert.match(other.editor.text, /Mine\./); assert.equal(s.idea.editor.text, IDEA);
  s.app.fire('active-leaf-change', s.idea.leaf); assert.equal(s.p.writing(s.v).path, 'ideas/title.md'); s.p.writer.touched({ type: 'keydown', key: 'a', target: s.own.content }); assert.equal(s.p.writing(s.v).path, 'ideas/title.md');
});
test('the concept note was deleted meanwhile: your words go into the index', async () => {
  for (const above of [false, true]) { const s = await writing(), free = held(s); notices.length = 0; s.p.capture(s.v, WE, M('idea', { words: 'Mine.', above })); await rest(5); s.app.all.delete('ideas/title.md'); s.app.leaves.splice(s.app.leaves.indexOf(s.idea.leaf), 1); free(); await s.settled();
    assert.ok(s.own.editor.text.startsWith(indexed('Mine.'))); assert.equal(quotes(s.own.editor.text), 'We'); assert.match(notices.join(), /title.*not there.*words are in the note of this file/); }
});
test('the concept note is renamed while it waits: your words still go there', async () => {
  const s = await writing(), free = held(s); s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await rest(5); s.app.vault.rename(s.f, 'ideas/new name.md'); free(); await s.settled(); assert.match(s.idea.editor.text, /Mine\./); assert.deepEqual(notices, []);
});
test('the highlight is written, your words fail, Obsidian restarts: one highlight, your words once', async () => {
  const s = await writing('preview'), process = s.app.vault.process; s.app.vault.process = async (f: any, fn: any) => { if (f === s.f) throw new Error('disk'); return process(f, fn); }; s.p.clipboard = async () => { throw new Error('no clipboard'); };
  await s.mark(); assert.match(s.own.editor.text, STORED); assert.match(notices.join(), /words.*title.*kept/); s.app.vault.process = process; await s.own.save();
  const q = new Reader(s.app); q.data = JSON.parse(s.p.kept); q.prefs = s.p.prefs; q.saveData = async () => {}; q.wire(); q.resume(); await q.settled(); q.resume(); await q.settled(); assert.match(s.own.editor.text, STORED); assert.equal(s.app.text('ideas/title.md').match(/Mine\. \[\[paper\.pdf#page=1&selection=0,0,0,2\|pdf p 1\]\]/g)!.length, 1); assert.equal(q.data.waiting.length, 0);
});
test('your words cannot be written: they alone are on the clipboard, the highlight stays', async () => {
  const s = await writing('preview'), process = s.app.vault.process; s.app.vault.process = async (f: any, fn: any) => { if (f === s.f) throw new Error('disk'); return process(f, fn); }; await s.mark(); assert.deepEqual(copied, [`Mine. ${KEPT}`]); assert.match(s.own.editor.text, STORED); assert.equal(s.p.data.waiting.length, 0);
});
test('another device sends back the list from before the highlight was written: it is not written again', async () => {
  const s = await writing(), w = { pdf: 'files/paper.pdf', picked: WE, color: 'idea', quote: 'We', words: 'Mine.' }; s.p.data.waiting = [{ ...w, written: { note: 'lit/@paper.md', link: { path: '', page: 1 }, label: 'p 1' } }]; s.p.take({ ...s.p.data, waiting: [w] }); assert.equal(s.p.data.waiting.length, 1); assert.ok(s.p.data.waiting[0].written);
});
test('L puts a reference at your cursor inside a sentence and marks nothing; in reading view it is on the clipboard', async () => {
  const s = await writing(); s.idea.editor.at = IDEA.indexOf(' thought'); s.drag(s.at(1, 0), s.at(1, 1)); s.press('l'); await s.settled();
  assert.equal(s.idea.editor.text, IDEA.replace('First thought', `First ${KEPT} thought`)); assert.equal(s.own.editor.text, NOTE); assert.ok(s.idea.focused); assert.equal(s.app.active, s.idea.leaf); assert.equal(s.idea.editor.text.slice(s.idea.editor.at), IDEA.slice(IDEA.indexOf(' thought'))); assert.equal(s.v.busy(), false); assert.equal(s.v.highlights.length, 0);
  const r = await writing('preview'); r.drag(r.at(1, 0), r.at(1, 1)); r.press('l'); await r.settled(); assert.deepEqual(copied, [KEPT]); assert.match(notices.join(), /clipboard/); assert.equal(r.app.text('ideas/title.md'), IDEA);
});
test('L on a mark refers to that mark; with only the literature note open it goes to your cursor there', async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('We')}\n` }), own = s.app.show('lit/@paper.md'); own.editor.at = own.editor.text.indexOf(' words'); s.p.writer.touched({ type: 'pointerdown', target: own.content }); await s.p.refresh(s.v); s.p.edit(s.v, s.v.highlights[0].id); s.press('l'); await s.settled(); assert.match(own.editor.text, /My own \[\[paper\.pdf#page=1&selection=0,0,0,3\|p 1\]\] words\./); assert.equal(s.v.highlights.length, 1);
});
test('Cmd+Z takes back the highlight and the words in the other note; words you have changed since stay', async () => {
  const s = await writing(); await s.mark(); await back(s); assert.equal(findCallouts(s.own.editor.text, () => true).length, 0); assert.doesNotMatch(s.idea.editor.text, /Mine/); assert.match(s.idea.editor.text, /First thought\.\n\n+Second thought\.\n$/);
  await s.mark(); s.idea.editor.text = s.idea.editor.text.replace('Mine.', 'Mine, better.'); await back(s); assert.equal(findCallouts(s.own.editor.text, () => true).length, 0); assert.match(s.idea.editor.text, /Mine, better\. \[\[paper/);
});
test('a click on a mark opens the pen and moves no note; it lists what you wrote about it; Show in note goes there', async () => {
  const s = await writing(); await s.mark(); s.idea.leaf.shown = false; let scrolled: any[] = []; for (const v of [s.own, s.idea]) v.editor.scrollIntoView = () => { scrolled.push(v.file.name); }; s.app.revealed = null; const open = s.app.leaves.length; s.p.edit(s.v, s.v.highlights[0].id); await rest(5);
  const pen = s.v.contentEl.querySelector('.pdfr-pen')!, said = pen.querySelectorAll('.pdfr-mine'); assert.deepEqual(scrolled, []); assert.equal(s.app.revealed, null); assert.equal(said.length, 1); assert.match(said[0].all().map((e: any) => e.text).join(' '), /Mine\..*title/); assert.doesNotMatch(said[0].all().map((e: any) => e.text).join(' '), /\[\[/);
  pen.button(/Show in note/).fire('click'); await rest(5); assert.deepEqual(scrolled, ['@paper.md']); scrolled = []; s.p.edit(s.v, s.v.highlights[0].id); s.v.contentEl.querySelector('.pdfr-mine')!.fire('click'); await rest(5); assert.deepEqual(scrolled, ['title.md']); assert.equal(s.app.revealed, s.idea.leaf); assert.equal(s.app.leaves.length, open);
});
test('a note with your words that is not open gets a tab of its own; the literature note keeps its tab', async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('We')}\n`, 'ideas/title.md': 'Mine. [[paper.pdf#page=1&selection=0,0,0,3|p 1]]\n' }); await s.p.pairs.open(s.v.leaf, s.app.file('lit/@paper.md')); await s.p.refresh(s.v); s.p.edit(s.v, s.v.highlights[0].id); s.v.contentEl.querySelector('.pdfr-mine')!.fire('click'); await rest(5);
  assert.deepEqual(s.app.leaves.filter((l: any) => l.view.type === 'markdown').map((l: any) => l.view.file.path).sort(), ['ideas/title.md', 'lit/@paper.md']);
});
test('words added to a mark go into the note you are writing; the mark stays; if they fail they are on the clipboard', async () => {
  const s = await writing('source', { 'lit/@paper.md': `${NOTE}\n${mark('We')}\n` }), was = s.own.editor.text, add = async (t: string) => { s.p.edit(s.v, s.v.highlights[0].id); s.press('['); const w = s.v.contentEl.querySelector('.pdfr-pen textarea')!; w.type(t); w.fire('keydown', { key: 'Enter' }); await s.settled(); }; await s.p.refresh(s.v);
  await add('Later.'); assert.equal(s.own.editor.text, was); assert.match(s.idea.editor.text, /First thought\.\n\nLater\. \[\[paper\.pdf#page=1&selection=0,0,0,3\|p 1\]\]\n/); s.idea.editor.transaction = () => { throw new Error('editor'); }; await add('Lost?'); assert.deepEqual(copied, ['Lost? [[paper.pdf#page=1&selection=0,0,0,3|p 1]]']);
});
test('Remove takes the highlight and leaves your paragraph', async () => {
  const s = await writing(); await s.mark(); const kept = s.idea.editor.text; s.p.edit(s.v, s.v.highlights[0].id); s.v.contentEl.button('Remove').fire('click'); await s.settled(); assert.equal(s.v.highlights.length, 0); assert.equal(s.idea.editor.text, kept);
});
test('the same passage in two notes is drawn once, whatever colour the copy has; the pen changes the one in the literature note', async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n${mark('We')}\n`, 'a first.md': `${mark('We')}\n\n${mark('We', 'important')}\n` }), own = s.app.show('lit/@paper.md'); await s.p.refresh(s.v); assert.equal(s.v.highlights.map((h: any) => `${h.note.name} ${h.found.color}`).join(), '@paper.md idea');
  s.p.edit(s.v, s.v.highlights[0].id); s.press('3'); await s.settled(); assert.match(own.editor.text, /\[!hl\|concept\]/); assert.match(s.app.text('a first.md'), /\[!hl\|idea\]/); assert.equal(s.v.highlights.length, 1);
});
test('a closed # Highlights stays closed when your words come into the index above it', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'), f = folding(s, own); s.pick(0, 1); await s.settled(); assert.ok(f.closed()); s.p.edit(s.v, s.v.highlights[0].id); s.press('['); const w = s.v.contentEl.querySelector('.pdfr-pen textarea')!; w.type('Mine.'); w.fire('keydown', { key: 'Enter' }); await s.settled(); assert.ok(own.editor.text.startsWith(indexed('Mine.'))); assert.ok(f.closed()); assert.equal(s.p.writer.hidden(own, own.editor.text.indexOf('Mine.')), false);
});

// ---- Cmd+Z takes back what you did last, never something older ----

const penOn = (s: any, q: string): void => { s.p.edit(s.v, s.v.highlights.find((h: any) => h.found.quote === q).id); };
const quotes = (t: string): string => findCallouts(t, () => true).map((f) => f.quote).join('|');
for (const open of [true, false]) test(`Cmd+Z after Remove brings that highlight back, and leaves the older one with his words (${open ? 'open' : 'closed'} note)`, async () => {
  const s = await start({ 'lit/@paper.md': `${NOTE}\n---\n\n# Highlights\n\n${mark('to', 'idea', '0,11,0,13')}\n` }), own = open ? s.app.show('lit/@paper.md') : null, text = () => own?.editor.text ?? s.app.text('lit/@paper.md'); await s.p.refresh(s.v);
  s.p.capture(s.v, WE, M('idea', { words: 'A thought.' })); await s.settled(); const was = text();
  penOn(s, 'to'); s.v.contentEl.button('Remove').fire('click'); await s.settled(); assert.equal(quotes(text()), 'We'); await back(s); assert.equal(text(), was);
  await back(s); assert.equal(quotes(text()), 'to'); assert.doesNotMatch(text(), /A thought/); assert.match(notices.at(-1)!, /your words/i, 'he is told that his words went with it');
});
test('a removed highlight comes back though you wrote elsewhere since; in a note without # Highlights at the end of your text', async () => {
  const s = await start({ 'mine.md': `Essay.\n\n${mark('to', 'idea', '0,11,0,13')}\n` }), o = s.app.show('mine.md'); await s.p.refresh(s.v);
  penOn(s, 'to'); s.v.contentEl.button('Remove').fire('click'); await s.settled(); o.editor.text = 'Essay, longer.\n'; await back(s); assert.match(o.editor.text, /^Essay, longer\.\n\n> \[!hl\|idea\][^\n]*\n> to\n+$/); assert.doesNotMatch(o.editor.text, /# Highlights/);
});
test('Cmd+Z after words added to a highlight takes the words, not the highlight', async () => {
  const s = await start({ 'mine.md': 'Essay.\n' }), o = s.app.show('mine.md'); s.p.writer.was(o); s.pick(11, 13); await s.settled(); const lit = s.app.text('lit/@paper.md');
  penOn(s, 'to'); s.press('['); const w = s.v.contentEl.querySelector('.pdfr-pen textarea')!; w.type('Later thought'); w.fire('keydown', { key: 'Enter' }); await s.settled(); assert.match(o.editor.text, /Later thought/);
  await back(s); assert.equal(o.editor.text, 'Essay.\n'); assert.equal(s.app.text('lit/@paper.md'), lit); await back(s); assert.equal(quotes(s.app.text('lit/@paper.md')), '');
});
test('Cmd+Z after another colour, a tag and Q: each step for itself; one you have changed since stays', async () => {
  const s = await start(), own = s.app.show('lit/@paper.md'); s.pick(0, 1); await s.settled(); const first = own.editor.text;
  penOn(s, 'We'); s.press('2'); await s.settled(); const red = own.editor.text; assert.notEqual(red, first); penOn(s, 'We'); s.press('q'); await s.settled(); assert.notEqual(own.editor.text, red);
  await back(s); assert.equal(own.editor.text, red); await back(s); assert.equal(own.editor.text, first);
  penOn(s, 'We'); s.press('2'); await s.settled(); own.editor.text = own.editor.text.replace('> We', '> We, he says'); const his = own.editor.text; await back(s); assert.equal(own.editor.text, his); assert.match(notices.at(-1)!, /changed since/);
});

// ---- your words never go into the note of a word ----

test('a word note in front is not the note you are writing', async () => {
  const VOCAB = '---\ncards: vocab\nen: emic\n---\n\n## en\nfrom inside\n', s = await start({ 'v/vocabulary-emic.md': VOCAB }), v = s.app.show('v/vocabulary-emic.md'); s.p.writer.was(v); assert.equal(s.p.writing(s.v), null);
  s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); assert.equal(v.editor.text, VOCAB); assert.ok(s.app.text('lit/@paper.md').startsWith(indexed('Mine.')));
});

// ---- what is reported as not written is not written ----

for (const open of [true, false]) test(`a code block he never closed: the note stays as it is, however often it is tried (${open ? 'open' : 'closed'} note)`, async () => {
  const was = `${NOTE}\n\`\`\`julia\nx = 1\n`, s = await start({ 'lit/@paper.md': was }), own = open ? s.app.show('lit/@paper.md') : null; s.p.clipboard = async () => { throw new Error('not in front'); };
  s.p.capture(s.v, WE, M('idea', { words: 'Mine.' })); await s.settled(); s.p.resume(); await s.settled(); assert.equal(own?.editor.text ?? s.app.text('lit/@paper.md'), was); assert.equal(s.p.data.waiting.length, 1);
});
