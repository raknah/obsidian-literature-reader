// The top of a literature note, drawn above its properties: what it shows, what a click does, and that the note stays as it is.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, notices, type El } from './adapter.ts';
import { COLORS, open, host, reset, rest } from './literature-reader.ts';
import { vault } from './pdf-vault.ts';

const Reader = (adapter<any>('src/literature-reader/main.ts')).default;
beforeEach(async () => { await reset(); notices.length = 0; });

const NOTE = `---\ntype: article-journal\ntitle: A common anomaly\nyear: 2025\ncontainer-title: Nature Neuroscience\nabstract: Priors do not update.\nauthor(s): [ [[Jean Noel]], [[Nobody Here]] ]\npdf: "[[paper.pdf]]"\n---\n\n# [[paper.pdf|PDF]]\n\n`;
const mark = (page: number, color = 'idea') => `> [!hl|${color}] \`p ${page}\` [[paper.pdf#page=${page}&selection=0,0,0,3&color=${color}|↗]]\n> words\n\n`;
const SEEN = { page: 3, y: 0.5, file: 'files/paper.pdf', pages: 4, label: '1521' };

function start(note = NOTE, data: any = {}) {
  const app = vault({ 'files/paper.pdf': '', 'lit/@paper.md': note, 'Jean Noel.md': '', 'other.md': '---\ntitle: Not a work\n---\nSee [[paper.pdf]].\n', 'lit/@book.md': '---\ntitle: Yoga\nyear: 1936\n---\n> [!hl] `p 3`\n> Kindle\n', 'lit/@empty.md': '---\ntitle:\n---\n' });
  const p = new Reader(app), went: any[] = []; p.data = data; let prefs: any = { colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', head: true, folder: 'lit', books: 'books', files: 'files', covers: 'covers', bibliography: '', body: '' }; p.prefs = () => prefs; p.saveData = async () => {}; p.wire();
  p.pairs.read = async (...a: any[]) => { went.push(a); }; app.workspace.openLinkText = async (...a: any[]) => { went.push(a); };
  /** The parts Obsidian puts above the text of a note. */
  const show = (path: string): any => {
    const v = app.show(path), s = v.contentEl.createDiv({ cls: 'cm-sizer' }), folds: boolean[] = []; s.createDiv({ cls: 'inline-title' });
    v.metadataEditor = { containerEl: s.createDiv({ cls: 'metadata-container' }), collapsed: false, setCollapse(c: boolean) { this.collapsed = c; folds.push(c); } }; v.onMarkdownFold = () => {}; v.folds = folds; v.sizer = s; return v;
  };
  const head = (v: any): El | null => v.contentEl.querySelector('.pdfr-head'), say = (v: any): string => (head(v)?.all() ?? []).map((e) => e.text).filter(Boolean).join('|');
  return { app, p, went, show, head, say, set: (c: any) => { prefs = { ...prefs, ...c }; }, draw: async () => { await p.heads.update(); await rest(2); } };
}

test('title, authors, journal and passages stand between the name of the note and its properties', async () => {
  const s = start(NOTE + mark(1) + mark(3, 'concept') + '> [!hl] `p 9`\n> Kindle, no link\n'), v = s.show('lit/@paper.md'), before = v.editor.text; await s.draw();
  assert.deepEqual(v.sizer.children.map((e: El) => e.cls), ['inline-title', 'pdfr-head', 'metadata-container']);
  assert.match(s.say(v), /A common anomaly\|.*Jean Noel.*Nobody Here.*Nature Neuroscience, 2025.*Start reading\|2 passages\|Abstract/);
  assert.equal(v.editor.text, before); assert.equal(s.app.text('lit/@paper.md'), before); assert.ok(v.contentEl.hasClass('pdfr-note'));
});
test('where you stopped, and your marks in their colours, once the PDF has been open', async () => {
  const s = start(NOTE + mark(1) + mark(3, 'concept'), { files: { k: { ...SEEN } } }), v = s.show('lit/@paper.md'); await s.draw();
  assert.match(s.say(v), /Read on from 1521/); const t = s.head(v)!.querySelectorAll('.pdfr-tk');
  assert.deepEqual(t.map((e: any) => [e.style.left, e.style.background]), [['12.5%', '#19b5b8'], ['62.5%', '#a4c115']]);
  assert.equal((s.head(v)!.querySelector('.pdfr-at') as any).style.left, '62.5%');
  s.p.data.files.k = { ...SEEN, page: 1, y: -1 }; await s.draw(); assert.match(s.say(v), /Start reading/);
});
test('clicks: read on, a mark on the line, a place on it, an author with a note; an author without one is only a name', async () => {
  const s = start(NOTE + mark(3), { files: { k: { ...SEEN } } }), v = s.show('lit/@paper.md'); await s.draw(); const h = s.head(v)!, pdf = s.app.file('files/paper.pdf'), line = h.querySelector('.pdfr-line') as any;
  line.getBoundingClientRect = () => ({ left: 100, width: 400 });
  h.button(/Read on/).fire('click'); line.fire('click', { clientX: 100 + 0.625 * 400 + 3 }); line.fire('click', { clientX: 130 });
  assert.deepEqual(s.went.map((w) => [w[0] === pdf, w[1] === v.leaf, w[2]]), [[true, true, undefined], [true, true, '#page=3&selection=0,0,0,3&color=idea'], [true, true, '#page=1']]);
  h.button('Jean Noel').fire('click'); assert.deepEqual(s.went.at(-1).slice(0, 2), ['Jean Noel', 'lit/@paper.md']); assert.throws(() => h.button('Nobody Here'));
});
test('the line and the count at the top of the literature note cover highlights in concept notes too', async () => {
  const s = start(NOTE + mark(1), { files: { k: { ...SEEN } } }), v = s.show('lit/@paper.md'); s.show('other.md').editor.text = `${mark(1)}${mark(3, 'concept')}`; await s.draw();
  assert.match(s.say(v), /2 passages/); assert.deepEqual(s.head(v)!.querySelectorAll('.pdfr-tk').map((e: any) => e.style.background), ['#19b5b8', '#a4c115']);
});
test('the abstract opens and closes, and stays open while you mark', async () => {
  const s = start(), v = s.show('lit/@paper.md'); await s.draw(); assert.doesNotMatch(s.say(v), /Priors do/);
  s.head(v)!.button('Abstract').fire('click'); await rest(2); assert.match(s.say(v), /Priors do not update/);
  v.editor.text += mark(2); await s.draw(); assert.match(s.say(v), /1 passage\|.*Priors do not update/); s.head(v)!.button('Abstract').fire('click'); await rest(2); assert.doesNotMatch(s.say(v), /Priors do/);
});
test('the properties are folded once; if you unfold them they stay so', async () => {
  const s = start(), v = s.show('lit/@paper.md'); await s.draw(); assert.equal(v.folds.join(), 'true');
  v.metadataEditor.collapsed = false; await rest(400); assert.equal(v.folds.join(), 'true,true'); // Obsidian puts back what it remembers just after a note has opened
  v.metadataEditor.collapsed = false; await s.draw(); await rest(400); assert.equal(v.folds.join(), 'true,true');
  const again = s.show('lit/@paper.md'); await s.draw(); await rest(400); assert.equal(again.folds.join(), ''); assert.equal(s.p.data.folded.join(), 'lit/@paper.md');
  s.app.vault.rename(s.app.file('lit/@paper.md'), 'lit/@new.md'); assert.equal(s.p.data.folded.join(), 'lit/@new.md');
});
test('a book without a PDF has its title and nothing to read; notes that are no literature stay as they are', async () => {
  const s = start(), b = s.show('lit/@book.md'), o = s.show('other.md'), e = s.show('lit/@empty.md'); await s.draw();
  assert.equal(s.say(b), 'Yoga|1936|Add PDF or EPUB'); assert.deepEqual([s.head(o), s.head(e)], [null, null]); assert.deepEqual([o.folds, e.folds], [[], []]);
});
test('a shared video has one line with two buttons; a lecture without its file says how to add it', async () => {
  const s = start(), V = 'https://youtu.be/aB3_d-FgH1k', went: any[] = []; s.p.adding.video = (v: any, n: any) => { went.push([v.id, n.path]); };
  await s.app.vault.create('in/a.md', `---\nurl: ${V}\n---\n`); await s.app.vault.create('in/b.md', `${V}\n`); await s.app.vault.create('lit/l.md', `---\ntitle: Lamps\nid: x1\ntype: "[[lectures]]"\nurl: ${V}\n---\n`); await s.app.vault.create('in/c.md', `---\ntype: "[[concepts]]"\nurl: ${V}\n---\n${V}\n`);
  const [a, b, l, c] = ['in/a.md', 'in/b.md', 'lit/l.md', 'in/c.md'].map((x) => s.show(x)); await s.draw();
  for (const v of [a, b]) assert.equal(s.say(v), 'Make this a lecture note|Open on YouTube'); assert.match(s.say(l), /Lamps\|.*Add its recording\|Open on YouTube/); assert.equal(s.head(c), null);
  const h = s.head(a); await s.draw(); assert.equal(s.head(a), h); h!.button('Make this a lecture note').fire('click'); assert.deepEqual(went, [['aB3_d-FgH1k', 'in/a.md']]);
  s.set({ head: false }); await s.draw(); assert.equal(s.head(a), null);
});
test('another note in the same tab, the setting, and the end of the plugin take it away', async () => {
  const s = start(), v = s.show('lit/@paper.md'); await s.draw(); v.file = s.app.file('other.md'); v.editor.text = 'x'; await s.draw(); assert.equal(s.head(v), null); assert.equal(v.contentEl.hasClass('pdfr-note'), false);
  v.file = s.app.file('lit/@paper.md'); await s.draw(); assert.ok(s.head(v)); s.set({ head: false }); await s.draw(); assert.equal(s.head(v), null);
  s.set({ head: true }); await s.draw(); assert.ok(s.head(v)); s.p.heads.clear(); assert.equal(s.head(v), null);
});
test('nothing is drawn anew while nothing has changed; in reading view it moves with the properties', async () => {
  const s = start(), v = s.show('lit/@paper.md'); await s.draw(); const h = s.head(v); await s.draw(); assert.equal(s.head(v), h);
  const other = v.contentEl.createDiv({ cls: 'mod-header' }); other.appendChild((v.metadataEditor.containerEl.remove(), v.metadataEditor.containerEl)); await s.draw();
  assert.deepEqual(other.children.map((e: El) => e.cls), ['pdfr-head', 'metadata-container']); assert.equal(v.contentEl.querySelectorAll('.pdfr-head').length, 1);
});
test('the reader keeps for the note which file it was, how long, and the page you are on; a renamed PDF keeps its place', async () => {
  const h = host(), r = await open(h, 'one', 'files/paper.pdf'), kept: any = Object.values(h.data.files)[0]; await r.scroll(200);
  assert.deepEqual([kept.file, kept.pages, kept.page, kept.label], ['files/paper.pdf', 614, 200, 'pdf p 200']);
  const s = start(NOTE, { files: { k: { ...SEEN } } }); s.app.vault.rename(s.app.file('files/paper.pdf'), 'files/b.pdf'); assert.equal(s.p.data.files.k.file, 'files/b.pdf');
});

test('a note named as its work has its title once: Obsidian\'s own, which you can still edit', async () => {
  const s = start(); await s.app.vault.create('books/Yoga.md', '---\ntitle: Yoga\nauthor(s): "[[Mircea Eliade]]"\nyear: 1936\n---\n'); const v = s.show('books/Yoga.md'); await s.draw();
  assert.ok(v.contentEl.hasClass('pdfr-named')); assert.equal(s.say(v), 'Mircea Eliade|1936|Add PDF or EPUB|1 name without a note'); assert.equal(v.sizer.children[0].cls, 'inline-title');
  const p = s.show('lit/@paper.md'); await s.draw(); assert.ok(!p.contentEl.hasClass('pdfr-named')); assert.match(s.say(p), /^A common anomaly/);
});

test('a paper without a PDF: its abstract can be read, and there is no reading line', async () => {
  const s = start(NOTE.replace('pdf: "[[paper.pdf]]"\n', '').replace('# [[paper.pdf|PDF]]\n\n', '')), v = s.show('lit/@paper.md'); await s.draw();
  assert.ok(!s.head(v)!.querySelector('.pdfr-line')); assert.doesNotMatch(s.say(v), /reading|passage/); s.head(v)!.button('Abstract').fire('click'); await rest(2); assert.match(s.say(v), /Priors do not update/);
});
test('a note without a PDF has a button for it, a note with one does not', async () => {
  const s = start(), asked: any[] = []; s.p.adding.pickFor = (n: any) => asked.push(n.path); const v = s.show('lit/@book.md'), w = s.show('lit/@paper.md'); await s.draw();
  s.head(v)!.button('Add PDF or EPUB').fire('click'); assert.deepEqual(asked, ['lit/@book.md']); assert.throws(() => s.head(w)!.button('Add PDF or EPUB'));
});
