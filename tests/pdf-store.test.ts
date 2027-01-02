// The store: highlights collect under # Highlights, in the order of the book.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCallouts, removeCallout, writeCallout, type Change } from '../src/core/pdf-callout.ts';
import type { PdfLink } from '../src/core/pdf-link.ts';
import { insertAt } from '../src/core/pdf-place.ts';
import { addComment, emptyChapter, laterThan, addToIndex, chapterAt, chapterFor, chapterHead, chapterLinked, chapters, linkChapter, numberedAs, foldsAfter, storeAt } from '../src/core/pdf-store.ts';

const isPdf = (p: string): boolean => p === 'book.pdf';
const at = (page: number, item = 0): PdfLink => ({ path: 'book.pdf', page, range: { from: { item, offset: 0 }, to: { item, offset: 9 } }, color: 'idea' });
const box = (page: number, top: number): PdfLink => ({ path: 'book.pdf', page, rect: [10, top - 50, 90, top], color: 'idea' });
const call = (l: PdfLink, quote = `quote ${l.page}.${l.range?.from.item ?? 'box'}`): string => writeCallout({ color: 'idea', label: `p ${l.page}`, concepts: [], links: [l], quote });
const apply = (t: string, c: Change): string => t.slice(0, c.from) + c.insert + t.slice(c.to);
const store = (t: string, l: PdfLink, quote?: string): string => apply(t, storeAt(t, isPdf, call(l, quote), l).change);
const order = (t: string): string[] => findCallouts(t, isPdf).map((f) => f.quote);

/** The shape of your note: four highlights stand among your own headings. */
const NOTE = `---\ntype: book\npdf: "[[book.pdf]]"\n---\n\n# [[book.pdf|PDF]]\n\n## Chapter One\n\n### Analysis of the Title\n\n${[45, 46, 47, 60].map((n) => call(at(n), `old ${n}`)).join('\n\n')}\n\nHis words.\n`;

test('the first highlight makes the section; everything above is byte for byte the same', () => {
  const r = storeAt(NOTE, isPdf, call(at(50)), at(50)), out = apply(NOTE, r.change);
  assert.ok(out.startsWith(NOTE.trimEnd())); assert.equal(r.made, true);
  assert.equal(out, `${NOTE}\n---\n\n# Highlights\n\n${call(at(50))}\n`);
  assert.equal(storeAt(out, isPdf, call(at(51)), at(51)).made, false);
});
test('a note that is empty, has only properties, has no line end, or ends in a rule', () => {
  assert.equal(store('', at(1)), `# Highlights\n\n${call(at(1))}\n`); // a rule at the very top would open the properties
  assert.equal(store('---\na: b\n---', at(1)), `---\na: b\n---\n\n# Highlights\n\n${call(at(1))}\n`);
  assert.equal(store('Text', at(1)), `Text\n\n---\n\n# Highlights\n\n${call(at(1))}\n`); // directly below a line, --- would make it a heading
  assert.equal(store('Text\n\n---\n', at(1)), `Text\n\n---\n\n# Highlights\n\n${call(at(1))}\n`);
});
test('book order: 49, 47, 48 arrive and stand as 47, 48, 49', () => {
  let t = NOTE; for (const n of [49, 47, 48]) t = store(t, at(n));
  assert.ok(t.endsWith(`# Highlights\n\n${[47, 48, 49].map((n) => call(at(n))).join('\n\n')}\n`));
});
test('on one page: by place in the text, boxes from the top down, and a mix as it came', () => {
  let t = ''; for (const l of [at(3, 9), at(3, 2), at(3, 5)]) t = store(t, l); assert.deepEqual(order(t), ['quote 3.2', 'quote 3.5', 'quote 3.9']);
  t = ''; for (const [y, q] of [[300, 'low'], [700, 'high'], [500, 'middle']] as [number, string][]) t = store(t, box(3, y), q); assert.deepEqual(order(t), ['high', 'middle', 'low']);
  t = ''; for (const l of [at(3, 9), box(3, 700), at(4, 1)]) t = store(t, l); assert.deepEqual(order(t), ['quote 3.9', 'quote 3.box', 'quote 4.1']);
});
test('what you wrote below a highlight stays with it when an earlier one arrives', () => {
  let t = store('', at(5)); t = `${t}\nAbout five.\n`; t = store(t, at(9)); t = store(t, at(7)); t = store(t, at(2));
  assert.equal(t, `# Highlights\n\n${call(at(2))}\n\n${call(at(5))}\n\nAbout five.\n\n${call(at(7))}\n\n${call(at(9))}\n`);
});
test('highlights above the section are neither moved nor counted for the order', () => {
  const out = store(store(NOTE, at(50)), at(10)); assert.deepEqual(order(out), ['old 45', 'old 46', 'old 47', 'old 60', 'quote 10.0', 'quote 50.0']);
});
test('a heading after the section, and its rule, stay last', () => {
  const tail = '\n---\n\n# References\n\nOne.\n', t = `Text.\n\n# Highlights\n\n${call(at(5))}\n${tail}`;
  assert.equal(store(t, at(9)), `Text.\n\n# Highlights\n\n${call(at(5))}\n\n${call(at(9))}\n${tail}`);
  assert.equal(store('# Highlights\n# Next\n', at(1)), `# Highlights\n\n${call(at(1))}\n\n# Next\n`);
});
test('the section is found by its name, where you have put it; not in code, and a chapter of that name is yours', () => {
  const t = `# highlights ##\n\n## Part 1\n\n${call(at(5))}\n\n# Mine\n`; assert.equal(store(t, at(9)), `# highlights ##\n\n## Part 1\n\n${call(at(5))}\n\n${call(at(9))}\n\n# Mine\n`);
  assert.equal(storeAt('```text\n# Highlights\n```\n', isPdf, call(at(1)), at(1)).made, true); assert.equal(storeAt('## Highlights\n', isPdf, call(at(1)), at(1)).made, true);
  const code = '# Highlights\n\n```r\n# a comment\n```\n'; assert.equal(store(code, at(1)), `${code}\n${call(at(1))}\n`);
});
test('highlights of another PDF in the section do not matter for the order', () => {
  const other = '> [!hl|idea] `p 90` [[other.pdf#page=90&color=idea|↗]]\n> other', t = `# Highlights\n\n${other}\n\n${call(at(5))}\n`;
  assert.equal(store(t, at(3)), `# Highlights\n\n${other}\n\n${call(at(3))}\n\n${call(at(5))}\n`);
});
test('Windows line ends stay', () => {
  const t = 'Text.\r\n', out = store(store(t, at(5)), at(3)); assert.equal(out.replace(/\r\n/g, ''), out.replace(/[\r\n]/g, ''));
  assert.equal(out.replace(/\r\n/g, '\n'), `Text.\n\n---\n\n# Highlights\n\n${call(at(3))}\n\n${call(at(5))}\n`);
});
test('taking one out of the section again leaves the others and your words as they were', () => {
  const tail = '\n---\n\n# References\n', t = `# Highlights\n\n${call(at(5))}\n\nHis.\n\n${call(at(8))}\n${tail}`;
  for (const n of [2, 6, 9]) { const out = store(t, at(n)), f = findCallouts(out, isPdf).find((x) => x.links[0].page === n)!; assert.equal(apply(out, removeCallout(out, f)), t, String(n)); }
});
test('the end of your text is above --- and # Flashcards', () => {
  const end = (t: string, text = 'B.'): string => apply(t, insertAt(t, null, text).change);
  assert.equal(end('A.\n\n---\n\n# Flashcards\n'), 'A.\n\nB.\n\n---\n\n# Flashcards\n');
  assert.equal(end('A.\n\n---\n\n# Flashcards\n\nx\n\n---\n\n# Highlights\n'), 'A.\n\nB.\n\n---\n\n# Flashcards\n\nx\n\n---\n\n# Highlights\n');
  assert.equal(end('A.\n\n---\n\n## Not a closing part\n\nC.\n'), 'A.\n\n---\n\n## Not a closing part\n\nC.\n\nB.\n\n\n'); // here with a line to write on
  assert.equal(end('A.\n\n# Highlights\n\nx\n'), 'A.\n\nB.\n\n# Highlights\n\nx\n'); // the store without a rule before it is not your text either
  assert.equal(end('---\na: b\n---\n\n---\n\n# Flashcards\n'), '---\na: b\n---\n\nB.\n\n---\n\n# Flashcards\n');
});

// ---- the fold of the section

const lineOf = (t: string, s: string): number => t.split('\n').findIndex((l) => l === s);
test('a new section is folded, and the folds you have stay', () => {
  const r = storeAt(NOTE, isPdf, call(at(50)), at(50)), out = apply(NOTE, r.change), lines = NOTE.split('\n').length;
  assert.deepEqual(foldsAfter({ folds: [{ from: 0, to: 0 }], lines }, NOTE, out, r), { folds: [{ from: 0, to: 0 }, { from: lineOf(out, '# Highlights'), to: out.split('\n').length - 1 }], lines: out.split('\n').length });
  assert.equal(foldsAfter(null, NOTE, out, r)!.folds.length, 1);
});
test('a folded section stays folded over what is added; an open one stays open; folds below move along', () => {
  const t = `${store(NOTE, at(50))}\n---\n\n# References\n\nOne.\n`, r = storeAt(t, isPdf, call(at(60)), at(60)), out = apply(t, r.change), lines = t.split('\n').length, h = lineOf(t, '# Highlights');
  const refs = (x: string) => ({ from: lineOf(x, '# References'), to: x.split('\n').length - 1 });
  const got = foldsAfter({ folds: [{ from: h, to: refs(t).from - 2 }, refs(t)], lines }, t, out, r)!;
  assert.deepEqual(got.folds, [{ from: h, to: refs(out).from - 1 }, refs(out)]); assert.equal(got.lines, out.split('\n').length);
  assert.equal(foldsAfter({ folds: [refs(t)], lines }, t, out, r)!.folds.length, 1);
  assert.equal(foldsAfter(null, t, out, r), null); assert.equal(foldsAfter({ folds: [refs(t)], lines: 3 }, t, out, r), null); // what is remembered is of another state of the note
});

// ---- the index above it

const HEAD = '---\ntype: book\n---\n\n# [[book.pdf|PDF]]\n', END = `\n---\n\n# Highlights\n\n${call(at(47))}\n`;
const index = (t: string, chapter: string, file = 'title-analysis', title = 'Title Analysis'): string => { const c = addToIndex(t, chapter, file, title); return c ? apply(t, c) : 'the same'; };
const LINE = '### [[title-analysis|Title Analysis]]';
test('### goes last under its chapter, above the next', () => {
  const t = `${HEAD}\n## Introduction\n\n### [[one|One]]\n\nHis words on it.\n\n## Yoga\n\n### [[two]]\n${END}`;
  assert.equal(index(t, 'introduction '), t.replace('His words on it.\n', `His words on it.\n\n${LINE}\n`)); assert.equal(index(t, 'Yoga'), t.replace('### [[two]]\n', `### [[two]]\n\n${LINE}\n`));
  const close = `${HEAD}## Introduction\n## Yoga\n`; assert.equal(index(close, 'Introduction'), `${HEAD}## Introduction\n\n${LINE}\n\n## Yoga\n`); assert.equal(index(close.trimEnd(), 'Yoga'), `${HEAD}## Introduction\n## Yoga\n\n${LINE}\n`);
  assert.equal(index(`${HEAD}\n## A\n\ntext\n\n---\n\n## B\n`, 'A'), `${HEAD}\n## A\n\ntext\n\n${LINE}\n\n---\n\n## B\n`);
});
test('a new chapter goes after the last one and above # Highlights', () => {
  assert.equal(index(`${HEAD}\n## Introduction\n${END}`, ' Yoga '), `${HEAD}\n## Introduction\n\n## Yoga\n\n${LINE}\n${END}`); assert.equal(index(HEAD + END, 'Yoga'), `${HEAD}\n## Yoga\n\n${LINE}\n${END}`);
  assert.equal(index('', 'Yoga'), `## Yoga\n\n${LINE}\n`); assert.equal(index('---\na: b\n---', 'Yoga'), `---\na: b\n---\n\n## Yoga\n\n${LINE}\n`);
  const cards = `${HEAD}\n## One\n\n---\n\n# Flashcards\n\n## Not a chapter\n`; assert.equal(index(cards, 'Yoga'), cards.replace('## One\n', `## One\n\n## Yoga\n\n${LINE}\n`));
  assert.equal(index(`${HEAD}\r\n## One\r\n`.replace(/\r?\n/g, '\r\n'), 'One'), `${HEAD}\n## One\n\n${LINE}\n`.replace(/\n/g, '\r\n'));
});
test('without a chapter it stands above the first one', () => {
  assert.equal(index(`${HEAD}\n## Introduction\n${END}`, ''), `${HEAD}\n${LINE}\n\n## Introduction\n${END}`); assert.equal(index(HEAD + END, ''), `${HEAD}\n${LINE}\n${END}`);
});
test('it is in the index already: nothing changes', () => {
  for (const l of [LINE, '### [[title-analysis]]', '#### [[archive/Title-Analysis#part|x]]', '## [[title-analysis]]']) assert.equal(index(`${HEAD}\n## Introduction\n\n${l}\n${END}`, 'Yoga'), 'the same', l);
  assert.notEqual(index(`${HEAD}\nSee [[title-analysis]].\n${END}`, 'Yoga'), 'the same'); assert.notEqual(index(`${HEAD}${END}\n## [[title-analysis]]\n`, 'Yoga'), 'the same');
});
test('a chapter that is a link is offered by its words and found again', () => {
  const t = `${HEAD}\n## [[intro-note|Introduction]]\n\n## [[a/Yoga]] and breath ##\n\n\`\`\`text\n## code\n\`\`\`\n${END}\n## below\n`; assert.deepEqual(chapters(t), ['Introduction', 'Yoga and breath']);
  assert.equal(index(t, 'Introduction'), t.replace('|Introduction]]\n', `|Introduction]]\n\n${LINE}\n`));
});
test('signs that would break the link are left out of its words; a title that is the file name stands once', () => {
  assert.match(index(HEAD, 'A', 'x', 'On [the] | title\nof it'), /### \[\[x\|On the title of it\]\]\n$/); assert.match(index(HEAD, 'A', 'x', 'x'), /### \[\[x\]\]\n$/);
});
test('the chapter a page is in: the last that begins before it; a list with the whole book at its top counts from the next step', () => {
  const o = (title: string, depth: number, page: number) => ({ title, depth, page }), list = [o('Preface', 0, 5), o('Introduction', 0, 9), o('Its name', 1, 47), o('Yoga', 0, 80)];
  assert.equal(chapterAt(list, 50), 'Introduction'); assert.equal(chapterAt(list, 80), 'Yoga'); assert.equal(chapterAt(list, 2), null); assert.equal(chapterAt([], 2), null);
  assert.equal(chapterAt([o('The Book', 0, 1), o('One', 1, 3), o('Two', 1, 20)], 21), 'Two'); assert.equal(chapterAt([o('One', 0, 1), o('Figure 1', 0, 2)], 3), 'One');
});

test('folds after something was taken out: those above stay, those below move up, one that stood in it is gone', () => {
  const t = '# A\na\n# B\n- b\n  - c\n# C\nc\n', out = '# A\na\n# C\nc\n', at = t.indexOf('# B'), change = { from: at, to: t.indexOf('# C'), insert: '' };
  assert.deepEqual(foldsAfter({ folds: [{ from: 0, to: 1 }, { from: 2, to: 4 }, { from: 5, to: 6 }], lines: 8 }, t, out, { change, made: false }), { folds: [{ from: 0, to: 1 }, { from: 2, to: 3 }], lines: 5 });
});

// ---- your comments in the index, and the order of its chapters

const SAID = 'My thought. [[book.pdf#page=47|p 47]]', comment = (t: string, chapter: string | null, later: string[] = []): string => apply(t, addComment(t, chapter, later, SAID));
test('a comment stands below the heading of its chapter, after what is there and before the first concept note', () => {
  const t = `${HEAD}\n## Introduction\n\nA first one.\n\n### [[one|One]]\n\nHis words on it.\n\n## Yoga\n${END}`;
  const once = comment(t, 'introduction'); assert.equal(once, t.replace('A first one.\n', `A first one.\n\n${SAID}\n`)); assert.equal(comment(once, 'Introduction').split(SAID).length, 3); assert.ok(comment(once, 'Introduction').includes(`${SAID}\n\n${SAID}\n\n### [[one`));
  assert.equal(comment(t, 'Yoga'), t.replace('## Yoga\n', `## Yoga\n\n${SAID}\n`)); const close = `${HEAD}## A\n### [[one]]\n`; assert.equal(comment(close, 'A'), `${HEAD}## A\n\n${SAID}\n\n### [[one]]\n`);
});
test('a chapter that is not there yet is made with the comment, in the order of the book', () => {
  const t = `${HEAD}\n## One\n\ntext\n\n## Three\n${END}`; assert.equal(comment(t, 'Two', ['Three', 'Four']), t.replace('## Three', `## Two\n\n${SAID}\n\n## Three`)); assert.equal(comment(t, 'Four', ['Five']), t.replace('## Three\n', `## Three\n\n## Four\n\n${SAID}\n`));
  const c = addToIndex(t, 'Two', 'title-analysis', 'Title Analysis', ['Three'])!; assert.equal(apply(t, c), t.replace('## Three', `## Two\n\n${LINE}\n\n## Three`));
});
test('no chapter known: under the last one there is; in a note without chapters at the end of your text; never among the highlights', () => {
  const t = `${HEAD}\n## Notes\n\n### Method\n${END}`; assert.equal(comment(t, null), t.replace('## Notes\n', `## Notes\n\n${SAID}\n`)); assert.equal(comment(t, ''), t.replace('## Notes', `${SAID}\n\n## Notes`));
  for (const x of [`${HEAD}\ntext\n${END}`, HEAD + END, `---\na: b\n---\n`, '']) { const got = comment(x, null); assert.equal(comment(x, ''), got); assert.ok(got.includes(SAID)); if (x.includes('# Highlights')) assert.ok(got.indexOf(SAID) < got.indexOf('# Highlights')); if (x.startsWith('---')) assert.ok(got.startsWith(x.slice(0, x.indexOf('---', 3) + 4))); }
});
test('the chapters that come after one in the book', () => {
  const o = ['Preface', 'One', 'Two'].map((title, i) => ({ title, depth: 0, page: i * 10 + 1 })); assert.deepEqual(laterThan(o, 'one '), ['Two']); assert.deepEqual(laterThan(o, 'Two'), []); assert.deepEqual(laterThan(o, 'His own'), []); assert.deepEqual(laterThan([], 'One'), []);
});
test('a chapter you have named without its number is the same chapter; two that differ in their number only are not', () => {
  const t = `${HEAD}\n## The Systematisation of Yoga\n\n## Notes\n${END}`; for (const c of ['2 The systematisation of yoga', 'Chapter Two: The Systematisation of Yoga', 'II. The systematisation of yoga.']) assert.equal(comment(t, c), t.replace('of Yoga\n', `of Yoga\n\n${SAID}\n`), c);
  const u = `${HEAD}\n## 1 Summary\n\n## 2 Summary\n${END}`; assert.equal(comment(u, '2 Summary'), u.replace('## 2 Summary\n', `## 2 Summary\n\n${SAID}\n`)); assert.match(comment(u, '3 Summary'), /## 2 Summary\n\n## 3 Summary/); assert.match(comment(`${HEAD}\n## Part 1\n${END}`, 'Part 2'), /## Part 2/);
});
test('a chapter that has nothing in it goes again; one with a word of yours stays', () => {
  const t = `${HEAD}\n## One\n\ntext\n\n## Two\n\n## Three\n${END}`; assert.equal(apply(t, emptyChapter(t, 'Two')!), t.replace('## Two\n\n', '')); assert.equal(emptyChapter(t, 'One'), null); assert.equal(emptyChapter(t, 'Four'), null);
  const u = `${HEAD}\n## One\n### [[a]]\n`; assert.equal(emptyChapter(u, 'One'), null);
});
test('a PDF without a list of chapters: the index says which pages a chapter covers', () => {
  const p = (n: number): string => `A thought. [[book.pdf#page=${n}|p ${n}]]`, t = `${HEAD}\n## One\n\n${p(12)}\n\n${p(30)}\n\n## Two\n\n### [[one]]\n\n${p(50)}\n\n## Three\n\n## Four\n${END}`;
  const at = (page: number, note = t, used?: string): string | null => chapterFor(note, isPdf, { chapter: null, later: [], page, used });
  assert.deepEqual([5, 12, 20, 40, 50].map((n) => at(n)), ['One', 'One', 'One', 'One', 'Two']); assert.equal(at(90), 'Three'); // after all that is known: the heading you have just written
  assert.equal(at(90, t.replace('## Three\n\n## Four\n', '')), 'Two'); assert.equal(at(47, `${HEAD}\n## One\n\n## Two\n${END}`), 'Two'); assert.equal(at(47, `${HEAD}\n## One\n\n## Two\n${END}`, 'one'), 'One'); assert.equal(at(47, `${HEAD}\n## One\n${END}`, 'Gone'), 'One'); assert.equal(at(47, HEAD + END), null);
  assert.equal(at(47, t.replaceAll('book.pdf#', 'another.pdf#'), 'Two'), 'Two'); assert.equal(chapterFor(t, isPdf, { chapter: 'From the list', later: [], page: 12 }), 'From the list'); assert.equal(chapterFor(t, isPdf, { chapter: '', later: [], page: 1 }), '');
});

test('the number of a chapter, however it is written', () => {
  const n = (h: string): unknown => { const r = numberedAs(h); return [r.number, r.title]; };
  assert.deepEqual(['III • The Conquest', '3. The Conquest', 'Chapter Three: The Conquest', 'IX The Yoga', '4 – Four', 'xiv. Late'].map(n), [[3, 'The Conquest'], [3, 'The Conquest'], [3, 'The Conquest'], [9, 'The Yoga'], [4, 'Four'], [14, 'Late']]);
  assert.deepEqual(['Introduction', 'Civil War', 'The 3 Bodies', 'III'].map(n), [[null, 'Introduction'], [null, 'Civil War'], [null, 'The 3 Bodies'], [null, 'III']]);
});
test('your heading III • The Conquest is the chapter the PDF calls 3. The Conquest; another number is another chapter', () => {
  const t = '# PDF\n\n## III • [[conquest|The Conquest]]\n\n## IV • The Yoga\n\n---\n\n# Highlights\n';
  assert.deepEqual(chapterHead(t, '3. The Conquest'), { text: 'III • The Conquest', link: 'conquest' }); assert.equal(chapterHead(t, '5. The Yoga'), null); assert.equal(chapterHead(t, 'The Yoga')?.link, null);
  assert.equal(apply(t, addComment(t, '3. The Conquest', [], 'Mine.')).match(/^## /gm)?.length, 2);
});
test('the heading of a chapter becomes the link to its note, and keeps its number; one that leads somewhere stays', () => {
  const t = '# PDF\n\n## III • The Conquest\n\nMine.\n\n---\n\n# Highlights\n';
  const u = apply(t, linkChapter(t, '3. The Conquest', 'the-conquest')!); assert.equal(u, t.replace('The Conquest', '[[the-conquest|The Conquest]]')); assert.equal(linkChapter(u, 'The Conquest', 'the-conquest'), null);
  const v = apply(t, linkChapter(t, '4. The Yoga', 'the-yoga')!); assert.match(v, /Mine\.\n\n## 4\. \[\[the-yoga\|The Yoga\]\]\n\n---\n\n# Highlights\n$/);
  assert.match(apply(t, linkChapter(t, 'Body', 'Body')!), /\n## \[\[Body\]\]\n/);
});
test('the chapter a link in a heading stands for', () => {
  const h = ['Introduction', 'III • [[conquest|The Conquest]]', '[[archive/yoga]]']; assert.deepEqual(chapterLinked(h, 'conquest'), { number: 3, title: 'The Conquest' }); assert.deepEqual(chapterLinked(h, 'yoga'), { number: null, title: 'yoga' }); assert.equal(chapterLinked(h, 'other'), null);
});

test('a number word or a single letter that begins a title is no number', () => {
  const n = (h: string): unknown => { const r = numberedAs(h); return [r.number, r.title]; };
  for (const t of ['Two Cultures', 'I Am a Strange Loop', 'C Programming', 'One Hundred Years', 'V for Vendetta', 'One-Dimensional Man', 'C-Reactive Protein', '3-D Printing', '18-Century Art', '2.1-Ångström Maps']) assert.deepEqual(n(t), [null, t], t);
  assert.deepEqual(['Two: Cultures', 'I. Am', 'Two – Cultures', 'V - The Yoga', 'Chapter Two Cultures', 'Part I The Yoga', '2 Cultures', 'II Cultures', '2.1 Cultures', 'X • The End', '3 - D Printing', 'Chapter 3-Dreams', '3-4 Weeks', 'CV Basics'].map(n),
    [[2, 'Cultures'], [1, 'Am'], [2, 'Cultures'], [5, 'The Yoga'], [2, 'Cultures'], [1, 'The Yoga'], [2, 'Cultures'], [2, 'Cultures'], ['2.1', 'Cultures'], [10, 'The End'], [3, 'D Printing'], [3, 'Dreams'], [3, '4 Weeks'], [105, 'Basics']]);
});
test('headings and notes of chapters from before are still those of the same chapter', () => {
  const t = `${HEAD}\n## Two [[cultures|Cultures]]\n\nMine.\n\n## I [[am-a-strange-loop|Am a Strange Loop]]\n\n## 5. The Yoga\n\n## The Conquest\n\n## 3-[[d-printing|D Printing]]\n${END}`;
  for (const [name, text, link] of [['Two Cultures', 'Two Cultures', 'cultures'], ['3-D Printing', '3-D Printing', 'd-printing'], ['I Am a Strange Loop', 'I Am a Strange Loop', 'am-a-strange-loop'], ['V The Yoga', '5. The Yoga', null], ['Three The Conquest', 'The Conquest', null]] as const) {
    assert.deepEqual(chapterHead(t, name), { text, link }, name); assert.equal(comment(t, name).match(/^## /gm)?.length, 5, name);
    if (link) assert.equal(linkChapter(t, name, link), null);
  }
  assert.equal(comment(t, 'Two Cultures'), t.replace('Mine.\n', `Mine.\n\n${SAID}\n`)); assert.deepEqual(chapterLinked(['Two [[cultures|Cultures]]'], 'cultures'), { number: null, title: 'Two Cultures' });
  const u = `${HEAD}\n## Two Cultures\n${END}`, v = apply(u, linkChapter(u, 'Two Cultures', 'two-cultures')!); assert.equal(v, u.replace('Two Cultures', '[[two-cultures|Two Cultures]]')); assert.equal(chapterHead(v, 'Two Cultures')?.link, 'two-cultures');
});
