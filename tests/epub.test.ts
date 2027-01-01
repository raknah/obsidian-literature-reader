// EPUBs: what is read out of the file, that nothing of it can act, and that places in it hold. All books here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPackage } from '../src/core/epub-package.ts';
import { kept, quoteOf, readSection, scoped } from '../src/core/epub-text.ts';
import { parseXml } from '../src/core/epub-xml.ts';
import { Zip } from '../src/core/epub-zip.ts';
import { find } from '../src/core/pdf-find.ts';
import { formatReference, isEpub, parseLink, samePlace } from '../src/core/pdf-link.ts';
import { withPdf } from '../src/core/pdf-pair.ts';
import { fromEpub } from '../src/core/reference.ts';
import { adapter } from './adapter.ts';
import { epub, files, jpg, page, SECTIONS, zip } from './epub.ts';

const { Book } = adapter<any>('src/literature-reader/epub-engine.ts'), { BookStyles, SectionEl } = adapter<any>('src/literature-reader/epub-section.ts');
/** The engine's objects come from another realm. */
const J = (v: any) => JSON.parse(JSON.stringify(v));
const section = (body: string) => readSection(parseXml(page(body))), texts = (body: string): string[] => section(body).items.map((i) => i.str);

test('a ZIP, packed or not, gives back its files; anything else is refused', async () => {
  for (const packed of [false, true]) { const z = Zip.open(zip({ 'a.txt': 'über', 'b/c.txt': 'x'.repeat(5000) }, packed)); assert.deepEqual(z.names, ['a.txt', 'b/c.txt']); assert.equal(await z.text('a.txt'), 'über'); assert.equal((await z.bytes('b/c.txt')).length, 5000); }
  assert.throws(() => Zip.open(new ArrayBuffer(4))); assert.throws(() => Zip.open(new ArrayBuffer(400)));
});
test('what a book says of itself, and what it is as a reference', () => {
  const p = readPackage(files({ isbn: '9780306406157', authors: ['Winter, Ada', 'Bo Lind'] })['OPS/book.opf'] as string, 'OPS/book.opf');
  assert.deepEqual([p.title, p.isbn, p.year, p.publisher, p.cover, p.spine], ['The Lamp Keeper: A Study of Light', '9780306406157', 1999, 'Small Press', 'OPS/c.jpg', ['OPS/text/one.xhtml', 'OPS/text/two.xhtml']]);
  assert.deepEqual(fromEpub(p)!.author, [{ given: 'Ada', family: 'Winter' }, { given: 'Bo', family: 'Lind' }]);
  assert.equal(fromEpub({ ...p, title: 'Lamps E-Book' })!.title, 'Lamps'); assert.equal(fromEpub({ ...p, title: 'the_lamp_keeper' }), null); assert.equal(fromEpub({ ...p, authors: ['Unknown'] }), null); assert.equal(fromEpub({ ...p, title: '' }), null);
});
test('each paragraph is a place: words in italics, lines and spaces of the file do not change it', () => {
  assert.deepEqual(texts('<h1>One</h1>\n<p>The   keeper\n lit <em>the</em> <b>lamp</b>.</p><ul><li>First</li><li><p>Second</p></li></ul><table><tr><td>a</td><td>b</td></tr></table>'), ['One', 'The keeper lit the lamp.', 'First', 'Second', 'a', 'b']);
  const s = section('<p>One two.</p><p>Three four.</p>'); assert.equal(quoteOf(s.items, { item: 0, offset: 4 }, { item: 1, offset: 5 }), 'two.\n\nThree');
});
test('the number of a footnote is shown and not quoted; a year or an exponent stays', () => {
  assert.deepEqual(texts('<p>It went out.<sup><a href="n.xhtml#1">12</a></sup> Then dark.</p><p>So.<a epub:type="noteref" href="#n">*</a></p><p>x<sup>2</sup> in <a href="#y">1999</a></p>'), ['It went out. Then dark.', 'So.', 'x2 in 1999']);
});
test('nothing in a book can act: no scripts, frames, forms or handlers, and no style that leaves its place', () => {
  const s = section('<script>alert(1)</script><p onclick="x()" class="callout" id="a">Text<iframe src="https://x.y"/></p><form><input value="q"/></form><object data="x"/>'), all = JSON.stringify(s.root);
  assert.doesNotMatch(all, /script|onclick|iframe|input|object|alert/); assert.match(all, /b-callout/); assert.equal(s.items.length, 1);
  for (const [n, v] of [['position', 'fixed'], ['background', 'url(https://x.y/z)'], ['color', 'red'], ['width', '900px'], ['font-size', '.8em'], ['display', 'flex'], ['margin-left', 'expression(1)']]) assert.equal(kept(n, v), null, n);
  assert.equal(kept('font-size', '150%'), '1.5em'); assert.equal(kept('font-style', 'italic'), 'italic'); assert.equal(kept('font-weight', '700'), '700'); assert.equal(kept('font-weight', 'normal'), 'var(--pdfr-weight, normal)'); assert.equal(kept('text-indent', '-1em'), '-1em');
  // A picture: its size in pixels is a size in letters. Nothing else keeps one.
  assert.equal(kept('width', '72px', true), '4.5em'); assert.equal(kept('height', '24px', true), '1.5em'); assert.equal(kept('width', '72px'), null); assert.equal(kept('height', '2em'), null);
  assert.equal(kept('display', 'block'), 'block'); assert.equal(kept('margin-top', '9em'), '3em'); assert.equal(kept('margin-top', '2em'), '2em'); assert.equal(kept('margin-left', '4em'), '4em');
  assert.equal(scoped('p.note, #x', '.in'), '.in :is(p.b-note, #b-x)'); assert.equal(scoped('a{} body', '.in'), null);
});
test('a broken file is read as far as it goes', () => { assert.deepEqual(readSection(parseXml('<html><body><p>One &amp; two<p>Three<br>four</body>')).items.map((i) => i.str).join('|'), 'One & two|Three\nfour'); });
test('links into a book: written with its section, read again, and only the same place is the same', () => {
  const L = { path: 'k.epub', page: 14, range: { from: { item: 2, offset: 0 }, to: { item: 3, offset: 9 } }, color: 'idea' }, said = formatReference(L, 'ch 1');
  assert.equal(said, '[[k.epub#section=14&selection=2,0,3,9|ch 1]]'); assert.ok(samePlace(parseLink('x/k.epub#section=14&selection=2,0,3,9&color=idea')!, L)); assert.ok(!samePlace(parseLink('k.epub#section=13&selection=2,0,3,9')!, L));
  assert.ok(isEpub('A.EPUB')); assert.equal(withPdf('---\ntitle: T\npdf:\n---\n', 'k.epub')?.insert, 'epub: "[[k.epub]]"\n');
});
test('an open book: contents, printed pages only where the file marks them, chapters elsewhere, and links inside', async () => {
  const b = await Book.open(epub({}, false)); assert.equal(b.pages, 2);
  assert.deepEqual(J(b.outline.map((o: any) => [o.title, o.page])), [['Chapter 1. The Lamp', 1], ['Chapter 2. The Tide', 2]]);
  assert.equal(b.label(1).as, 'ch 1'); assert.deepEqual(J(b.label(2, { item: 2, offset: 3 })), { text: '7', sure: true }); assert.equal(b.printedAt('7').page, 2); assert.equal(b.printedAt('8'), null); assert.equal(b.paged, true);
  assert.equal((await b.landing({ file: 'OPS/text/two.xhtml', id: 'n1' })).page, 2); assert.equal(await b.landing({ file: 'OPS/none.xhtml', id: '' }), null);
  for (const [n, y] of [[1, 0], [1, 0.5], [2, 0.3]]) { const at = b.at(b.part(n, y)); assert.equal(at.page, n); assert.ok(Math.abs(at.y - y) < 1e-6); }
  assert.equal((await b.cover()).data.byteLength, jpg(1, 1).length); assert.equal(await (await Book.open(epub({ cover: null }))).cover(), null);
});
test('a book that does not name its cover: the picture that is all of its first page, never one among words', async () => {
  const of = async (first: string, more: any = { 'OPS/i/x1.jpg': jpg(843, 1300, 7) }): Promise<any> => (await Book.open(epub({ cover: null, files: { 'a.xhtml': page(first), ...SECTIONS }, more }))).cover();
  assert.deepEqual([(await of('<div><img src="../i/x1.jpg" alt="Cover"/></div>')).data.byteLength, (await of('<div><img src="../i/x1.jpg"/></div>')).ext], [5007, 'jpg']);
  assert.equal((await of('<svg xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="../i/x1.jpg"/></svg>')).data.byteLength, 5007);
  assert.equal(await of('<p>The Lamp Keeper</p><img src="../i/x1.jpg"/>'), null); assert.equal(await of('<img src="../i/x1.jpg"/><img src="../i/x1.jpg"/>'), null);
  assert.equal(await of('<img src="../i/gone.jpg"/>'), null); assert.equal(await of('<img src="https://example.org/x.jpg"/>'), null);
});
test('a drawing on white takes the colour of the paper, the cover of the book never does', async () => {
  const L = 'OPS/i/x1.jpg', first = page('<div><img src="../i/x1.jpg"/></div>'), files = { 'a.xhtml': first, ...SECTIONS }, more = { [L]: jpg(843, 1300, 7), 'OPS/i/fig.jpg': jpg(400, 300) };
  // Black lines on white, as the page of a cover in black and white and as a figure are.
  const white = new Uint8ClampedArray(120 * 120 * 4).fill(255); for (let i = 0; i < 120; i++) white.fill(0, i * 484, i * 484 + 3);
  const drawn = async (o: any, src: string): Promise<boolean> => {
    const cls: string[] = [], img: any = { naturalWidth: 400, naturalHeight: 300, dataset: {}, classList: { add: (c: string) => cls.push(c) }, ownerDocument: { win: { createEl: () => ({ getContext: () => ({ fillRect() {}, drawImage() {}, getImageData: () => ({ data: white }) }) }) } } };
    const there = new Promise<void>((done) => { img.addEventListener = (_: string, f: () => void) => { img.seen = f; }; Object.defineProperty(img, 'src', { set() { img.seen(); done(); } }); });
    SectionEl.prototype.picture.call({ from: await Book.open(epub(o)), urls: [], gone: false }, { tag: 'img', attrs: { src }, kids: [] }, { createEl: () => img }, 'OPS/text/a.xhtml');
    await there; return cls.includes('pdfr-drawn');
  };
  assert.equal(await drawn({ cover: null, files, more }, '../i/fig.jpg'), true, 'a figure');
  assert.equal(await drawn({ cover: null, files, more }, '../i/x1.jpg'), false, 'a cover the book does not name');
  assert.equal(await drawn({ files, more }, '../c.jpg'), false, 'a cover the book names');
});
test('without printed pages the label is the chapter, never a number that is printed nowhere', async () => {
  const b = await Book.open(epub({ files: { 'one.xhtml': page('<h1>On Kings</h1><p>Text.</p>'), 'two.xhtml': page('<p>More.</p>') }, nav: '<li><a href="text/one.xhtml">On Kings</a></li>' }));
  assert.equal(b.paged, false); assert.equal(b.label(1, { item: 1, offset: 0 }).as, 'On Kings'); assert.match(b.label(2).text, /^\d+%$/);
  assert.match((await Book.open(epub({ files: { 'one.xhtml': page('<p>Text.</p>') }, nav: '' }))).label(1).as, /^at \d+%$/);
});
test('a chapter with a Roman number before its name is labelled by the number; an initial is no number', async () => {
  const label = async (title: string): Promise<string> => (await Book.open(epub({ files: { 'one.xhtml': page('<p>Text.</p>') }, nav: `<li><a href="text/one.xhtml">${title}</a></li>` }))).label(1).as;
  assert.equal(await label('XVI. On Form and Mechanical Efficiency'), 'ch XVI'); assert.equal(await label('I. The Ground'), 'ch I');
  for (const t of ['C. Appendix', 'IIII. Odd', 'X the Unknown', 'Civil. Life']) assert.equal(await label(t), t);
});
test('two open books never share the name of a style: neither dresses the other', async () => {
  class Sheet { cssRules: any[] = []; replaceSync(): void {} insertRule(): void {} }
  const into: any = { defaultView: { CSSStyleSheet: Sheet }, adoptedStyleSheets: [] }, of = async (): Promise<string[]> => new BookStyles(await Book.open(epub()), into).of('OPS/text/one.xhtml', [], ['p { font-weight: bold }']);
  const [a, b] = [J(await of()), J(await of())]; assert.equal(a.length, 1); assert.notEqual(a[0], b[0]);
});
test('lists of printed pages are not shown, and nothing changes its place by it', () => {
  const shown = (n: any): string => (n.unseen ? '' : 'text' in n ? n.text : n.kids.map(shown).join('') + (/^(?:p|h\d|li)$/.test(n.tag) ? '|' : '')), look = (body: string): string => shown(section(body).root).replace(/\s+/g, ' ').replace(/ \|/g, '|').trim();
  const line = (href: string, text: string): string => `<p>\n<a href="${href}">${text}</a>\n</p>`, CONTENTS = `<h2>Contents</h2>${line('1.x', 'One')}${line('2.x', 'Two')}<br/>`;
  const PAGES = ['i', 'ii', 'iii'].map((n) => line('0.x', n)).join('') + Array.from({ length: 30 }, (_, i) => line(`${1 + Math.floor(i / 15)}.x`, String(i + 1))).join('');
  const GUIDE = `<br/><h3>Guide</h3><br/>${line('1.x', 'Start')}${line('2.x', 'Two')}`, REST = '<br/><h4>Other books</h4><p>A third.</p>';
  // As converted books have them: plain text, the numbers leading only to their chapter.
  const all = section(CONTENTS + PAGES + GUIDE + REST);
  assert.equal(look(CONTENTS + PAGES + GUIDE + REST), 'Contents|One|Two|Other books|A third.|');
  assert.equal(all.items.length, 3 + 33 + 3 + 2); assert.deepEqual([all.items[3].str, all.items[3].unseen, all.items[2].unseen, all.items.at(-1)!.str, all.items.at(-1)!.unseen], ['i', true, undefined, 'A third.', undefined]);
  assert.equal(quoteOf(all.items, { item: 2, offset: 0 }, { item: 39, offset: 5 }), 'Two\n\nOther');
  assert.equal(look(`<ul>${Array.from({ length: 12 }, (_, i) => `<li><a href="a.x#page_${i + 1}">${i + 1}</a></li>`).join('')}</ul><p>After</p>`), 'After|');
  assert.equal(find(all.items, 'start').length, 0); assert.equal(find(all.items, 'two').length, 1);
  // As the standard has them: a list with its name, or hidden.
  const nav = (attrs: string): string => `<nav ${attrs}><h2>N</h2><ol><li><a href="1.x">1</a></li></ol></nav><p>After</p>`;
  for (const a of ['epub:type="page-list"', 'epub:type="landmarks"', 'role="doc-pagelist"', 'epub:type="toc" hidden=""', 'epub:type="toc" hidden']) assert.equal(look(nav(a)), 'After|', a);
  assert.equal(look(nav('epub:type="toc"')), 'N|1|After|'); assert.equal(look('<nav epub:type="toc"><ol><li><a href="1.x">One</a><ol hidden=""><li>Deep</li></ol></li></ol></nav>'), 'One|');
});
test('what only looks like a list of pages stays: numbered chapters, few numbers, numbers in the text, a hidden note', () => {
  const shown = (n: any): string => (n.unseen ? '' : 'text' in n ? n.text : n.kids.map(shown).join(' ')), all = (body: string): void => { const s = section(body); assert.equal(s.items.some((i) => i.unseen), false); assert.equal(shown(s.root).replace(/\s+/g, ''), s.items.map((i) => i.str).join('').replace(/\s+/g, '')); };
  const links = (n: number, href: (i: number) => string): string => Array.from({ length: n }, (_, i) => `<p><a href="${href(i + 1)}">${i + 1}</a></p>`).join('');
  all(`<h2>Contents</h2>${links(40, (i) => `c${i}.x`)}`); all(`<h2>Contents</h2>${links(40, (i) => `all.x#c${i}`)}`); all(links(6, () => 'a.x')); all(links(40, () => 'all.x'));
  all(Array.from({ length: 30 }, (_, i) => `<p>${i + 1}</p>`).join('')); all(`<p>${links(30, () => 'a.x').replace(/<\/?p>/g, ' ')} and words</p>`);
  all('<p>Text</p><aside epub:type="footnote" hidden="">The note.</aside>');
});
