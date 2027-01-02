// Literature Reader: your own words, found again by the reference in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCallouts } from '../src/core/pdf-callout.ts';
import { samePlace } from '../src/core/pdf-link.ts';
import { findWords, paragraph, removeWords } from '../src/core/pdf-words.ts';

const yes = (p: string): boolean => p.endsWith('paper.pdf');
const ref = (sel: string, label = 'p 1'): string => `[[paper.pdf#page=1&selection=${sel}|${label}]]`, A = ref('0,0,0,3'), B = ref('4,0,4,9');
const HL = '> [!hl|idea] `p 1` [[paper.pdf#page=1&selection=0,0,0,3&color=idea|↗]]\n> We';
const texts = (note: string): string[] => findWords(note, yes).map((w) => w.text);

test('your words end in the reference and stand outside any quotation', () => {
  const p = paragraph('She does not know\n\nwho made her.', A); assert.ok(p.endsWith(` ${A}`)); assert.doesNotMatch(p, /^\s*>/m); assert.doesNotMatch(p, /\n\s*\n/);
  assert.deepEqual(texts(`${HL}\n\n${p}\n`), ['She does not know\nwho made her.']);
});
test('rewritten, moved to another note, two references in one paragraph: found from each mark', () => {
  const hl = findCallouts(HL, yes)[0].links[0], note = `# Title\n\nAt first ${B} I read it otherwise; see [[līlā]] and ${A}, which says more.\n\nNothing of it.\n`, w = findWords(note, yes);
  assert.equal(w.length, 1); assert.equal(w[0].text, 'At first I read it otherwise; see [[līlā]] and, which says more.'); assert.equal(w[0].links.length, 2); assert.ok(w[0].links.some((l) => samePlace(l, hl)));
  assert.equal(note.slice(w[0].from, w[0].to), `At first ${B} I read it otherwise; see [[līlā]] and ${A}, which says more.`);
});
test('a reference in a list item takes that item, not the whole list', () => {
  assert.deepEqual(texts(`- one\n- two ${A}\n  goes on\n\t- below it\n- three\n`), ['two\ngoes on']); assert.deepEqual(texts(`Before it\n1. first ${A}\n2. second ${B}\n`), ['first', 'second']);
});
test('a heading, code, properties and a highlight are none of your words', () => {
  assert.deepEqual(texts(`---\nx: "${A}"\n---\n# On ${A}\n\`\`\`text\n${A}\n\`\`\`\n${HL}\nclose by ${B}\n`), ['close by']); assert.deepEqual(texts(`Text\n## On ${A}\nmore ${B}\n`), ['more']);
});
test('without its reference a paragraph belongs to nothing, and the highlight stays', () => {
  assert.deepEqual(texts(`${HL}\n\nMine.\n\nA link to all of it [[paper.pdf|PDF]] and to another [[book.pdf#page=1&selection=0,0,0,3|p 1]]\n`), []); assert.equal(findCallouts(`${HL}\n\nMine.\n`, yes).length, 1);
});
test('words are taken away only as they were written, whatever the line ends', () => {
  const w = `a\nb ${A}`, out = (t: string): string | null => { const c = removeWords(t, w); return c && t.slice(0, c.from) + c.insert + t.slice(c.to); };
  assert.equal(out(`One.\n\n${w}\n\nTwo.\n`), 'One.\n\nTwo.\n'); assert.equal(out(`One.\r\n\r\na\r\nb ${A}\r\n`), 'One.\r\n'); assert.equal(out(`One.\n\n${w} and more\n`), null); assert.equal(out(`One.\n${w}\n`), null); assert.equal(out('One.\n'), null);
});

test('a comment that ends in code or a formula: the reference stands on the line below, and all of it is one comment', () => {
  const code = ['```js\nlet x = 1\n```', '~~~\nx\n~~~', '````text\n```\n````', '$$\nx^2\n$$'];
  for (const end of code) for (const words of [`Like this:\n${end}`, end, `One:\n${end}\nTwo:\n${end}`, `- One:\n${end}`]) {
    const p = paragraph(words, A), note = `# T\n\nBefore ${B}\n\n${p}\n\n${HL}\n\nAfter.\n`; assert.equal(p, `${words}\n${A}`);
    assert.equal(findCallouts(note, yes).length, 1, words);
    const w = findWords(note, yes); assert.equal(w.length, 2, words); assert.equal(note.slice(w[1].from, w[1].to), p); assert.equal(w[1].links.length, 1); assert.ok(w[1].text.includes(end.split('\n')[1]), w[1].text); assert.doesNotMatch(w[1].text, /\[\[/);
    const c = removeWords(note, p)!; assert.equal(note.slice(0, c.from) + c.insert + note.slice(c.to), note.replace(`${p}\n\n`, ''));
  }
  assert.equal(paragraph('```js\nx\n```\nSo.', A), `\`\`\`js\nx\n\`\`\`\nSo. ${A}`); assert.equal(paragraph('It is $$x$$', A), `It is $$x$$ ${A}`);
});
test('code of your above a comment that goes on in words is not part of it, as before', () => {
  assert.deepEqual(texts(`His.\n\`\`\`text\nx\n\`\`\`\nclose by ${B}\n`), ['close by']); assert.deepEqual(texts(`His.\n\`\`\`text\nx\n\`\`\`\n\n${B}\n`), ['']);
});

test('code or a formula you left open at the end is closed before the reference', () => {
  for (const [words, shut] of [['Like this:\n```js\nlet x = 1', '```'], ['~~~~\nx\n~~~', '~~~~'], ['- One:\n  ```js\n  x', '  ```'], ['It is\n$$\nx^2', '$$'], ['$$x\n+ 1', '$$'], ['```js', '```'], ['```\na\n```\n```\nb', '```']]) {
    const p = paragraph(words, A), note = `Before.\n\n${p}\n\n${HL}\n\nAfter ${B}\n\n$$\ny\n$$\n`; assert.equal(p, `${words}\n${shut}\n${A}`);
    assert.equal(findCallouts(note, yes).length, 1, words); const w = findWords(note, yes); assert.equal(w.length, 2, words); assert.equal(note.slice(w[0].from, w[0].to), p);
    const c = removeWords(note, p)!; assert.equal(note.slice(0, c.from) + c.insert + note.slice(c.to), note.replace(`${p}\n\n`, ''));
  }
  for (const s of ['It costs $$ more', 'A ``` in the middle', '%%mine%% so', '```x```']) assert.equal(paragraph(s, A), `${s} ${A}`);
});
test('empty lines go between your lines, and stay inside code', () => {
  const code = '```js\na\n\n\nb\n```', p = paragraph(`Look:\n\n${code}\n\n\nand\n\n${code}`, A), note = `Before.\n\n${p}\n\nAfter.\n`; assert.equal(p, `Look:\n${code}\nand\n${code}\n${A}`);
  const w = findWords(note, yes); assert.equal(w.length, 1); assert.equal(note.slice(w[0].from, w[0].to), p); assert.equal(w[0].text, `Look:\n${code}\nand\n${code}`);
  const c = removeWords(note, p)!; assert.equal(note.slice(0, c.from) + c.insert + note.slice(c.to), 'Before.\n\nAfter.\n');
  assert.equal(paragraph('```\r\na\r\n\r\nb', A), `\`\`\`\na\n\nb\n\`\`\`\n${A}`); assert.equal(paragraph('a\n \n\nb', A), `a\nb ${A}`);
});
