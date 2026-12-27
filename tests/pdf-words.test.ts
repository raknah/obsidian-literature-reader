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
