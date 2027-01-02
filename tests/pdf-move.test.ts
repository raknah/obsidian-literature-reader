// Literature Reader: your comments into another note, the quotation above a comment, and the look of the end of a note.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { above, chapterOver, plainEnd, refAt, relink, take } from '../src/core/pdf-move.ts';
import { colourOf, keptCss, ruleOf } from '../src/core/pdf-colors.ts';
import type { Change } from '../src/core/pdf-callout.ts';

const A = '[[y.pdf#page=3&selection=1,0,1,9|p 3]]', B = '[[y.pdf#page=4&selection=2,0,2,9|p 4]]', AT = { path: 'y.pdf', page: 3, range: { from: { item: 1, offset: 0 }, to: { item: 1, offset: 9 } } };
const HL = '> [!hl|idea] `p 3` [[y.pdf#page=3&selection=1,0,1,9&color=idea|↗]]\n> The verse.';
const NOTE = `---\ntitle: Y\n---\n\n## One\n\nFirst thought. ${A}\n\nSecond thought, long. ${B}\n\n### [[c|C]]\n\n---\n\n# Highlights\n\n${HL}\n`;
const put = (t: string, c: Change | null): string => (c ? t.slice(0, c.from) + c.insert + t.slice(c.to) : t);
const pick = (t: string, a: string, b = a) => take(t, t.indexOf(a), t.indexOf(b) + b.length);

test('what goes along: the marked comments, with their page numbers whole', () => {
  assert.equal(pick(NOTE, 'First', B)!.text, `First thought. ${A}\n\nSecond thought, long. ${B}`);
  assert.equal(pick(NOTE, 'First thought. ')!.text, `First thought. ${A}`, 'the number at the end of a comment belongs to it');
  assert.equal(pick(NOTE, 'First', '[[y.pdf#page=3')!.text, `First thought. ${A}`, 'a link is never cut');
  const at = NOTE.indexOf('thought, long'), one = take(NOTE, at, at)!;
  assert.equal(one.text, `Second thought, long. ${B}`, 'nothing marked: the paragraph at the cursor'); assert.equal(NOTE.slice(one.from, one.to), one.text);
});
test('a part of a comment takes the page number with it, and it stays where it was too', () => {
  const p = pick(NOTE, 'Second thought')!; assert.equal(p.text, `Second thought ${B}`); assert.equal(NOTE.slice(p.from, p.to), 'Second thought');
});
test('nothing to take: an empty line, a heading at the cursor, the properties', () => {
  for (const s of ['title: Y', '## One']) { const at = NOTE.indexOf(s) + 2; assert.equal(take(NOTE, at, at), null, s); }
  const gap = NOTE.indexOf('\n\n## One') + 1; assert.equal(take(NOTE, gap, gap), null); assert.equal(pick(NOTE, 'title: Y'), null);
});
test('one item of a list is one comment', () => {
  const t = `- One. ${A}\n- Two. ${B}\n`, at = t.indexOf('Two'); assert.equal(take(t, at, at)!.text, `- Two. ${B}`);
});

test('the quotation goes above its comment, with one empty line on each side', () => {
  const at = NOTE.indexOf(B); assert.match(put(NOTE, above(NOTE, at, 'Q', AT)), /p 3\]\]\n\nQ\n\nSecond thought/);
  assert.match(put('## One\nWords. x', above('## One\nWords. x', 10, 'Q', AT)), /^## One\n\nQ\n\nWords\. x$/, 'a heading directly above stays above');
  assert.equal(put('a\r\n\r\nb x', above('a\r\n\r\nb x', 6, 'Q\nR', AT)), 'a\r\n\r\nQ\r\nR\r\n\r\nb x');
  assert.equal(put('Words.', above('Words.', 2, 'Q', AT)), 'Q\n\nWords.');
  assert.equal(put('---\na: b\n---\nWords.', above('---\na: b\n---\nWords.', 16, 'Q', AT)), '---\na: b\n---\n\nQ\n\nWords.');
});
test('in a list it goes above the item, never into one', () => {
  const t = `- One.\n- Two.\n  - Deep. ${A}`; assert.equal(put(t, above(t, t.indexOf(A), 'Q', AT)), `- One.\n\nQ\n\n- Two.\n  - Deep. ${A}`);
});
test('it is there already: directly above, or above more comments on the same passage', () => {
  for (const mid of ['', `Another. ${A}\n\n`]) { const t = `${HL}\n\n${mid}Mine. ${A}`; assert.equal(above(t, t.lastIndexOf(A), 'Q', AT), null); }
  const other = `${HL}\n\nNot about it.\n\nMine. ${A}`; assert.ok(above(other, other.lastIndexOf(A), 'Q', AT));
});
test('which number is meant: the one at the cursor, else the last of the paragraph', () => {
  const t = `One ${A} and two ${B} end.\n\nNo number.`; assert.equal(refAt(t, t.indexOf(A) + 5)!.label, 'p 3'); assert.equal(refAt(t, 1)!.label, 'p 4'); assert.equal(refAt(t, t.length), null);
  assert.deepEqual(refAt(t, t.indexOf(A))!.link, AT); assert.equal(refAt('see [[y.pdf#page=3|p 3]]', 6), null, 'a page alone has no words to quote');
});

test('links lead to the same notes from the other note', () => {
  assert.equal(relink(`[[a|x]] ![[b]] ${A} \`[[a]]\` [[c#h]]`, (p) => ({ a: '../a', 'y.pdf': 'f/y.pdf', c: 'z/c' } as Record<string, string>)[p] ?? p), `[[../a|x]] ![[b]] ${A.replace('y.pdf', 'f/y.pdf')} \`[[a]]\` [[z/c#h]]`);
});
test('the chapter a comment stands under', () => { assert.equal(chapterOver(NOTE, NOTE.indexOf('Second')), 'One'); assert.equal(chapterOver('Words\n\n## Later', 1), null); });

test('tags at the end of a quotation are not shown; its words are', () => {
  for (const [s, is] of [['A line. #spaced', 'A line.'], ['A line. #spaced #a/b.', 'A line.'], ['A line.\n\n#spaced', 'A line.'], ['A line.\nRelated: [[x]], [[y|z]]', 'A line.'], ['A line. ^a1b2c3', 'A line.'], ['A line. #x\n\nrelated: [[y]] #z', 'A line.'], ['He is #1', 'He is #1'], ['A #tag inside.', 'A #tag inside.'], ['[[x]] alone', '[[x]] alone'], ['#spaced', '']]) assert.equal(plainEnd(s), is, s);
});
test('the line beside a passage has the colour the highlight has in its note', () => {
  const C = [{ id: 'idea', name: 'Idea', hex: '#19b5b8' }], f = (color: string, quote = 'x', concepts = ['t']) => ({ color, quote, concepts });
  assert.equal(ruleOf(C, f('idea')), '#19b5b8'); assert.match(ruleOf(C, f('')), /--hl-rule-tagged.*--text-accent/); assert.match(ruleOf(C, f('', 'x #spaced')), /--hl-rule-spaced, #/);
  assert.match(ruleOf(C, f('idea', 'x #spaced')), /spaced/, 'gold wins, as in the note'); assert.doesNotMatch(ruleOf(C, f('', 'x #spacedout')), /spaced/); assert.equal(ruleOf(C, f('', 'x', [])), 'var(--text-faint)');
  assert.match(keptCss(C), /\.pdfr-kept.*metadata="idea".*#19b5b8/); assert.ok(colourOf(C, 'idea'));
});

test('a comment that ends in code is one comment: its number is found from each of its lines, it is copied whole, and the quotation goes above all of it', () => {
  for (const code of ['```js\nlet x = 1\n```', '```js\na\n\nlet x = 1\n```', '$$\nx^2\n$$']) {
    const c = `Like this:\n${code}\n${A}`, t = `## One\n\nBefore.\n\n${c}\n\nAfter.\n`;
    for (const at of [t.indexOf('Like') + 2, t.indexOf(A) + 4, t.indexOf(code) + code.length - 1]) { assert.equal(refAt(t, at)?.label, 'p 3'); assert.equal(take(t, at, at)?.text, c); }
    assert.equal(pick(t, 'Like this:')!.text, `Like this: ${A}`);
    const q = put(t, above(t, t.indexOf(A), HL, AT)); assert.equal(q, t.replace('Like this', `${HL}\n\nLike this`)); assert.equal(above(q, q.lastIndexOf(A), HL, AT), null);
    const two = `${HL}\n\n${c}\n\nMine. ${A}`; assert.equal(above(two, two.lastIndexOf(A), 'Q', AT), null, 'one such comment may stand between');
  }
  const own = '```js\nx\n```\n'; assert.equal(refAt(own, 7), null); assert.equal(take(own, 7, 7), null);
});
test('the tags at the end of a highlight are not copied, in a quoted paragraph either; a sign of the text that looks like one is', () => {
  for (const [s, is] of [['> A line.\n>\n> #spaced', '> A line.'], ['> A line.\n> related: [[x]]', '> A line.'], ['A \\#line', 'A \\#line'], ['A line \\^id', 'A line \\^id']]) assert.equal(plainEnd(s), is, s);
});
