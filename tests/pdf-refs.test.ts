// The page reference that ends a comment: which links are drawn small and quiet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRefs, quietLinks, quietRefs } from '../src/literature-reader/refs.ts';

const found = (text: string, selection: { from: number; to: number }[] = []): string[] => findRefs(text, selection).map((r) => text.slice(r.from, r.to));
const REF = '[[some-book.pdf#page=203&selection=1,0,2,5|p 147]]';

test('a link into a PDF with a shown text is found, in either form, wherever it stands', () => {
  assert.deepEqual(found(`A comment of mine. ${REF}`), [REF]);
  const md = '[p 147](Books/some%20book.pdf#page=3)';
  assert.deepEqual(found(`- one ${md} and ${REF}\n> quoted ${REF}\n# Heading ${REF}`), [md, REF, REF, REF]);
  const cell = '[[a.pdf#page=2\\|p 1]]';
  assert.deepEqual(found(`| x ${cell} |`), [cell]);
});

test('other links keep their look: the arrow, no shown text, no page, not a PDF, the web, embeds', () => {
  for (const t of ['[[a.pdf#page=2|↗]]', '[[a.pdf#page=2| ↗︎ ]]', '[[a.pdf#page=2]]', '[[a.pdf#page=2|]]', '[[a.pdf|the book]]', '[[a.pdf#page=0|p 1]]', '[[A note#page=2|p 1]]',
    '![[a.pdf#page=2|300]]', '![p 1](a.pdf#page=2)', '[p 1](https://example.org/a.pdf#page=2)', '\\[[a.pdf#page=2|p 1]]']) assert.deepEqual(found(t), [], t);
});

test('nothing in code or in properties', () => {
  assert.deepEqual(found(`---\nsource: "${REF}"\n---\n${REF}`), [REF]);
  assert.deepEqual(found(`\`${REF}\` and \`\` a \` ${REF} \`\` ${REF}`), [REF]);
  assert.deepEqual(found(`\`\`\`text\n${REF}\n\`\`\`\n${REF}`), [REF]);
  assert.deepEqual(found(`> ~~~~\n> ${REF}\n> ~~~\n> ${REF}\n> ~~~~\n> ${REF}`), [REF]);
  assert.deepEqual(found(`text\n\n    ${REF}\n\n    ${REF}\n`), []);
  // A lone backtick is only a character, and an indented line under a list is still the list.
  assert.deepEqual(found(`it\`s ${REF}`), [REF]);
  assert.deepEqual(found(`- item\n\n    more of it ${REF}`), [REF]);
  // A rule further down is not the top of the properties.
  assert.deepEqual(found(`text\n---\n${REF}\n---`), [REF]);
});

test('the link the cursor is in is left as Obsidian shows it', () => {
  const t = `ab ${REF} cd`, end = 3 + REF.length;
  for (const at of [3, 10, end]) assert.deepEqual(found(t, [{ from: at, to: at }]), []);
  for (const at of [0, 2, end + 1]) assert.deepEqual(found(t, [{ from: at, to: at }]), [REF]);
  assert.deepEqual(found(t, [{ from: 0, to: t.length }]), []);
});

test('while the keyboard is elsewhere Obsidian draws every link, so the one beside the cursor is quiet too', () => {
  const text = `Mine. ${REF}`, view = (hasFocus: boolean) => ({ hasFocus, state: { doc: { toString: () => text }, selection: { ranges: [{ from: text.length, to: text.length }] } } });
  const plugin = (quietLinks() as any).create(view(false)), size = (): number => plugin.decorations.size; assert.equal(size(), 1);
  plugin.update({ view: view(true), focusChanged: true }); assert.equal(size(), 0);
  plugin.update({ view: view(false), focusChanged: true }); assert.equal(size(), 1);
});

test('in reading view the same links get the class', () => {
  const link = (attrs: Record<string, string>, textContent: string) => {
    const got: string[] = [];
    return { got, textContent, getAttribute: (n: string) => attrs[n] ?? null, addClass: (c: string) => got.push(c) };
  };
  const href = 'some-book.pdf#page=203&selection=1,0,2,5';
  const yes = [link({ 'data-href': href }, 'p 147'), link({ href: 'a.pdf#page=2' }, 'p 1')];
  const no = [link({ 'data-href': href }, '↗'), link({ 'data-href': href }, href), link({ 'data-href': href }, href.replace('#', ' > ')),
    link({ 'data-href': 'a note' }, 'p 1'), link({}, 'p 1')];
  let asked = '';
  quietRefs({ querySelectorAll: (s: string) => { asked = s; return [...yes, ...no]; } } as unknown as HTMLElement);
  assert.equal(asked, 'a.internal-link');
  for (const a of yes) assert.deepEqual(a.got, ['pdfr-ref']);
  for (const a of no) assert.deepEqual(a.got, [], a.textContent);
});
