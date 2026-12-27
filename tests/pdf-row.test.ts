// Literature Reader: one key at a link that leads nowhere (reading workflow, section 8).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, doc, El, notices, obsidian } from './adapter.ts';
import { reset, rest } from './literature-reader.ts';
import { HIS_KINDS as DEFAULT_KINDS, vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default;
let on: Record<string, ((e: any) => void)[]> = {};
doc.addEventListener = (t: string, f: any) => { (on[t] ??= []).push(f); }; doc.removeEventListener = (t: string, f: any) => { on[t] = (on[t] ?? []).filter((x) => x !== f); };
beforeEach(async () => { await reset(); notices.length = 0; on = {}; doc.body = new El('body'); obsidian.Platform.isMobile = false; });

const ENTITY = "---\ntitle:\ntype:\n  - \"[[entities]]\"\nkind:\nrole:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\n---\n", LIT = 'lit/@paper.md', NOTE = '01 library/entities/Abhinavagupta.md';
function start(files: Record<string, string> = {}, kinds = DEFAULT_KINDS) {
  const app = vault({ [LIT]: '---\nyear: 2004\n---\n\n[[Abhinavagupta]] and [[people/Jayaratha]]\n', 'useful/templates/note-entity.md': ENTITY, ...files }), went: any[] = [], p = new Reader(app);
  app.workspace.openLinkText = async (...a: any[]) => { went.push(a); }; const before = app.workspace.openLinkText; app.workspace.getActiveFile = () => app.active?.view.file ?? null;
  const undo: (() => void)[] = []; p.register = (f: () => void) => { undo.push(f); };
  p.prefs = () => ({ colors: [], noteSide: 'right', opens: 'obsidian', kinds, folder: 'lit', books: 'books' }); p.saveData = async () => {}; p.wire(); p.follow();
  const fire = (t: string, e: any) => { const ev = { type: t, stopped: false, metaKey: false, ctrlKey: false, altKey: false, preventDefault() { ev.stopped = true; }, stopPropagation() {}, ...e }; for (const f of [...(on[t] ?? [])]) f(ev); return ev; };
  const at = new El('a', { cls: 'internal-link' }); (at as any).getClientRects = () => [{ left: 40, right: 90, top: 100, bottom: 120, width: 50, height: 20 }];
  const click = async (link: string, source = LIT, newLeaf: any = false) => { fire('pointerdown', { target: at, clientX: 50, clientY: 110 }); await app.workspace.openLinkText(link, source, newLeaf); };
  const key = async (k: string, e = {}) => { const ev = fire('keydown', { key: k, target: at, ...e }); await rest(10); return ev; }, row = () => doc.body.querySelector('.pdfr-make');
  return { app, p, went, before, undo, fire, click, key, row, own: app.show(LIT), at };
}

test('a click on Abhinavagupta, then 5: the entity note is in 01 library/entities with title, type, created, related; you stay where you are', async () => {
  const s = start(), n = s.app.leaves.length; await s.click('Abhinavagupta'); assert.equal(s.went.length, 0); assert.deepEqual(s.row().querySelectorAll('button').map((b: any) => b.text), ['Tag', 'Idea', 'Concept', 'Book', 'Entity', 'Chapter']); assert.match(s.row().all().map((e: any) => e.text).join(' '), /^Abhinavagupta/);
  const e = await s.key('5'); assert.equal(e.stopped, true); assert.equal(s.row(), null);
  assert.match(s.app.text(NOTE), /^---\ntitle: Abhinavagupta\ntype:\n {2}- "\[\[entities\]\]"\nkind:\nrole:\nrelated:\n {2}- "\[\[@paper\]\]"\ncreated: \d{4}-\d\d-\d\d\n---\n$/);
  assert.equal(s.app.leaves.length, n); assert.equal(s.own.file.path, LIT); assert.equal(s.own.editor.done.length, 0); assert.equal(s.went.length, 0); assert.equal(notices.length, 0);
});
test('pressed without a pointer, as a screen reader does: the row stands at the link, not in the corner of the window', async () => {
  const s = start(); (s.at as any).getBoundingClientRect = () => ({ left: 40, right: 90, top: 100, bottom: 120, width: 50, height: 20 }); doc.body.clientWidth = 1000; doc.body.clientHeight = 800;
  s.fire('pointerdown', { target: s.at, clientX: 0, clientY: 0 }); await s.app.workspace.openLinkText('Abhinavagupta', LIT, false); assert.deepEqual([s.row().style.left, s.row().style.top], ['40px', '126px']);
});
test('a click on a kind does the same, and the keyboard is not taken from the note', async () => {
  const s = start(); await s.click('Abhinavagupta'); let kept = false; s.row().fire('mousedown', { preventDefault() { kept = true; } }); assert.equal(kept, true); const b = s.row().button('Entity'); s.fire('pointerdown', { target: b }); assert.ok(s.row()); b.fire('click'); await rest(10); assert.ok(s.app.file(NOTE)); assert.equal(s.row(), null);
});
test('Cmd and a click: Obsidian as always', async () => { const s = start(); await s.click('Abhinavagupta', LIT, 'tab'); assert.deepEqual(s.went, [['Abhinavagupta', LIT, 'tab', undefined]]); assert.equal(s.row(), null); });
test('a missing picture, a canvas, a note that is no reading note: Obsidian as always', async () => {
  const s = start({ 'z/Diary.md': '[[Abhinavagupta]]', 'z/Board.canvas': '{}', 'z/There.md': '' }); for (const [l, from] of [['cover.webp', LIT], ['Map.canvas', LIT], ['#Part', LIT], ['There', LIT], ['Abhinavagupta', 'z/Diary.md'], ['Abhinavagupta', 'z/Board.canvas'], ['Abhinavagupta', '']]) await s.click(l, from);
  assert.equal(s.went.length, 7); assert.equal(s.row(), null);
});
test('a note made from a literature note: its source or related says so, and the new note comes from that literature note', async () => {
  const s = start({ '01 library/a.md': '---\nsource: "[[@paper]]"\n---\n', '01 library/b.md': '---\nrelated: [ [[Somebody]], [[@paper|the paper]] ]\n---\n' });
  await s.click('Abhinavagupta', '01 library/a.md'); await s.key('5'); assert.match(s.app.text(NOTE), /@paper/); await s.click('Utpaladeva', '01 library/b.md'); await s.key('5'); assert.match(s.app.text('01 library/entities/Utpaladeva.md'), /- "\[\[@paper\]\]"/); assert.equal(s.went.length, 0);
});
test('Escape or a click elsewhere: nothing is made', async () => {
  const s = start(), n = s.app.all.size; await s.click('Abhinavagupta'); assert.equal((await s.key('Escape')).stopped, true); assert.equal(s.row(), null); assert.equal((await s.key('5')).stopped, false);
  await s.click('Abhinavagupta'); s.fire('pointerdown', { target: new El() }); assert.equal(s.row(), null); await s.click('Abhinavagupta'); assert.equal((await s.key('Shift')).stopped, false); assert.ok(s.row()); assert.equal((await s.key('x')).stopped, false); assert.equal(s.row(), null);
  await s.click('Abhinavagupta'); assert.equal((await s.key('5', { metaKey: true })).stopped, false); assert.equal(s.row(), null); assert.equal(s.app.all.size, n); assert.equal(s.went.length, 0);
});
test('a second link while the row is open: one row, for the second', async () => { const s = start(); await s.click('Abhinavagupta'); await s.click('Utpaladeva'); assert.equal(doc.body.querySelectorAll('.pdfr-make').length, 1); await s.key('5'); assert.ok(s.app.file('01 library/entities/Utpaladeva.md')); assert.equal(s.app.all.has(NOTE), false); });
test('a link with a folder in it: the note has the last part as its name and the link leads there', async () => {
  const s = start(); await s.click('people/Jayaratha'); await s.key('5'); assert.ok(s.app.file('01 library/entities/Jayaratha.md')); assert.equal(s.own.editor.text, '---\nyear: 2004\n---\n\n[[Abhinavagupta]] and [[Jayaratha]]\n'); assert.equal(s.own.editor.done.length, 1);
});
test('a note has that name as an alias: nothing is made, the link leads there and you are told', async () => {
  const s = start({ 'z/Abhinava.md': '---\naliases: [Abhinavagupta]\n---\n' }), n = s.app.all.size; await s.click('Abhinavagupta'); await s.key('5'); assert.equal(s.app.all.size, n); assert.match(s.own.editor.text, /\[\[Abhinava\|Abhinavagupta\]\]/); assert.match(notices.join(), /Abhinava/);
});
test('the note cannot be made: you are told, and the link stays as it is', async () => { const s = start(), was = s.own.editor.text; s.app.vault.create = async () => { throw new Error('disk'); }; await s.click('people/Jayaratha'); await s.key('5'); assert.match(notices.join(), /Jayaratha.*could not be made.*disk/); assert.equal(s.own.editor.text, was); });
test('the note is there but its link cannot be changed: you are told that', async () => { const s = start(); s.own.editor.transaction = () => { throw new Error('editor'); }; await s.click('people/Jayaratha'); await s.key('5'); assert.ok(s.app.file('01 library/entities/Jayaratha.md')); assert.match(notices.join(), /Jayaratha is there, but/); });
test('Make this note: the same at the cursor; without a link that leads nowhere there, no command', async () => {
  const s = start(), ed = s.own.editor; s.app.active = s.own.leaf; ed.cm = { coordsAtPos: () => ({ left: 10, right: 10, top: 50, bottom: 70 }) }; assert.equal(s.p.makeHere(true), false); ed.at = ed.text.indexOf('gupta'); assert.equal(s.p.makeHere(true), true); assert.equal(s.row(), null);
  assert.equal(s.p.makeHere(false), true); assert.ok(s.row()); await s.key('5'); assert.ok(s.app.file(NOTE)); assert.equal(s.p.makeHere(true), false); s.app.active = null; assert.equal(s.p.makeHere(true), false);
});
test('with the reader not taking PDFs over it works too; without kinds, or on a phone, it does not; switched off, Obsidian has its own way back', async () => {
  const s = start({}, []); await s.click('Abhinavagupta'); assert.equal(s.went.length, 1); const t = start(); assert.equal(t.p.taken, false); await t.click('Abhinavagupta'); assert.ok(t.row()); for (const f of t.undo) f(); assert.equal(t.row(), null); assert.equal(t.app.workspace.openLinkText, t.before);
  obsidian.Platform.isMobile = true; const m = start(); assert.equal(m.app.workspace.openLinkText, m.before); m.app.active = m.own.leaf; m.own.editor.at = m.own.editor.text.indexOf('gupta'); assert.equal(m.p.makeHere(true), false);
});

// ---- a chapter

const PART = "---\ntitle:\nsource:\ntype:\n  - \"[[chapters]]\"\nbook:\nchapter:\npublisher:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\n---\n", CONQUEST = '01 library/conquest-of-the-levels.md', INDEX = '---\ntitle: The Yoga\nyear: 2004\npublisher: IFP\n---\n\n## III • [[conquest-of-the-levels|The Conquest of the Levels]]\n\n[[Abhinavagupta]]\n';
const headed = (files: Record<string, string> = {}) => {
  const s = start({ [LIT]: INDEX, 'useful/templates/note-chapter.md': PART, ...files }), cache = s.app.metadataCache.getFileCache;
  s.app.metadataCache.getFileCache = (f: any) => ({ ...cache(f), headings: s.app.text(f.path).split('\n').filter((l: string) => /^#+ /.test(l)).map((l: string) => ({ level: l.indexOf(' '), heading: l.replace(/^#+ /, '') })) });
  for (const [path, text] of Object.entries(files)) if (!text) s.app.file(path).stat.size = 0;
  return s;
};
const FILLED = /^---\ntitle: The Conquest of the Levels\nsource: "\[\[@paper\]\]"\ntype:\n {2}- "\[\[chapters\]\]"\nbook: The Yoga\nchapter: 3\npublisher: IFP\ncreated: \d{4}-\d\d-\d\d\n---\n$/;
test('the link in the heading of a chapter: Chapter comes first, and its note is made from the literature note', async () => {
  const s = headed(); await s.click('conquest-of-the-levels'); assert.equal(s.row().querySelectorAll('button')[0].text, 'Chapter'); await s.key('1'); assert.match(s.app.text(CONQUEST), FILLED); assert.equal(s.went.length, 0); assert.equal(s.app.text(LIT), INDEX);
});
test('the note is there and empty, as Obsidian makes it: it is asked for again, and filled; with words in it, it opens', async () => {
  const s = headed({ [CONQUEST]: '' }); await s.click('conquest-of-the-levels'); await s.key('1'); assert.match(s.app.text(CONQUEST), FILLED); assert.equal(s.app.all.size, 4);
  s.app.file(CONQUEST).stat.size = 300; await s.click('conquest-of-the-levels'); assert.equal(s.row(), null); assert.equal(s.went.length, 1);
  const t = headed({ [CONQUEST]: '' }); await t.click('conquest-of-the-levels'); t.app.all.get(CONQUEST).text = 'Mine.'; await t.key('1'); assert.equal(t.app.text(CONQUEST), 'Mine.');
});
test('Cmd and a click on it: the note is made first and then opens in the new tab; elsewhere in the note Obsidian as always', async () => {
  const s = headed(); await s.click('conquest-of-the-levels', LIT, 'tab'); assert.equal(s.went.length, 0); await s.key('1'); assert.match(s.app.text(CONQUEST), FILLED); assert.deepEqual(s.went, [[CONQUEST, LIT, 'tab', undefined]]);
  await s.click('Abhinavagupta', LIT, 'tab'); assert.equal(s.went.length, 2); assert.equal(s.row(), null);
});
