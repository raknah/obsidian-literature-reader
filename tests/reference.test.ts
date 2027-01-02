// Literature Reader: from what a catalogue answers to a reference, its key, its properties and the bibliography. The answers are
// real ones of 2026-12-25, shortened (doi.org, Open Library, Wikipedia's citation service, PubMed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorsOf, bookProperties, booksFirst, change, citation, citekey, cslOf, editionOf, fromCitoid, fromOpenLibrary, fromRegister, isCover, oneBook, sameBook, properties, realAuthors, typed, yaml } from '../src/core/reference.ts';

const who = (...n: string[]) => n.map((s) => { const [given, family] = s.split('|'); return { given, family, sequence: 'additional', affiliation: [] }; });
const NOEL = { type: 'journal-article', title: 'A common computational and neural anomaly across mouse models of autism', DOI: '10.1038/s41593-025-01965-8', page: '1519-1532', volume: '28', issue: '7', 'container-title': 'Nature Neuroscience', language: 'en', publisher: 'Springer Science and Business Media LLC',
  issued: { 'date-parts': [[2025, 6, 3]] }, 'published-print': { 'date-parts': [[2025, 7]] }, 'journal-issue': { issue: '7', 'published-print': { 'date-parts': [[2025, 7]] } }, URL: 'http://dx.doi.org/10.1038/s41593-025-01965-8', resource: { primary: { URL: 'https://www.nature.com/articles/s41593-025-01965-8' } },
  author: who('Jean-Paul|Noel', 'Edoardo|Balzani'), subtitle: [], 'reference-count': 96 };
const BUCH = { type: 'journal-article', title: 'Collagen Supplementation on Tendon-Related Structural and Performance Outcomes: A Systematic Review', DOI: '10.3390/jfmk11010130', page: '130', volume: '11', issue: '1', 'container-title': 'Journal of Functional Morphology and Kinesiology', language: 'en',
  issued: { 'date-parts': [[2026, 3, 23]] }, 'journal-issue': { issue: '1', 'published-online': { 'date-parts': [[2026, 3]] } }, resource: { primary: { URL: 'https://www.mdpi.com/2411-5142/11/1/130' } }, author: who('Albert|Buchalski', 'Michael|Jeanfavre', 'Colby|Altorelli', 'Gretchen|Leff'),
  abstract: '<jats:p>Background: Tendons &amp; load.</jats:p><jats:p>Methods.</jats:p>' };
const YOGA = { title: 'Yoga', subtitle: 'immortality and freedom', authors: [{ name: 'Mircea Eliade' }], publishers: [{ name: 'Princeton University Press' }], publish_places: [{ name: 'Princeton, NJ' }], publish_date: '2009' };

test('a DOI answer becomes the reference your notes hold: your dates, page, address, numbers as numbers', () => {
  const p = properties(fromRegister(NOEL)!, 'noel2025common', '2026-12-25', { file: { as: 'pdf', link: 'noel2025common.pdf' } });
  assert.deepEqual(Object.keys(p), ['id', 'type', 'title', 'issued', 'page', 'URL', 'DOI', 'container-title', 'volume', 'number', 'language', 'tags', 'author', 'year', 'author(s)', 'created', 'citation', 'links', 'reading-status', 'rating', 'pdf']);
  assert.deepEqual([p.id, p.type, p.issued, p.page, p.URL, p.volume, p.number, p.year, p.tags, p.pdf], ['noel2025common', 'article-journal', { 'date-parts': [[2025, 7]] }, '1519-1532', 'https://www.nature.com/articles/s41593-025-01965-8', 28, 7, 2025, ['literature'], '[[noel2025common.pdf]]']);
  assert.deepEqual([p.author, p['author(s)']], [[{ family: 'Noel', given: 'Jean-Paul' }, { family: 'Balzani', given: 'Edoardo' }], ['[[Jean-Paul Noel]]', '[[Edoardo Balzani]]']]);
  const b = properties(fromRegister(BUCH)!, 'buchalski2026collagen', '2026-12-25', {});
  assert.deepEqual([b.issued, b['title-short'], b.abstract, b.page, 'pdf' in b], [{ 'date-parts': [[2026, 3]] }, 'Collagen Supplementation on Tendon-Related Structural and Performance Outcomes', 'Background: Tendons & load. Methods.', '130', false]);
});
test('odd answers: lists where a word is expected, markup and line ends in a title, a preprint, no date, no authors', () => {
  const x = fromRegister({ type: 'posted-content', title: ['Sleep in <i>Drosophila</i>\n   mutants'], 'container-title': [], publisher: 'arXiv', DOI: '10.48550/ARXIV.1706.03762' })!;
  assert.deepEqual([x.title, x.type, x.publisher, x.author, x.issued, x.DOI], ['Sleep in Drosophila mutants', 'article', 'arXiv', [], undefined, '10.48550/arXiv.1706.03762']);
  assert.equal(citekey(x), 'anonsleep'); assert.equal(properties(x, 'k', '2026-12-25', {}).year, null); assert.equal(fromRegister({ title: '' }), null); assert.equal(fromRegister('<html>'), null);
});
test('in the bibliography the issue of a journal is the issue, or a citation style would not print it', () => {
  const c = cslOf(properties(fromRegister(NOEL)!, 'noel2025common', '2026-12-25', {}))!;
  assert.deepEqual([c.volume, c.issue, c.number, c['container-title']], [28, 7, undefined, 'Nature Neuroscience']);
});
test('the key is BibLib\'s: family name, year, the first word that says something', () => {
  const key = (family: string, year: number, title: string): string => citekey({ type: 'book', title, author: [{ family }], issued: { 'date-parts': [[year]] } });
  assert.equal(key('Noel', 2025, 'A common computational'), 'noel2025common'); assert.equal(key('Buchalski', 2026, 'Collagen Supplementation'), 'buchalski2026collagen'); assert.equal(key('McNamara', 2022, 'The Cognitive Neuroscience of'), 'mcnamara2022cognitive');
  assert.equal(key('de Müller-Østergård', 2020, 'On the “Self”'), 'demullerostergard2020self'); assert.equal(key('Žižek', 1999, 'The 4E framework'), 'zizek19994e'); assert.equal(key('Παπαδόπουλος', 2001, 'Of the And'), 'παπαδοπουλος2001of');
  assert.equal(citekey({ type: 'report', title: 'World report', author: [{ literal: 'World Health Organization' }], issued: { 'date-parts': [[2024]] } }), 'worldhealthorganization2024world');
});
test('an ISBN: Open Library, or Wikipedia\'s service; a title in small letters stays as the catalogue has it', () => {
  const y = fromOpenLibrary('9780691142036', YOGA)!;
  assert.deepEqual([y.title, y.author, y.publisher, y['publisher-place'], y.issued, y.ISBN], ['Yoga: immortality and freedom', [{ given: 'Mircea', family: 'Eliade' }], 'Princeton University Press', 'Princeton, NJ', { 'date-parts': [[2009]] }, '9780691142036']);
  assert.deepEqual(fromOpenLibrary('1', { title: 'X', publish_date: 'Aug 31, 2022' })!.issued, { 'date-parts': [[2022]] }); assert.equal(fromOpenLibrary('1', undefined), null);
  const c = fromCitoid('9780521894852', [{ itemType: 'book', ISBN: '9780521894852 9780521719162', title: 'Conceptual mathematics: a first introduction', edition: '2nd ed', place: 'Cambridge, UK ; New York', publisher: 'Cambridge University Press', date: '2009', creators: [{ firstName: 'F. W.', lastName: 'Lawvere', creatorType: 'author' }, { firstName: 'X', lastName: 'Y', creatorType: 'translator' }] }])!;
  assert.deepEqual([c.type, c.author, c.translator, c.edition, c.issued, c.ISBN], ['book', [{ given: 'F. W.', family: 'Lawvere' }], [{ given: 'X', family: 'Y' }], '2nd ed', { 'date-parts': [[2009]] }, '9780521894852']);
  assert.equal(fromCitoid('9780521894852', [{ itemType: 'book', ISBN: '9781111111111', title: 'Another' }]), null); assert.equal(fromCitoid('1', { error: 'x' }), null);
});
test('two catalogues, one book: the second author one of them forgot, but not the translator the other one took for an author', () => {
  const lib = (isbn: string, title: string, ...n: string[]): any => ({ ...fromOpenLibrary(isbn, { title, authors: [{ name: n[0] }] })!, author: typed(n.join('\n')), type: 'book' });
  const law = oneBook(lib('1', 'Conceptual Mathematics', 'F. William Lawvere'), { ...lib('1', 'Conceptual mathematics', 'F. W. Lawvere', 'S. H. Schanuel'), edition: '2nd ed' }, 'F. William Lawvere and Stephen H. Schanuel.')!;
  assert.deepEqual([law.title, law.edition, law.author], ['Conceptual Mathematics', '2nd ed', [{ given: 'F. William', family: 'Lawvere' }, { given: 'S. H.', family: 'Schanuel' }]]);
  const yoga = oneBook(lib('2', 'Yoga', 'Mircea Eliade'), lib('2', 'Yoga', 'Mircea Eliade', 'Willard R. Trask', 'David Gordon White'), 'Mircea Eliade ; translated from the French by Willard R. Trask ; with a new introduction by David Gordon White')!; assert.deepEqual(yoga.author, [{ given: 'Mircea', family: 'Eliade' }]);
  // Without that line the two disagree and nobody can say who is right: the shorter list, which has no translators in it.
  assert.equal(oneBook(lib('2', 'Yoga', 'Mircea Eliade'), lib('2', 'Yoga', 'Mircea Eliade', 'Willard R. Trask'), '')!.author!.length, 1);
  assert.equal(oneBook({ ...lib('3', 'X', 'A'), author: [] }, lib('3', 'X', 'Ann B'), '')!.author!.length, 1); assert.equal(oneBook(null, null, ''), null); assert.equal(oneBook(null, lib('3', 'X', 'A'), '')!.title, 'X');
});
test('an accent and its letter are one sign, or a link to the file would lead nowhere; an author is not your own editor', () => {
  const b = fromOpenLibrary('1', { title: 'Ma\u0304lini\u0304', authors: [{ name: 'Somadeva Vasudeva' }] })!; assert.equal(b.title, 'M\u0101lin\u012b');
  const editor = [{ given: 'Somadeva', family: 'Vasudeva' }, { literal: 'An Institute' }]; assert.equal('editor' in oneBook(b, { ...b, editor }, '')!, false); assert.deepEqual(oneBook(b, { ...b, editor: [...editor, { family: 'Doe' }] }, '')!.editor, [{ family: 'Doe' }]);
});
test('a preprint names its server, and an abstract does not begin with the word', () => {
  const p = fromRegister({ type: 'posted-content', title: 'Speech markers', publisher: 'openRxiv', institution: [{ name: 'bioRxiv' }], DOI: '10.1101/1', abstract: '<jats:title>Abstract</jats:title><jats:p>5-MeO-DMT works.</jats:p>' })!; assert.deepEqual([p.publisher, p.abstract], ['bioRxiv', '5-MeO-DMT works.']);
});
test('summaries and workbooks stand below the book', () => {
  assert.deepEqual(booksFirst(['Summary of BREATH', 'Breath', 'Workbook for Breath', 'Summary & Analysis of X', 'The Order of Time'].map((title) => ({ title }))).map((b) => b.title), ['Breath', 'The Order of Time', 'Summary of BREATH', 'Workbook for Breath', 'Summary & Analysis of X']);
});
test('a book: among the literature notes like a paper, among the books as your book template with its key, ISBN and other names', () => {
  const y = fromOpenLibrary('9780691142036', YOGA)!, p = properties(y, 'eliade2009yoga', '2026-12-25', { cover: 'files/books/Yoga.jpg' });
  assert.deepEqual(Object.keys(p), ['id', 'type', 'title', 'issued', 'title-short', 'publisher', 'publisher-place', 'tags', 'author', 'ISBN', 'published', 'year', 'author(s)', 'created', 'citation', 'related', 'links', 'reading-status', 'rating', 'cover']); assert.deepEqual([p.type, p.published, p.cover], [['[[books]]'], 2009, 'files/books/Yoga.jpg']);
  const b = bookProperties(y, 'eliade2009yoga', '2026-12-25', { cover: 'files/books/Yoga.jpg', file: { as: 'epub', link: 'eliade2009yoga.epub' }, name: 'Yoga' });
  assert.deepEqual(Object.keys(b), ['title', 'aliases', 'author(s)', 'published', 'type', 'publisher', 'id', 'ISBN', 'publisher-place', 'tags', 'related', 'links', 'rating', 'reading-status', 'created', 'cover', 'epub']); assert.deepEqual([b.aliases, b.epub, bookProperties(y, 'k', '', { name: 'Yoga immortality and freedom' }).aliases], [['@eliade2009yoga', 'Yoga: immortality and freedom'], '[[eliade2009yoga.epub]]', ['@k']]); assert.deepEqual([b.title, b.rating, b['author(s)']], ['Yoga: immortality and freedom', null, ['[[Mircea Eliade]]']]);
});
test('the citation in words', () => {
  const of = (n: string[], more = {}): string => citation({ type: 'article-journal', title: 'T', author: n.map((family) => ({ family })), issued: { 'date-parts': [[2009]] }, ...more });
  assert.equal(of(['A', 'B', 'C'], { 'container-title': 'J', DOI: '10.1/x' }), 'A et al. (2009). T. J. https://doi.org/10.1/x'); assert.equal(of(['A', 'B']), 'A and B (2009). T.'); assert.equal(of(['A'], { publisher: 'P', title: 'Why?' }), 'A (2009). Why? P.'); assert.equal(citation({ type: 'book', title: 'T', author: [] }), 'T.');
});
test('the properties can be read back, whatever stands in a title', () => {
  const text = yaml({ id: 'x', title: 'Yoga: "Self" # 1', n: 28, page: '130', isbn: '9780691142036', issued: { 'date-parts': [[2025, 7]] }, author: [{ family: 'Noel', given: 'Jean-Paul' }, { literal: 'yes' }], type: ['[[books]]'], none: null, empty: [], created: '2026-12-25', dash: '- a', t: 'true' });
  assert.equal(text, 'id: x\ntitle: "Yoga: \\"Self\\" # 1"\nn: 28\npage: "130"\nisbn: "9780691142036"\nissued:\n  date-parts:\n    - - 2025\n      - 7\nauthor:\n  - family: Noel\n    given: Jean-Paul\n  - literal: "yes"\ntype:\n  - "[[books]]"\nnone:\nempty: []\ncreated: 2026-12-25\ndash: "- a"\nt: "true"\n');
});
test('a consortium: its members are not authors', () => {
  const all = [...who('Jean-Paul|Noel', 'Julius|Benson'), { name: 'The International Brain Laboratory' }, ...who('Dora|Angelaki', 'Daniel|Birman', 'Cristina|Savin', 'Dora E.|Angelaki')], names = ['Noel JP', 'Benson J', 'International Brain Laboratory', 'Savin C', 'Angelaki DE'];
  assert.deepEqual(authorsOf(realAuthors(all, names)), [{ given: 'Jean-Paul', family: 'Noel' }, { given: 'Julius', family: 'Benson' }, { literal: 'The International Brain Laboratory' }, { given: 'Cristina', family: 'Savin' }, { given: 'Dora E.', family: 'Angelaki' }]);
  assert.equal(realAuthors(all, []), all); assert.equal(realAuthors(all, ['Someone E']), all);
});
test('which edition of a work: one with an ISBN, in your language, of the year the catalogue names', () => {
  const e = (title: string, year: string, isbn?: string, lang = 'eng') => ({ title, publish_date: year, isbn_13: isbn ? [isbn] : undefined, languages: [{ key: `/languages/${lang}` }] });
  const list = [e('Respira', '2020', '9788408228790', 'spa'), e('Breath', '2020'), e('Breath', '2021', '9780241289129'), e('Breath', 'May 26, 2020', '9780735213616')];
  assert.equal(editionOf(list, 'Breath', '2020'), '9780735213616'); assert.equal(editionOf(list.slice(0, 3), 'Breath', '2020'), '9780241289129'); assert.equal(editionOf(list.slice(0, 1), 'Breath', '2020'), null); assert.equal(editionOf([], 'Breath', ''), null);
});
test('back out of a note: your own notes of every age give an entry; a stub without a title gives none', () => {
  const old = { id: 'mcnamara2022cognitive', type: ['[[books]]'], title: 'The Cognitive Neuroscience', issued: { 'date-parts': [[2022]] }, author: [{ family: 'McNamara', given: 'Patrick' }], ISBN: '9781108977890', published: 2022, 'reading-status': null, links: null, rating: 5, cover: 'x.jpg' };
  assert.deepEqual(cslOf(old), { id: 'mcnamara2022cognitive', type: 'book', title: 'The Cognitive Neuroscience', issued: { 'date-parts': [[2022]] }, author: [{ family: 'McNamara', given: 'Patrick' }], ISBN: '9781108977890' });
  assert.deepEqual(cslOf({ id: 'nestor2020breath', title: 'Breath', 'author(s)': ['[[James Nestor]]', '[[a/b|Ann Lee]]'], published: 2020, type: ['[[books]]'], publisher: 'Penguin UK' }), { id: 'nestor2020breath', type: 'book', title: 'Breath', publisher: 'Penguin UK', author: [{ given: 'James', family: 'Nestor' }, { given: 'Ann', family: 'Lee' }], issued: { 'date-parts': [[2020]] } });
  assert.equal(cslOf({ id: 'x', title: null }), null); assert.equal(cslOf({ title: 'No key' }), null); assert.deepEqual(cslOf({ id: 'a', title: 'T', type: 'article-journal', author: [{ family: 'Cristina Savin' }], volume: 28 })!.author, [{ family: 'Cristina Savin' }]);
});
test('editing changes what you changed: key, your links, your rating and the original year stay', () => {
  const p: Record<string, unknown> = { id: 'eliade1936yoga', type: ['[[books]]'], title: 'Yoga', issued: { 'date-parts': [[2009]] }, 'title-short': 'Yoga', author: [{ family: 'Eliade', given: 'Mircea' }], year: 1936, 'author(s)': ['[[people/Eliade|Mircea Eliade]]'], citation: 'Eliade et al. (2009). Yoga. .', rating: 5, published: 2009 };
  const was = cslOf(p)!, q = change(p, was, { ...was, title: 'Yoga: Immortality and Freedom', publisher: 'Princeton', author: [{ family: 'Eliade', given: 'Mircea' }, { family: 'Trask', given: 'Willard' }], issued: { 'date-parts': [[2010]] } });
  assert.deepEqual(q, { title: 'Yoga: Immortality and Freedom', publisher: 'Princeton', issued: { 'date-parts': [[2010]] }, published: 2010, author: [{ family: 'Eliade', given: 'Mircea' }, { family: 'Trask', given: 'Willard' }], 'author(s)': ['[[people/Eliade|Mircea Eliade]]', '[[Willard Trask]]'], citation: 'Eliade and Trask (2010). Yoga: Immortality and Freedom. Princeton.' });
  assert.deepEqual(change(p, was, was), {}); assert.equal('citation' in change({ ...p, citation: 'my own words' }, was, { ...was, title: 'Z' }), false); assert.deepEqual(change({ ...p, publisher: 'P' }, { ...was, publisher: 'P' }, was), { publisher: null, citation: 'Eliade (2009). Yoga.' });
  assert.deepEqual(change({ id: 'n', title: 'T', year: 2020, published: 2020 }, { type: 'book', title: 'T', issued: { 'date-parts': [[2020]] } }, { type: 'book', title: 'T', issued: { 'date-parts': [[2021]] } }), { issued: { 'date-parts': [[2021]] }, year: 2021, published: 2021 });
});
test('names as you type them, one to a line', () => {
  assert.deepEqual(typed('Jean-Paul Noel\n Angelaki, Dora E. \n\nPlato\nLudwig van Beethoven\n{World Health Organization}'), [{ given: 'Jean-Paul', family: 'Noel' }, { given: 'Dora E.', family: 'Angelaki' }, { family: 'Plato' }, { given: 'Ludwig', family: 'van Beethoven' }, { literal: 'World Health Organization' }]);
});
test('a picture is a cover, not the answer "none" or a grey pixel', () => {
  const b = (n: number, ...x: number[]): ArrayBuffer => { const a = new Uint8Array(n); a.set(x); return a.buffer; };
  assert.equal(isCover(b(1770, 0xff, 0xd8, 0xff)), 'jpg'); assert.equal(isCover(b(5000, 0x89, 0x50, 0x4e, 0x47)), 'png'); assert.equal(isCover(b(5000, 0x3c, 0x68)), null); assert.equal(isCover(b(43, 0xff, 0xd8, 0xff)), null);
});

test('the same book in another printing; not a review of it, not another one with that title', () => {
  const b = (title: string, a: string, type = 'book'): any => ({ type, title, author: typed(a) });
  assert.ok(sameBook(b('Breath', 'James Nestor'), b('Breath: The New Science', 'James Nestor\nX Y')));
  assert.ok(!sameBook(b('Yoga: Immortality', 'Mircea Eliade'), b('Yoga: Immortality', 'Mircea Eliade', 'article-journal'))); assert.ok(!sameBook(b('Yoga: Immortality', 'A Eliade'), b('Yoga: A Beginning', 'A Eliade'))); assert.ok(!sameBook(b('Yoga', 'Iyengar'), b('Yoga', 'Eliade')));
});

test('signs written as entities, by number, by name or in hexadecimal; an impossible number stays as it is', () => {
  const title = (s: string): string => fromRegister({ type: 'journal-article', title: s })!.title;
  assert.equal(title('L&#x2019;&eacute;t&#233; &#X41; &ouml;&Uuml;&ccedil;&ntilde;&aring; &oslash;&szlig; &alpha;-synuclein &amp; x&ndash;y&hellip;'), 'L’été A öÜçñå øß α-synuclein & x–y…');
  for (const s of ['a &#99999999; b', 'a &#x110000; b', 'a &#0; b', 'a &#xD800; b', 'a &nothing; b', 'a &xacute; b']) assert.equal(title(s), s);
});
