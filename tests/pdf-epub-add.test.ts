// Literature Reader: adding a book. Its note is called by its title and cited by its key; an EPUB says itself what it is. All books here are made up.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { quoteOf } from '../src/core/epub-text.ts';
import { removeCallout } from '../src/core/pdf-callout.ts';
import { isbn13 } from '../src/core/pdf-identify.ts';
import { locate } from '../src/core/pdf-match.ts';
import { removeWords } from '../src/core/pdf-words.ts';
import { adapter, notices, obsidian } from './adapter.ts';
import { epub, files, jpg, page, zip, type Made } from './epub.ts';
import { COLORS, reset, rest } from './literature-reader.ts';
import { vault } from './pdf-vault.ts';

const Reader = (adapter<any>('src/literature-reader/main.ts')).default, { Book } = adapter<any>('src/literature-reader/epub-engine.ts'), { stepOf } = adapter<any>('src/literature-reader/write.ts');
const ISBN = '9780306406157', sent: string[] = [];
let known: Record<string, any> = {}, offline = false;
beforeEach(async () => {
  await reset(); notices.length = 0; sent.length = 0; known = {}; offline = false;
  obsidian.requestUrl = async (o: any) => {
    const url = decodeURIComponent(o.url); sent.push(url); if (offline) throw new Error('net');
    const i = /ISBN:(\d+)/.exec(url)?.[1]; return i ? { status: 200, json: known[i] ? { [`ISBN:${i}`]: known[i] } : {} } : { status: 404, json: {} };
  };
});
const file = (o: Made = {}, name = 'lamp.epub', data = epub(o)): any => ({ name, arrayBuffer: async () => data });
function start(there: Record<string, string> = {}, more: any = {}) {
  const app = vault(there), p = new Reader(app);
  p.data = {}; p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', folder: 'lit', files: 'files/papers', books: 'books', covers: 'files/books', bibliography: '', body: '## Notes', ...more }); p.wire(); p.taken = true;
  app.views['literature-reader-which'] = (l: any) => p.whichView(l);
  app.onPdf = async (v: any) => { v.setWaiting = () => {}; v.doc = await Book.open(await app.vault.readBinary(v.file)); v.state = ((p.data.files ??= {})[v.file.path] ??= {}); await p.opened(v); };
  return { app, p, paths: () => [...app.all.keys()].sort(), add: async (f: any) => { await p.adding.addPdf(f); await rest(20); } };
}
const KEY = 'winter1999lamp', NOTE = 'books/The Lamp Keeper.md', AT = `files/books/${KEY}/${KEY}.epub`;

test('an EPUB is dropped in: note by its title among the books, key and whole title as other names, its cover, its file; nothing is asked', async () => {
  const s = start(); assert.ok(isbn13(ISBN)); await s.add(file({ isbn: ISBN }));
  assert.deepEqual(s.paths(), [NOTE, 'files/books/The Lamp Keeper A Study of Light.jpg', AT]);
  const t = s.app.text(NOTE);
  assert.match(t, new RegExp(`^---\ntitle: "The Lamp Keeper: A Study of Light"\naliases:\n {2}- "@${KEY}"\n {2}- "The Lamp Keeper: A Study of Light"\nauthor\\(s\\):\n {2}- "\\[\\[Ada Winter\\]\\]"\npublished: 1999\ntype:\n {2}- "\\[\\[books\\]\\]"\npublisher: Small Press\nid: ${KEY}\nISBN: "${ISBN}"\n`));
  assert.match(t, new RegExp(`\ncover: files/books/The Lamp Keeper A Study of Light\\.jpg\nepub: "\\[\\[${KEY}\\.epub\\]\\]"\n---\n\n# \\[\\[${KEY}\\.epub\\|EPUB\\]\\]\n\n$`));
  assert.equal(s.p.pairs.noteOf(s.app.file(AT)).path, NOTE); assert.equal(s.app.leaves.some((l: any) => l.view.type === 'literature-reader-which'), false); assert.deepEqual(notices, []);
  // Its tab says its title, not its key.
  assert.equal(s.app.leaves.find((l: any) => l.view.file?.path === AT).view.called, 'The Lamp Keeper');
  // Only its number left the Mac.
  assert.ok(sent.every((u) => u.includes(ISBN)));
});
test('the catalogue knows more: the author as printed there, the place; what the file says fills the rest', async () => {
  known = { [ISBN]: { title: 'The Lamp Keeper', authors: [{ name: 'Ada M. Winter' }], publish_places: [{ name: 'Leeds' }], publish_date: '2000' } };
  const s = start(); await s.add(file({ isbn: ISBN })); const t = s.app.text(NOTE);
  assert.match(t, /\[\[Ada M\. Winter\]\]/); assert.doesNotMatch(t, /\[\[Ada Winter\]\]/); assert.match(t, /\npublisher-place: Leeds\n/); assert.match(t, /\npublisher: Small Press\n/); assert.match(t, /\npublished: 2000\n/);
});
test('offline, and with the search for references switched off, an EPUB still gets its whole note', async () => {
  offline = true; const s = start(); await s.add(file({ isbn: ISBN })); assert.ok(s.paths().includes(NOTE)); assert.match(s.app.text(NOTE), /published: 1999/);
  sent.length = 0; offline = false; const t = start({}, { findRefs: false }); await t.add(file({ isbn: ISBN })); assert.ok(t.paths().includes(NOTE)); assert.deepEqual(sent, []);
});
test('a number of another book on its pages does not name it', async () => {
  known = { [ISBN]: { title: 'Lamp', authors: [{ name: 'Somebody Else' }], publish_date: '1950' } };
  const s = start(); await s.add(file({ files: { 'one.xhtml': `<html><body><p>By the same press: ISBN ${ISBN}</p></body></html>` }, nav: '<li><a href="text/one.xhtml">One</a></li>' }));
  assert.ok(s.paths().includes(NOTE)); assert.doesNotMatch(s.app.text(NOTE), /Somebody/);
});
test('a title another note has: the subtitle, then the author; never a bare number, and the note that is there stays', async () => {
  const there = { 'x/The Lamp Keeper.md': 'his' }, s = start({ ...there }); await s.add(file()); assert.ok(s.paths().includes('books/The Lamp Keeper A Study of Light.md')); assert.equal(s.app.text('x/The Lamp Keeper.md'), 'his');
  const t = start({ ...there }); await t.add(file({ title: 'The Lamp Keeper' })); assert.ok(t.paths().includes('books/The Lamp Keeper (Winter).md')); assert.match(t.app.text('books/The Lamp Keeper (Winter).md'), /- "@winter1999lamp"\n {2}- The Lamp Keeper\n/);
  const u = start({ 'a.md': '---\naliases: The Lamp Keeper\n---\n' }); await u.add(file({ title: 'The Lamp Keeper' })); assert.ok(u.paths().includes('books/The Lamp Keeper (Winter).md'), 'a link to the title would lead to either');
});
test('a book you have a note of already: it gets the file, its key and what is empty; what you wrote stays', async () => {
  const HIS = '---\ntitle: The Lamp Keeper\nauthor(s): [ [[Ada Winter]], [[X Y]] ]\npublished: 1998\npublisher:\ncover: files/books/his.jpg\n---\n# Part 2\n', s = start({ [NOTE]: HIS, 'files/books/his.jpg': 'x' });
  await s.add(file({ isbn: ISBN })); const t = s.app.text(NOTE);
  assert.deepEqual(s.paths().filter((p) => p.endsWith('.md')), [NOTE]); assert.match(t, /\ntitle: "?The Lamp Keeper"?\n/); assert.match(t, /published: "?1998"?\n/); assert.match(t, /his\.jpg/); assert.match(t, /\n---\n# Part 2\n$/);
  assert.match(t, /Small Press/); assert.match(t, /@winter1999lamp/); assert.equal(s.paths().filter((p) => p.endsWith('.epub')).length, 1); assert.equal(s.p.pairs.noteOf(s.app.all.get(s.paths().find((p) => p.endsWith('.epub'))!).file ?? s.app.file(s.paths().find((p) => p.endsWith('.epub'))!)).path, NOTE);
});
test('a picture that cannot be a cover gives way to the one of the book; the old picture stays where it is', async () => {
  const s = start({ [NOTE]: '---\ntitle: The Lamp Keeper\nauthor(s): [ [[Ada Winter]], [[X Y]] ]\ncover: files/books/strip.jpg\n---\n', 'files/books/strip.jpg': '' }), strip = jpg(2400, 384); s.app.all.get('files/books/strip.jpg').bytes = strip.buffer;
  await s.add(file({ isbn: ISBN })); assert.match(s.app.text(NOTE), /\ncover: "files\/books\/The Lamp Keeper A Study of Light\.jpg"\n/); assert.ok(s.paths().includes('files/books/strip.jpg'));
});
test('the same file a second time opens what is there; the PDF of a book that has its EPUB makes no second note', async () => {
  const s = start(); await s.add(file()); const n = s.paths().length; await s.add(file({}, 'again.epub')); assert.equal(s.paths().length, n); assert.match(notices.join(), /This EPUB is already in the vault/);
});
test('without a folder for books it is kept like a paper, by its key', async () => {
  { const s = start({}, { books: '' }); await s.add(file({ isbn: ISBN })); assert.equal(s.app.leaves.find((l: any) => l.view.file?.extension === 'epub').view.called, ''); }
  const s = start({}, { books: '' }); await s.add(file()); assert.deepEqual(s.paths().filter((p) => !p.endsWith('.jpg')), [`files/papers/${KEY}/${KEY}.epub`, `lit/@${KEY}.md`]); assert.match(s.app.text(`lit/@${KEY}.md`), /\nepub: /);
});
test('what cannot be read is said and not added: locked by a shop, damaged, or no book at all', async () => {
  const s = start();
  await s.add(file({}, 'a.epub', zip({ ...files(), 'META-INF/encryption.xml': '<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></enc:EncryptedData></encryption>' })));
  await s.add(file({}, 'b.epub', zip({ 'x.txt': 'x' }))); await s.add(file({}, 'c.epub', new TextEncoder().encode('hello').buffer as ArrayBuffer));
  assert.deepEqual(s.paths(), []); assert.match(notices[0], /locked by the shop/); assert.match(notices[1], /damaged/); assert.match(notices[2], /not a PDF or an EPUB/);
});
test('covers: a wide strip is no cover, a small one only if there is no other', async () => {
  const w = { key: 'k', type: 'book', title: 'The Lamp Keeper', authors: [], year: '', picture: 'https://covers.openlibrary.org/b/id/7.jpg', csl: { type: 'book', title: 'The Lamp Keeper', ISBN } }, was = obsidian.requestUrl; let small: Uint8Array | null = jpg(300, 460), big: Uint8Array | null = jpg(700, 1100, 9);
  obsidian.requestUrl = async (o: any) => { const d = o.url.includes('/isbn/') ? small : o.url.includes('/id/7') ? big : null; return d ? { status: 200, arrayBuffer: d.buffer } : was(o); };
  const size = async (page?: any): Promise<number> => { const s = start(), p = await s.p.library.cover(w, page); return p ? s.app.file(p).stat.size : 0; };
  assert.equal(await size(async () => ({ data: jpg(2400, 384).buffer, cover: true })), 5009); assert.equal(await size(async () => ({ data: jpg(900, 1300, 3).buffer, cover: true })), 5003);
  big = null; assert.equal(await size(), 5000); small = jpg(800, 100); assert.equal(await size(), 0);
});
test('no empty picture is ever kept: a book without a cover gets none, an empty file is no cover, a drawing keeps its own ending', async () => {
  const s = start(); await s.add(file({ isbn: ISBN, cover: null })); assert.deepEqual(s.paths(), [NOTE, AT]); assert.doesNotMatch(s.app.text(NOTE), /cover: \S/);
  const w = { key: 'k', type: 'book', title: 'The Lamp Keeper', authors: [], year: '', csl: { type: 'book', title: 'The Lamp Keeper' } }, none = async () => ({ data: new ArrayBuffer(0), cover: true });
  assert.equal(await start().p.library.cover(w, none), null);
  assert.equal(await start().p.library.cover(w, async () => ({ data: new TextEncoder().encode('<svg/>').buffer, cover: true, ext: 'svg' })), 'files/books/The Lamp Keeper.svg');
  const old = 'files/books/The Lamp Keeper.jpg', t = start({ [old]: '' }); Object.assign(t.app.all.get(old), { bytes: new ArrayBuffer(0) }); t.app.file(old).stat.size = 0;
  assert.equal(await t.p.library.cover(w, async () => ({ data: jpg(900, 1300).buffer, cover: true })), 'files/books/The Lamp Keeper 2.jpg');
});
test('a note whose cover is an empty file gets the one of the book; the empty file stays', async () => {
  const bad = 'files/books/The Lamp Keeper A Study of Light.webp', s = start({ [NOTE]: `---\ntitle: The Lamp Keeper\nauthor(s): [ [[Ada Winter]], [[X Y]] ]\ncover: ${bad}\n---\n`, [bad]: '' });
  Object.assign(s.app.all.get(bad), { bytes: new ArrayBuffer(0) }); s.app.file(bad).stat.size = 0;
  await s.add(file({ isbn: ISBN })); assert.match(s.app.text(NOTE), /\ncover: "?files\/books\/The Lamp Keeper A Study of Light\.jpg"?\n/); assert.ok(s.paths().includes(bad));
});
test('verse in a book: marked, another colour, removed and back; and a comment that ends in code hides no highlight', async () => {
  const s = start(), verse = '<h1>Songs</h1><p>The lamp is low,<br/>and dark the stair,<br/>- and none will know.</p><p>After it he slept.</p>';
  await s.add(file({ files: { 'one.xhtml': page(verse) }, nav: '<li><a href="text/one.xhtml">Songs</a></li>' }));
  const pdf = s.app.file(s.paths().find((p: string) => p.endsWith('.epub'))!), note = s.p.pairs.noteOf(pdf), w = s.p.writer, before = await w.text(note), items = await (await Book.open(await s.app.vault.readBinary(pdf))).items(1), i = items.findIndex((t: any) => t.str.startsWith('The lamp'));
  const range = { from: { item: i, offset: 0 }, to: { item: i, offset: items[i].str.length } }, link = { path: pdf.path, page: 1, range, color: 'idea' }, quote = quoteOf(items, range.from, range.to); assert.equal(quote.split('\n').length, 3);
  const { found, text } = await w.store(note, pdf, { color: 'idea', label: 'ch 1', concepts: [], links: [link], quote }); assert.equal(found.quote, quote); assert.deepEqual(locate(found.quote, 1, range, () => items), { page: 1, range });
  const stored = await w.text(note); let step: any; await w.change(note, pdf, found, (t: string, f: any) => { const c = [removeCallout(t, f)]; step = stepOf(t, f, c, true); return c; });
  assert.doesNotMatch(await w.text(note), /stair|none will/); assert.ok(await w.putBack(note, pdf, step)); assert.equal(await w.text(note), stored); assert.ok(stored.includes(text) && !before.includes('stair'));
  const said = w.said(note, pdf, link, 'ch 1', 'Like this:\n```js\nlet x = 1\n```'); await w.comment(note, pdf, { chapter: 'Songs', later: [] }, said);
  assert.equal((await s.p.marks.found(pdf, note)).length, 1); assert.equal((await s.p.marks.words(pdf))[0]?.text.includes('let x = 1'), true); assert.ok(await w.insert(note, (t: string) => removeWords(t, said)));
});
