// Notes from your templates (reading workflow, Task 5): the rules. The five templates are your, word for word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_KINDS as NEUTRAL, addKind, bare, chapterProps, fileName, fill, known, originOf, renameKind, sameName, type Kind, type Origin } from '../src/core/note-make.ts';
import { HIS_KINDS } from './pdf-vault.ts';

const BOOK = "---\ntitle:\nauthor(s):\npublished:\ntype:\n  - \"[[books]]\"\npublisher:\ntags:\n  - literature\nrelated:\nrating:\nreading-status:\n  - to-read\ncreated: \"<% tp.date.now('YYYY-MM-DD') %>\"\ncover:\naliases:\n---\n\n";
const CONCEPT = "---\ntitle:\nauthor(s):\nyear:\nsource:\ntype:\n  - \"[[concepts]]\"\nconfidence:\ntags:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\nstatus:\naliases:\n---\n\n\n\n---\n\n# Flashcards\n\n";
const ENTITY = "---\ntitle:\ntype:\n  - \"[[entities]]\"\nkind:\nrole:\ntradition:\nimage:\nimage-source:\ntags:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\nstatus:\n  - stub\naliases:\n---\n\n## Books\n\n![[books.base#Author]]\n\n## Other works\n\n![[entities.base#Works]]\n";
const IDEA = "---\ntitle: \nauthor(s):\nyear:\nsource: \ntype:\n  - \"[[ideas]]\"\nconfidence: \ntags:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\nstatus:\naliases:\n---\n\n\n\n\n\n\n---\n\n# References";
const TAG = "---\ntitle:\ntype:\n  - \"[[tags]]\"\ntags:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\nstatus:\n  - stub\naliases:\n---\n\n\n\n";

const DAY = '2026-12-26';
/** Your, from before the defaults became neutral. */
const DEFAULT_KINDS = HIS_KINDS;
const kind = (id: string): Kind => DEFAULT_KINDS.find((k) => k.id === id)!;
const VASUDEVA: Origin = { link: '[[@vasudeva2004yoga]]', authors: ['[[Somadeva Vasudeva]]'], year: 2004 };
const made = (id: string, template: string, title: string, from: Origin | null = VASUDEVA, aliases?: string[]) => fill(template, DAY, known(kind(id), title, DAY, from, aliases))!;
const lines = (...l: string[]) => l.join('\n');
/** The properties of a made note. */
const top = (note: string) => note.slice(0, note.indexOf('\n---', 3) + 4);

test('your six kinds, in the order of the row, with their folders and templates', () => {
  assert.deepEqual(DEFAULT_KINDS.map((k) => [k.name, k.folder, k.template, k.type]), [
    ['Tag', '01 library/tags', 'useful/templates/note-tag.md', '[[tags]]'],
    ['Idea', '03 ideas', 'useful/templates/note-idea.md', '[[ideas]]'],
    ['Concept', '01 library', 'useful/templates/note-concept.md', '[[concepts]]'],
    ['Book', '01 library/books', 'useful/templates/note-book-to-read.md', '[[books]]'],
    ['Entity', '01 library/entities', 'useful/templates/note-entity.md', '[[entities]]'],
    ['Chapter', '01 library', 'useful/templates/note-chapter.md', '[[chapters]]'],
  ]);
  assert.deepEqual(DEFAULT_KINDS.map((k) => k.ask), [['tags'], ['tags'], ['tags'], ['author(s)', 'tags'], ['kind', 'role', 'tradition'], ['tags']]);
});

test('the neutral kinds, for a vault of any layout: five of the ids the code knows, no templates, no types', () => {
  assert.deepEqual(NEUTRAL.map((k) => [k.id, k.name, k.folder, k.template, k.type, k.ask]), [
    ['tag', 'Tag', 'Tags', '', '', ['tags']],
    ['idea', 'Idea', 'Ideas', '', '', ['tags']],
    ['concept', 'Concept', 'Concepts', '', '', ['tags']],
    ['book', 'Book', 'Books', '', '', ['author(s)', 'tags']],
    ['chapter', 'Chapter', 'Chapters', '', '', ['tags']],
  ]);
  for (const k of NEUTRAL) assert.doesNotMatch(bare(known(k, 'x', DAY, VASUDEVA)), /type:/);
});

test('a concept note from the Vasudeva note', () => {
  const note = made('concept', CONCEPT, 'Mālinīvijayottaratantra Title Analysis');
  assert.equal(note, CONCEPT
    .replace('title:', 'title: Mālinīvijayottaratantra Title Analysis')
    .replace('author(s):', 'author(s):\n  - "[[Somadeva Vasudeva]]"')
    .replace('year:', 'year: 2004')
    .replace('source:', 'source: "[[@vasudeva2004yoga]]"')
    .replace("<% tp.date.now('YYYY-MM-DD') %>", DAY));
  assert.ok(note.endsWith('---\n\n# Flashcards\n\n'));
  assert.match(note, /^related:$/m); // a concept note is joined by its source, not by related
});

test('an idea gets the source and related; its blank lines and its missing last line end stay', () => {
  const note = made('idea', IDEA, 'What is a self');
  assert.equal(note, IDEA
    .replace('title: ', 'title: What is a self')
    .replace('author(s):', 'author(s):\n  - "[[Somadeva Vasudeva]]"')
    .replace('year:', 'year: 2004')
    .replace('source: ', 'source: "[[@vasudeva2004yoga]]"')
    .replace('related:', 'related:\n  - "[[@vasudeva2004yoga]]"')
    .replace("<% tp.date.now('YYYY-MM-DD') %>", DAY));
  assert.ok(note.endsWith('# References'));
});

test('a tag keeps status: stub and gets related', () => {
  assert.equal(made('tag', TAG, 'recognition'), TAG
    .replace('title:', 'title: recognition')
    .replace('related:', 'related:\n  - "[[@vasudeva2004yoga]]"')
    .replace("<% tp.date.now('YYYY-MM-DD') %>", DAY));
});

test('an entity: related is filled; kind, role, tradition and image are not guessed', () => {
  const note = made('entity', ENTITY, 'Abhinavagupta');
  assert.match(note, /^title: Abhinavagupta$/m);
  assert.match(note, /^related:\n  - "\[\[@vasudeva2004yoga\]\]"$/m);
  assert.match(note, /^kind:\nrole:\ntradition:\nimage:\nimage-source:\ntags:$/m);
  assert.ok(note.endsWith('![[books.base#Author]]\n\n## Other works\n\n![[entities.base#Works]]\n'));
});

test('a book: the date in quotes, the abbreviation as alias, its own type and tags untouched, no author of the citing work', () => {
  const note = made('book', BOOK, 'Tantrāloka', VASUDEVA, ['TĀ']);
  assert.equal(note, BOOK
    .replace('title:', 'title: Tantrāloka')
    .replace('related:', 'related:\n  - "[[@vasudeva2004yoga]]"')
    .replace("<% tp.date.now('YYYY-MM-DD') %>", DAY)
    .replace('aliases:', 'aliases:\n  - TĀ'));
  assert.match(note, /^author\(s\):\npublished:$/m);
});

test('from no literature note: title and date only, nothing made up', () => {
  assert.deepEqual(known(kind('idea'), 'x', DAY, null), { title: 'x', type: ['[[ideas]]'], created: DAY });
  assert.deepEqual(known(kind('idea'), 'x', DAY, { link: '[[@a]]', authors: [], year: '' }), { title: 'x', type: ['[[ideas]]'], created: DAY, related: ['[[@a]]'], source: '[[@a]]' });
});

test('a bare link and a year in text are written as a link and a number; a kind you add is offered everything', () => {
  const own: Kind = { id: 'passage', name: 'Passage', folder: 'p', template: 't.md', type: '[[passages]]', ask: [] };
  const p = known(own, '  a\n title ', DAY, { link: '@a', authors: ['[[A]]', ' '], year: '1987' });
  assert.deepEqual(p, { title: 'a title', type: ['[[passages]]'], created: DAY, related: ['[[@a]]'], 'author(s)': ['[[A]]'], year: 1987, source: '[[@a]]' });
});

test('titles that mean something else to YAML are quoted, and a Templater command in one is not run', () => {
  const title = (t: string) => /^title: (.*)$/m.exec(made('tag', TAG, t))![1];
  assert.equal(title('"Know thyself"'), '"\\"Know thyself\\""');
  assert.equal(title('Self: an essay'), '"Self: an essay"');
  assert.equal(title('C # major'), '"C # major"');
  assert.equal(title('# one'), '"# one"');
  assert.equal(title('[[x]]'), '"[[x]]"');
  assert.equal(title('- and'), '"- and"');
  assert.equal(title('yes'), '"yes"');
  assert.equal(title('1984'), '"1984"');
  assert.equal(title('?!'), '"?!"');
  assert.equal(title('Kṣemarāja on "vimarśa" [2]'), '"Kṣemarāja on \\"vimarśa\\" [2]"');
  assert.equal(title('śiva'.normalize('NFD')), 'śiva'.normalize('NFD')); // loose accents are letters too
  assert.doesNotMatch(made('tag', TAG, '<% tp.system.prompt() %>'), /<%/);
});

test('a template with another command is not used', () => {
  for (const c of ['<% tp.file.title %>', '<%* await tp.file.rename("x") %>', "<% tp.date.now('YYYY') %>", "<% tp.date.now('YYYY-MM-DD', 7) %>", "<%- tp.date.now('YYYY-MM-DD') %>", '<% unclosed'])
    assert.equal(fill(TAG + c, DAY, {}), null, c);
  assert.equal(fill('<% tp.date.now("YYYY-MM-DD") %> and <%tp.date.now()%>', DAY, {}), `${DAY} and ${DAY}`);
});

test('a property that has a value, in any shape, is left alone', () => {
  const t = lines('---', 'title: Mine', 'type:', '  - "[[books]]"', '', 'related:', '- "[[y]]"', 'author(s): ["[[z]]"]', 'year: 0', 'source:', '  "[[on the next line]]"', 'created: |', '  once', '---', 'body', 'source:', '');
  assert.equal(made('idea', t, 'x'), t);
});

test('empty in any spelling is filled; comments stay; a key is found in quotes and with other capitals', () => {
  const t = lines('---', 'Title: ""', 'type: []', "created: ''", 'related: ~', '"author(s)": [ ]', 'year: null', 'source: # where from', '---', '');
  assert.equal(made('idea', t, 'x'), lines('---', 'Title: x', 'type:', '  - "[[ideas]]"', `created: ${DAY}`, 'related:', '  - "[[@vasudeva2004yoga]]"', '"author(s)":', '  - "[[Somadeva Vasudeva]]"', 'year: 2004', 'source: "[[@vasudeva2004yoga]]" # where from', '---', ''));
  assert.equal(made('tag', '---\ntitle: a\ntype: b\ncreated: c\nrelated: # see\n---\n', 'x'), '---\ntitle: a\ntype: b\ncreated: c\nrelated: # see\n  - "[[@vasudeva2004yoga]]"\n---\n');
});

test('title, type and created are added at the end of the properties if missing, and nothing else is', () => {
  assert.equal(made('idea', '---\ntags:\n  - a\n---\ntext\n', 'x'), `---\ntags:\n  - a\ntitle: x\ntype:\n  - "[[ideas]]"\ncreated: ${DAY}\n---\ntext\n`);
  assert.equal(made('tag', '---\n---\n', 'x'), `---\ntitle: x\ntype:\n  - "[[tags]]"\ncreated: ${DAY}\n---\n`);
});

test('a template without properties gets title, type and created above its text', () => {
  const head = `---\ntitle: x\ntype:\n  - "[[ideas]]"\ncreated: ${DAY}\n---\n`;
  assert.equal(made('idea', '# Flashcards\n', 'x'), `${head}# Flashcards\n`);
  assert.equal(made('idea', '', 'x'), head);
  assert.equal(made('idea', '---\nnever closed\n', 'x'), `${head}---\nnever closed\n`);
});

test('Windows line ends and a byte order mark are kept', () => {
  const crlf = (s: string) => s.replace(/\n/g, '\r\n');
  assert.equal(made('concept', crlf(CONCEPT), 'x'), crlf(made('concept', CONCEPT, 'x')));
  assert.equal(made('tag', crlf('---\n---\nb\n'), 'x'), crlf(made('tag', '---\n---\nb\n', 'x')));
  assert.equal(made('tag', crlf('b\n'), 'x'), crlf(made('tag', 'b\n', 'x')));
  assert.equal(made('tag', `\uFEFF${TAG}`, 'x'), `\uFEFF${made('tag', TAG, 'x')}`);
});

test('without a usable template: title, type, created', () => {
  assert.equal(bare(known(kind('concept'), 'a: b', DAY, VASUDEVA, ['c'])), `---\ntitle: "a: b"\ntype:\n  - "[[concepts]]"\ncreated: ${DAY}\n---\n`);
  assert.equal(top(made('tag', TAG, 'x')).split('\n').length, 12);
});

test('the same name with other capitals or loose accents is the same name', () => {
  assert.ok(sameName('Mālinī', 'mĀLINĪ'.normalize('NFD')));
  assert.ok(sameName(' Śiva ', 'śiva'));
  assert.ok(!sameName('Siva', 'Śiva'));
  assert.ok(!sameName('a-b', 'a b'));
});

test('a name Obsidian cannot use as a file: the file goes without the sign, the title keeps it', () => {
  assert.equal(fileName('what is a self?', 'as typed'), 'what is a self');
  assert.equal(fileName('a\\b/c:d*e?f"g<h>i|j#k^l[m]n', 'as typed'), 'a b c d e f g h i j k l m n');
  assert.equal(fileName('  .hidden  ', 'as typed'), 'hidden');
  assert.equal(fileName('Śiva'.normalize('NFD'), 'as typed'), 'Śiva'.normalize('NFC'));
  assert.equal(known(kind('tag'), 'what is a self?', DAY, null).title, 'what is a self?');
});

test('Mālinīvijayottaratantra Title Analysis becomes mālinīvijayottaratantra-title-analysis', () => {
  assert.equal(fileName('Mālinīvijayottaratantra Title Analysis', 'hyphens'), 'mālinīvijayottaratantra-title-analysis');
  assert.equal(fileName("Śiva's [two] bodies: a note".normalize('NFD'), 'hyphens'), 'śivas-two-bodies-a-note');
});

test('only signs, or a very long title, still give a file that can be made', () => {
  for (const how of ['as typed', 'hyphens'] as const) assert.equal(fileName(' ?#[]... ', how).toLowerCase(), 'untitled');
  for (const how of ['as typed', 'hyphens'] as const) {
    const long = fileName('ā '.repeat(300), how);
    assert.ok(Buffer.byteLength(long) <= 200 && Buffer.byteLength(long) > 190 && !/[ -]$/.test(long), how);
  }
});

test('author and year of a literature note, however it holds them', () => {
  const link = '[[@a]]';
  assert.deepEqual(originOf(link, { 'author(s)': ['[[A]]', '[[01 library/entities/B|B]]'], year: 1983, published: 1990, author: [{ family: 'C' }] }), { link, authors: ['[[A]]', '[[01 library/entities/B|B]]'], year: 1983 });
  assert.deepEqual(originOf(link, { 'author(s)': null, author: [{ family: 'Vasudeva', given: 'Somadeva' }, { literal: 'A group: one' }], issued: { 'date-parts': [[2004]] } }), { link, authors: ['[[Somadeva Vasudeva]]', '[[A group one]]'], year: 2004 });
  assert.deepEqual(originOf(link, { 'author(s)': '[[A]]', year: '', published: '1987-02-01' }), { link, authors: ['[[A]]'], year: '1987' });
  assert.deepEqual(originOf(link, { published: 'ca. 1000' }), { link, authors: [], year: 'ca. 1000' });
  assert.deepEqual(originOf(link, null), { link, authors: [] });
});

test('a kind you add: a key of its own, nine at most, no name twice, nothing said of its type', () => {
  const a = addKind(DEFAULT_KINDS, { name: ' Source  Passage ', folder: '/01 library/passages/', template: 'useful/templates/note-passage.md' })!;
  assert.deepEqual(a[6], { id: 'source-passage', name: 'Source Passage', folder: '01 library/passages', template: 'useful/templates/note-passage.md', type: '', ask: ['tags'] });
  assert.equal(DEFAULT_KINDS.length, 6);
  for (const name of ['', ' ', 'tag', 'IDEA']) assert.equal(addKind(DEFAULT_KINDS, { name, folder: '', template: '' }), null, name);
  assert.ok(!('type' in known(a[6], 'x', DAY, null)));
  assert.equal(bare(known(a[6], 'x', DAY, null)), `---\ntitle: x\ncreated: ${DAY}\n---\n`);
  let all = DEFAULT_KINDS; for (let n = 7; n < 10; n++) all = addKind(all, { name: `Kind ${n}`, folder: '', template: '' })!;
  assert.equal(addKind(all, { name: 'Tenth', folder: '', template: '' }), null);
});

test('a renamed kind stays what it is, and a new one with the old name is another', () => {
  const a = renameKind(DEFAULT_KINDS, 2, 'Notion')!;
  assert.deepEqual([a[2].id, a[2].name, DEFAULT_KINDS[2].name], ['concept', 'Notion', 'Concept']);
  assert.equal(renameKind(DEFAULT_KINDS, 2, 'tag'), null); assert.equal(renameKind(DEFAULT_KINDS, 2, ' '), null);
  assert.equal(renameKind(DEFAULT_KINDS, 2, 'CONCEPT')![2].name, 'CONCEPT');
  assert.equal(addKind(a, { name: 'Concept', folder: '', template: '' })![6].id, 'concept-2');
});

const CHAPTER = "---\ntitle:\nauthor(s):\nyear:\nsource:\ntype:\n  - \"[[chapters]]\"\nbook:\nchapter:\npages:\npublisher:\nrating:\ntags:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\nstatus: raw\naliases:\n---\n\n";
test('a chapter: its properties come from the literature note of its book, its own number and pages with them', () => {
  const book = { id: 'vasudeva2004yoga', title: 'The Yoga of the Mālinīvijayottaratantra', 'title-short': 'The Yoga', aliases: ['x'], publisher: 'IFP', rating: 5, cover: 'c.webp', status: 'raw', tags: ['literature', 'yoga'], related: ['[[@goodall1998]]'], position: { start: 1 } };
  const { props, more } = chapterProps(book, { chapter: 3, pages: '143–201' });
  assert.deepEqual(props, { book: 'The Yoga', chapter: 3, pages: '143–201', tags: ['yoga'], related: ['[[@goodall1998]]'] }); assert.deepEqual(more, { publisher: 'IFP' });
  assert.equal(top(fill(CHAPTER, DAY, { ...more, ...known(kind('chapter'), 'The Conquest', DAY, VASUDEVA), ...props })!), lines('---', 'title: The Conquest', 'author(s):', '  - "[[Somadeva Vasudeva]]"', 'year: 2004', 'source: "[[@vasudeva2004yoga]]"', 'type:', '  - "[[chapters]]"', 'book: The Yoga', 'chapter: 3', 'pages: "143–201"', 'publisher: IFP', 'rating:', 'tags:', '  - yoga', 'related:', '  - "[[@goodall1998]]"', `created: ${DAY}`, 'status: raw', 'aliases:', '---'));
  assert.deepEqual(chapterProps(null, {}), { props: {}, more: {} });
});
