// Links that lead nowhere: which name they ask for, and pointing them at a note (reading workflow, section 8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asksFor, leadsTo, linkAt, pointTo } from '../src/core/note-link.ts';

const point = (t: string, link: string, to: string): string => pointTo(t, link, to).sort((a, b) => b.from - a.from).reduce((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), t);

test('the note a link asks for: its last part; files and other addresses ask for none', () => {
  assert.equal(asksFor('Abhinavagupta'), 'Abhinavagupta'); assert.equal(asksFor('people/Kashmir/Abhinavagupta#Life|he'), 'Abhinavagupta'); assert.equal(asksFor('Dr. J. S. Bach, vol. 2'), 'Dr. J. S. Bach, vol. 2'); assert.equal(asksFor('What is a self?'), 'What is a self?');
  for (const l of ['cover.webp', 'a/Map.canvas', 'x.pdf#page=3', 'books.base#Author', '#Heading', '', 'people/', 'https://example.org/a']) assert.equal(asksFor(l), null, l);
});
test('whether a link leads to a note: by its name, or the end of its path', () => {
  assert.equal(leadsTo('Abhinavagupta', '01 library/entities/Abhinavagupta.md'), true); assert.equal(leadsTo('entities/Abhinavagupta', '01 library/entities/Abhinavagupta.md'), true); assert.equal(leadsTo('people/Abhinavagupta', '01 library/entities/Abhinavagupta.md'), false); assert.equal(leadsTo('gupta', '01 library/entities/Abhinavagupta.md'), false);
});
test('every link to it in the note is pointed at the new one; the words you see stay', () => {
  const t = '---\nrelated:\n  - "[[people/Abhinavagupta]]"\n---\n\nSee [[people/Abhinavagupta|the master]], [[people/abhinavagupta#Life]] and [[Abhinavagupta]], ![[people/Abhinavagupta]].\n> [!hl|idea] `p 4` [[people/Abhinavagupta]] [[a.pdf#page=4|↗]]\n';
  assert.equal(point(t, 'people/Abhinavagupta', 'Abhinavagupta'), t.replace(/people\/Abhinavagupta/g, 'Abhinavagupta').replace('[[people/abhinavagupta#Life]]', '[[Abhinavagupta#Life|abhinavagupta]]'));
  assert.equal(point('[[What is a self?]] [[Title Analysis]]', 'What is a self?', 'What is a self'), '[[What is a self|What is a self?]] [[Title Analysis]]'); assert.equal(point('[[Title Analysis]]', 'Title Analysis', '01 library/title-analysis'), '[[01 library/title-analysis|Title Analysis]]');
});
test('in a table the bar is escaped; code is left alone; line ends stay', () => {
  assert.equal(point('| [[A b]] | x |\r\nA b [[A b]]\r\n', 'A b', 'a-b'), '| [[a-b\\|A b]] | x |\r\nA b [[a-b|A b]]\r\n'); assert.equal(point('| [[A b\\|c]] |', 'A b', 'a-b'), '| [[a-b\\|c]] |'); assert.equal(point('> [!hl|idea] [[A b]]', 'A b', 'a-b'), '> [!hl|idea] [[a-b|A b]]');
  const code = '```text\n[[A b]]\n```\nand `[[A b]]` '; assert.equal(point(`${code}[[A b]]`, 'A b', 'a-b'), `${code}[[a-b|A b]]`);
});
test('the link at a cursor: inside it or at its edges', () => {
  const t = 'one\nsee [[X|y]] and [[Z]]'; for (const at of [8, 11, 15]) assert.deepEqual(linkAt(t, at), { link: 'X', from: 8 }, String(at)); assert.equal(linkAt(t, 5), null); assert.equal(linkAt(t, 17), null); assert.equal(linkAt(t, t.length)?.link, 'Z'); assert.equal(linkAt('a [[b\nc]] d', 4), null);
});
