// Export article, the pure part: a note as Pandoc is to read it, what is cited, what is missing, and the piece shown in the window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearest, prepare, problems, sample, words, type Around } from '../src/core/article.ts';
import { suggested } from '../src/core/cite.ts';
import { listed, matching, parentOf, titleOf } from '../src/core/csl.ts';

const NOTES: Record<string, string> = { '@noel2025common': 'noel2025common', '@mcnamara2022cognitive': 'mcnamara2022cognitive', '@eliade1936yoga': 'eliade1936yoga', 'noel2025common.pdf': 'noel2025common', '@odd key': 'odd key', 'Big book': 'big1999' };
const around: Around = { cite: (l) => NOTES[l.split('/').pop()!] ?? null, file: (l) => (/\.(?:png|webp)$/.test(l) ? `/v/${l}` : null) };
const body = (s: string): string => prepare(s, around).text.replace(/\n+#+ References\n\n::: \{#refs\}\n:::\n$/, '').trimEnd();
const is = (from: string, to: string): void => assert.equal(body(from), to);

test('your links to literature notes are citations, with the page from the end of the alias', () => {
  is('A [[@noel2025common]].', 'A [@noel2025common].');
  is('A [[@mcnamara2022cognitive|p15]].', 'A [@mcnamara2022cognitive, p. 15].');
  is('A [[@eliade1936yoga|Eliade, M. - Yoga, Immortality and Freedom, p47]].', 'A [@eliade1936yoga, p. 47].');
  is('A [[archive/literature/@noel2025common#Results|pp. 3-5]].', 'A [@noel2025common, pp. 3-5].');
  is('A [[@eliade1936yoga|p xlv]].', 'A [@eliade1936yoga, p. xlv].');
  is('A [[@eliade1936yoga|chapter 2]].', 'A [@eliade1936yoga, chap. 2].');
});
test('words of your own on such a link stay, and the author is not said twice', () => is('[[@noel2025common|Noel and colleagues]] found it.', 'Noel and colleagues [-@noel2025common] found it.'));
test('a literature note named by its title: the title stays, unless the alias is its key', () => {
  is('In [[Big book]] and [[Big book|p. 4]].', 'In Big book [-@big1999] and [@big1999, p. 4].'); is('In [[Big book|@big1999]].', 'In [@big1999].');
});
test('links side by side are one citation; with words between them they are not', () => {
  is('A [[@noel2025common]] [[@mcnamara2022cognitive|p15]], [[@eliade1936yoga]].', 'A [@noel2025common; @mcnamara2022cognitive, p. 15; @eliade1936yoga].');
  is('[[@noel2025common]] and [[@eliade1936yoga]]', '[@noel2025common] and [@eliade1936yoga]');
  is('[[@noel2025common]]\n\n[[@eliade1936yoga]]', '[@noel2025common]\n\n[@eliade1936yoga]');
});
test('what is written for Pandoc already stays as it is', () => is('A [see @noel2025common, p. 4; -@x]. @eliade1936yoga [p. 3] says.', 'A [see @noel2025common, p. 4; -@x]. @eliade1936yoga [p. 3] says.'));
test('a literature note that is not there keeps its key, so that it is seen to be missing', () => is('A [[@nobody2020x]].', 'A [@nobody2020x].'));
test('a key with signs Pandoc would stop at', () => is('A [[@odd key]].', 'A [@{odd key}].'));
test('the reader\'s own references to a page are citations; words on a link to a PDF stay words', () => {
  is('A [[noel2025common.pdf#page=1&selection=1,0,2,3|p 1519]].', 'A [@noel2025common, p. 1519].');
  is('A [[noel2025common.pdf#page=1|p 12–13]].', 'A [@noel2025common, pp. 12–13].');
  is('A [[noel2025common.pdf#page=1|↗]].', 'A [@noel2025common].');
  is('See [[noel2025common.pdf#page=1|the figure]] and [[other.pdf#page=2|p 3]].', 'See the figure and p 3.');
});
test('a highlight copied into the article is a quotation with its citation; tags and colour go', () => {
  is('> [!hl|idea] `p 1519` [[autism]] [[noel2025common.pdf#page=1&color=idea|↗]]\n> We attempt.\n>\n> And on.\n\nText.', '> We attempt.\n>\n> And on. [@noel2025common, p. 1519]\n\nText.');
  is('> [!hl|idea] `p 3` [[other.pdf#page=1|↗]]\n> Words.', '> Words.');
});
test('other callouts are quotations with their title in bold', () => {
  is('> [!note]- A *title*\n> Text.', '> **A *title***\n>\n> Text.');
  is('> [!note]\n> Text.', '> Text.');
  is('> > [!tip] In\n> > Text.', '> > **In**\n> >\n> > Text.');
});
test('other links are their words', () => is('[[Travellers in the Third Reich]], [[a/b|its alias]], [[x/y#Part]], [[#Here]].', 'Travellers in the Third Reich, its alias, y, Here.'));
test('pictures: where they lie, how wide, their caption; what cannot be shown is named', () => {
  is('![[a b.png]]', '![](</v/a b.png>)');
  is('![[a.webp|300]]', '![](</v/a.webp>){width=300px}');
  is('![[a.png|300x200]]', '![](</v/a.png>){width=300px height=200px}');
  is('![[a.png|A caption]]', '![A caption](</v/a.png>)');
  is('![Cap](sub/a%20b.png "t")', '![Cap](</v/sub/a b.png>)');
  is('![Cap](https://x.org/a.png)', '![Cap](https://x.org/a.png)');
  const a = prepare('A\n\n![[Some note]]\n\n![[board.canvas|x]]\n\n```mermaid\ngraph\n```\n', around);
  assert.deepEqual(a.left, ['Some note', 'board.canvas', 'a mermaid block']); assert.equal(a.text.trim(), 'A');
});
test('comments, highlights, block ids and lines of tags go', () => {
  is('A %%no%% ==b c== d. ^id-1\n\n%%\nlong\n\nmore\n%%\n\n#draft #a/b\n\nE #tag.', 'A  b c d.\n\nE #tag.');
});
test('nothing is changed in code, formulas and addresses', () => {
  for (const s of ['`[[@noel2025common]] ==a==`', '```julia\n@time f() == g() == h # %%\n[[a]]\n```', '$a == b == c$', '$$\nx_{[[1]]} == y == z\n$$', '[a](https://x.org/@me/==a==)', '> ```text\n> [[a]]\n> ```']) is(s, s);
  is('See https://x.org/@me/a_b.', 'See <https://x.org/@me/a_b>.');
  assert.deepEqual(prepare('```julia\n@time f()\n```\n\n`@x` a@b.org <me@b.org> https://x.org/@me', around).keys, []);
});
test('the properties go; a single heading 1 at the top is the title', () => {
  const a = prepare('---\ntitle: x\nauthor(s):\n  - "[[A]]"\n---\n\n# My article\n\nText.\n', around);
  assert.equal(a.title, 'My article'); assert.equal(a.text.trim(), 'Text.');
  const b = prepare('# One\n\nText.\n\n# Two\n', around); assert.equal(b.title, null); assert.match(b.text, /^# One/);
  assert.equal(prepare('Text.\n\n# One', around).title, null);
});
test('the list of references: under your heading, or at the end in the size of the others; none without citations', () => {
  assert.equal(prepare('## A\n\n[[@noel2025common]]', around).text, '## A\n\n[@noel2025common]\n\n## References\n\n::: {#refs}\n:::\n');
  assert.equal(prepare('[[@noel2025common]]\n\n## Bibliography\n\n## Notes\n\nx', around).text, '[@noel2025common]\n\n## Bibliography\n\n::: {#refs}\n:::\n\n## Notes\n\nx\n');
  assert.equal(prepare('[[@noel2025common]]', around).text, '[@noel2025common]\n\n# References\n\n::: {#refs}\n:::\n');
  assert.equal(prepare('No citation.', around).text, 'No citation.\n');
});
test('what is cited, once each, in the order of the text', () => assert.deepEqual(prepare('[[@mcnamara2022cognitive|p15]] @a-b.c. [-@noel2025common; see @{odd key}] [[@mcnamara2022cognitive]] \\@no', around).keys, ['mcnamara2022cognitive', 'a-b.c', 'noel2025common', 'odd key']));
test('Windows line ends', () => is('A %%x%%\r\n\r\n> [!note] T\r\n> b', 'A\n\n> **T**\n>\n> b'));

test('what is missing in a reference', () => {
  const refs = new Map<string, any>(Object.entries({
    ok: { title: 'T', author: [{ family: 'de Waal', given: 'F' }], issued: { 'date-parts': [[2016]] } }, edited: { title: 'E', editor: [{ family: 'A' }], issued: { 'date-parts': [[1]] } },
    kuhn: { title: 'The Structure', author: [{ family: 'Kuhn' }] }, bible: { title: 'Bible' }, noel: { title: 'A common', author: [{ family: 'Noel', given: 'J' }, { family: 'Cristina Savin' }, { literal: 'A group of us' }], issued: { 'date-parts': [[2025]] } },
  }));
  const p = problems(['ok', 'edited', 'gone', 'stub', 'kuhn', 'bible', 'noel'], refs, (k) => k === 'stub');
  assert.deepEqual(p.map((x) => x.shows), [true, true, true, true, false]); assert.deepEqual(p.map((x) => [x.key, x.title, x.why, x.find]), [
    ['gone', 'gone', 'It has no note.', true], ['stub', 'stub', 'Its note has no title.', true], ['kuhn', 'The Structure', 'It has no year.', false],
    ['bible', 'Bible', 'It has no author and no year.', false], ['noel', 'A common', '“Cristina Savin” is all family name.', false],
  ]);
});
test('what a citekey names comes first: author and year, then either, the rest as it was', () => {
  const w = (title: string, year: string, ...authors: string[]) => ({ title, year, authors }), all = [w('Papers', '2024', 'David Krakauer'), w('Reprint', '2021', 'Claude Shannon'), w('Other', '1948', 'N. Wiener'), w('Theory', '1948', 'C. E. Shannon')];
  assert.deepEqual(nearest('shannon1948mathematical', all).map((x) => x.title), ['Theory', 'Reprint', 'Other', 'Papers']);
  assert.deepEqual(nearest('fernandez-ruizFrequency2023', [w('A', '2020', 'X Y'), w('B', '2023', 'Antonio Fernández-Ruiz')]).map((x) => x.title), ['B', 'A']); assert.deepEqual(nearest('stub', all), all);
});
test('a citekey as words to search for', () => { assert.equal(words('fernandez-ruizFrequencyGammaOscillations2023'), 'fernandez-ruiz Frequency Gamma Oscillations 2023'); assert.equal(words('doctorBiologyBuddhismAI2022a'), 'doctor Biology Buddhism AI 2022'); assert.equal(words('noel2025common'), 'noel 2025 common'); });

test('the piece in the window: sentences with citations, short enough that references still show', () => {
  const s = (t: string): string => sample(prepare(t, around).text);
  assert.equal(s('# T\n\nIntro without. \n\nOne [[@noel2025common]]. Plain one. Two [[@mcnamara2022cognitive|p. 15]]. Three [[@eliade1936yoga]].\n\n# B'), 'One [@noel2025common]. Two [@mcnamara2022cognitive, p. 15].');
  assert.equal(s('First [[@noel2025common]].\n\n- a point\n\n> quoted [[@eliade1936yoga]]\n\nSecond @eliade1936yoga.'), 'First [@noel2025common]. Second @eliade1936yoga.');
  assert.equal(s(`${'long '.repeat(70)}[[@noel2025common]]. Two [[@eliade1936yoga]].`), `${'long '.repeat(70)}[@noel2025common].`);
  assert.equal(s('- only a list [[@noel2025common]]'), 'only a list [@noel2025common]');
  assert.equal(s('> [!note] T\n> > Deep [[@noel2025common]].\n> > - More'), '**T** Deep [@noel2025common].');
  assert.equal(s('# T\n\nNothing is cited. Here.'), 'Nothing is cited. Here.');
  assert.equal(s('# T'), '');
});

test('styles: title and parent from the file; the public list; a search by words, the best first', () => {
  const x = '<style><info><title>Brain &amp; Mind</title><link href="http://www.zotero.org/styles/american-medical-association" rel="independent-parent"/></info></style>';
  assert.equal(titleOf(x), 'Brain & Mind'); assert.equal(parentOf(x), 'american-medical-association'); assert.equal(parentOf('<style><link href="http://www.zotero.org/styles/nature" rel="self"/></style>'), null);
  assert.equal(parentOf('<link rel="independent-parent" href="http://www.zotero.org/styles/cell"/>'), 'cell'); assert.equal(titleOf('<html>'), null);
  const all = listed([{ name: 'nature-biotechnology', title: 'Nature Biotechnology' }, { name: 'nature', title: 'Nature' }, { name: '../x', title: 'Bad' }, { name: 'the-lancet', title: 'The Lancet' }, { name: 'frontiers-in-nature', title: 'Frontiers in Nature' }, { title: 'no name' }, null]);
  assert.deepEqual(all.map((s) => s.id), ['nature-biotechnology', 'nature', 'the-lancet', 'frontiers-in-nature']);
  assert.deepEqual(matching(all, 'nature').map((s) => s.id), ['nature', 'nature-biotechnology', 'frontiers-in-nature']); assert.deepEqual(matching(all, 'lancet').map((s) => s.id), ['the-lancet']);
  assert.deepEqual(matching(all, 'bio nat').map((s) => s.id), ['nature-biotechnology']); assert.deepEqual(matching(all, 'zzz'), []); assert.deepEqual(listed('no'), []);
  assert.deepEqual(matching([{ id: 'a', title: 'Études' }], 'etudes').length, 1);
});

test('suggestions while you write: every word begins a word of the author, the title, the year or the key', () => {
  const r = (id: string, title: string, family: string, y: number): any => ({ id, title, author: [{ family, given: 'X' }], issued: { 'date-parts': [[y]] } });
  const refs = [r('bryant2015yoga', 'The Yoga Sutras of Patañjali', 'Bryant', 2015), r('eliade1936yoga', 'Yoga: Immortality and Freedom', 'Eliade', 2009), r('noel2025common', 'A common anomaly', 'Noël', 2025), r('yogananda1946', 'Autobiography', 'Yogananda', 1946)];
  const q = (s: string): string[] => suggested(refs, s).map((x) => x.key);
  assert.deepEqual(q('yoga'), ['yogananda1946', 'eliade1936yoga', 'bryant2015yoga']); assert.deepEqual(q('noel 25'), []); assert.deepEqual(q('noel 2025'), ['noel2025common']); assert.deepEqual(q('patanj'), ['bryant2015yoga']); assert.deepEqual(q('noel2025c'), ['noel2025common']); assert.deepEqual(q('zz'), []);
  assert.deepEqual(suggested(refs, 'eliade')[0], { key: 'eliade1936yoga', title: 'Yoga: Immortality and Freedom', small: 'Eliade, 2009' });
  assert.equal(suggested([{ id: 'x', type: 'book', title: 'T', author: [{ family: 'A' }, { family: 'B' }] }] as any, 't')[0].small, 'A and B'); assert.equal(suggested([{ id: 'x', type: 'book', title: 'T', author: [{ family: 'A' }, { family: 'B' }, { family: 'C' }], issued: { 'date-parts': [[1]] } }] as any, 't')[0].small, 'A and others, 1');
  assert.equal(suggested(Array.from({ length: 20 }, (_, i) => r(`k${i}`, 'Same', 'A', 1)), 'same').length, 8);
});

test('in a table the bar of a link has a backslash before it', () => {
  is('| a | b |\n| --- | --- |\n| [[@noel2025common\\|p 3]] | ![[x.png\\|200]] |\n| [[a/b\\|its alias]] | [[@odd key\\|p 4]] |', '| a | b |\n| --- | --- |\n| [@noel2025common, p. 3] | ![](</v/x.png>){width=200px} |\n| its alias | [@{odd key}, p. 4] |');
});
test('an address inside an HTML tag stays in it', () => {
  for (const s of ['See <a href="https://x.org/a_b">this</a> and on.', '<img src=\'http://x.org/a.png\' width="20">', '<a class="b"\nhref="https://x.org">x</a>']) is(s, s);
  is('5 < 6, see https://x.org/a', '5 < 6, see <https://x.org/a>');
  is('a <b, see https://x.org/a [[@noel2025common]]\n\n> c', 'a <b, see <https://x.org/a> [@noel2025common]\n\n> c');
  is('a <b see https://x.org/a [[@noel2025common]]\n\n> c', 'a <b see <https://x.org/a> [@noel2025common]\n\n> c');
});

test('a percent sign doubled and escaped is no comment', () => {
  is('> A \\%% sign.\n\nHis words.\n\n> B \\%% sign.', '> A \\%% sign.\n\nHis words.\n\n> B \\%% sign.');
  is('A \\%% b %%no \\%% more%% c \\%% d.', 'A \\%% b  c \\%% d.'); is('A \\\\%%no%% b.', 'A \\\\ b.'); is('50\\% A %%no%%\nb', '50\\% A\nb');
});
