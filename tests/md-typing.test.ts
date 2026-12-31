// What Obsidian's editor does while you type, for the comment field of the pen. `|` is the cursor, or two of them the selection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkingAt, linkTo, toggle, typeKey, webLink, type Edit } from '../src/core/md-typing.ts';

const read = (t: string): [string, number, number] => { const a = t.indexOf('|'), b = t.lastIndexOf('|'); return [t.replaceAll('|', ''), a, a === b ? a : b - 1]; };
const after = (text: string, e: Edit | null): string => {
  if (!e) return 'left to the field';
  const t = text.slice(0, e.from) + e.insert + text.slice(e.to), [a, b] = e.select;
  return a === b ? `${t.slice(0, a)}|${t.slice(a)}` : `${t.slice(0, a)}|${t.slice(a, b)}|${t.slice(b)}`;
};
const type = (t: string, ...keys: string[]): string => keys.reduce((now, k) => { const [text, a, b] = read(now); const e = typeKey(text, a, b, k); return e ? after(text, e) : k.length === 1 ? after(text, { from: a, to: b, insert: k, select: [a + 1, a + 1] }) : 'left to the field'; }, t);
const bold = (t: string): string => { const [text, a, b] = read(t); return after(text, toggle(text, a, b, '**')); };
const italic = (t: string): string => { const [text, a, b] = read(t); return after(text, toggle(text, a, b, '*')); };
const link = (t: string): string => { const [text, a, b] = read(t); return after(text, webLink(text, a, b)); };

test('a sign over a selection goes around it, and the words stay selected', () => {
  assert.equal(type('a |word| b', '['), 'a [|word|] b'); assert.equal(type('a |word| b', '[', '['), 'a [[|word|]] b'); assert.equal(type('|word|', '*', '*'), '**|word|**'); assert.equal(type('|word|', '=', '='), '==|word|==');
  for (const [k, a, b] of ['()', '{}', '""', "''", '``', '__', '~~', '$$'].map((p) => [p[0], p[0], p[1]])) assert.equal(type('|two words|', k), `${a}|two words|${b}`);
  assert.equal(type('|word|', 'x'), 'x|'); assert.equal(type('|word|', ']'), ']|'); assert.equal(type('|word|', 'Backspace'), 'left to the field');
});
test('brackets close themselves before a space, a closing sign or the end, not before a word', () => {
  assert.equal(type('|', '['), '[|]'); assert.equal(type('|', '[', '['), '[[|]]'); assert.equal(type('a | b', '('), 'a (|) b'); assert.equal(type('(|)', '{'), '({|})'); assert.equal(type('|word', '['), '[|word');
  assert.equal(type('(a|)', ')'), '(a)|'); assert.equal(type('[[a|]]', ']', ']'), '[[a]]|'); assert.equal(type('(a|', ')'), '(a)|');
});
test('quotes close themselves, an apostrophe does not', () => {
  assert.equal(type('|', '"', 'h', 'i', '"'), '"hi"|'); assert.equal(type('|', "'"), "'|'"); assert.equal(type('|', '`', 'x', '`'), '`x`|');
  assert.equal(type('don|', "'", 't'), "don't|"); assert.equal(type('the dogs| bark', "'"), "the dogs'| bark"); assert.equal(type('|word', '"'), '"|word'); assert.equal(type('"so it is.|', '"'), '"so it is."|'); assert.equal(type('|', '`', '`', '`'), '```|');
});
test('Backspace in an empty pair takes both, anywhere else it is the field\'s', () => {
  assert.equal(type('a [|]', 'Backspace'), 'a |'); assert.equal(type('[[|]]', 'Backspace', 'Backspace'), '|'); assert.equal(type('**|**', 'Backspace', 'Backspace'), '|');
  for (const t of ['[a|]', '|', '(|]', 'a|a']) assert.equal(type(t, 'Backspace'), 'left to the field', t);
});
test('bold and italic go on and off: marks inside the selection, around it, or around more than it', () => {
  assert.equal(bold('a |word| b'), 'a **|word|** b'); assert.equal(bold('a **|word|** b'), 'a |word| b'); assert.equal(bold('a |**word**| b'), 'a |word| b'); assert.equal(bold('**one |two| three**'), 'one |two| three');
  assert.equal(italic('a |word| b'), 'a *|word|* b'); assert.equal(italic('a *|word|* b'), 'a |word| b'); assert.equal(italic('a |*word*| b'), 'a |word| b'); assert.equal(bold('|word |b'), '**|word|** b');
});
test('bold and italic do not take each other\'s marks', () => {
  assert.equal(italic('**|word|**'), '***|word|***'); assert.equal(italic('***|word|***'), '**|word|**'); assert.equal(bold('***|word|***'), '*|word|*'); assert.equal(bold('*|word|*'), '***|word|***'); assert.equal(italic('**a *|b|***'), '**a |b|**');
  assert.equal(bold('2 * |three| * 4'), '2 * **|three|** * 4');
});
test('what is bold already in the selection becomes one with the rest', () => {
  assert.equal(bold('|a **b** c|'), '**|a b c|**'); assert.equal(bold('|**a** and **b**|'), '**|a and b|**'); assert.equal(bold('|a **b| c**'), '**|a b c|**');
});
test('several lines: each for itself, without the sign of its list', () => {
  assert.equal(bold('|one\ntwo|'), '**|one**\n**two|**'); assert.equal(bold('**|one**\n**two|**'), '|one\ntwo|'); assert.equal(bold('|- one\n\n1. two|'), '- **|one**\n\n1. **two|**'); assert.equal(bold('|**one**\ntwo|'), '**|one**\n**two|**'); assert.equal(bold('a|  |b'), 'a|  |b');
});
test('without a selection: the word at the cursor; no word, the marks around the cursor; at the end of it, out of it', () => {
  assert.equal(bold('a wo|rd b'), 'a **wo|rd** b'); assert.equal(bold('a **wo|rd** b'), 'a wo|rd b'); assert.equal(italic('λέ|ξη'), '*λέ|ξη*');
  assert.equal(bold('a | b'), 'a **|** b'); assert.equal(bold('a **|** b'), 'a | b'); assert.equal(italic('*|*'), '|'); assert.equal(italic('**|**'), '***|***');
  assert.equal(bold('a **word|**'), 'a **word**|'); assert.equal(type('**word|**', '*', '*'), '**word**|');
});
test('Cmd+K: the cursor stands where the address goes; pressed again it is gone', () => {
  assert.equal(link('a |word| b'), 'a [word](|) b'); assert.equal(link('a | b'), 'a [|]() b'); assert.equal(link('a [|]() b'), 'a | b'); assert.equal(link('[](|)'), '|');
});
test('a link: the words you had selected are looked for, and stay what is read', () => {
  const l = (t: string) => linkingAt(...read(t)), take = (t: string, note: string): string => after(read(t)[0], linkTo(l(t)!, note));
  assert.equal(l('a [[|priors|]] b')!.query, 'priors'); assert.equal(l('a [|priors|] b'), null); assert.equal(l('a [[x]] |priors|'), null); assert.equal(l('[[a]|]'), null);
  assert.equal(take('a [[|priors|]] b', 'priors'), 'a [[priors]]| b'); assert.equal(take('a [[|Priors|]] b', 'priors'), 'a [[priors|Priors]]'.concat('| b')); assert.equal(take('a [[|priors |]]b', 'x/Bayes'), 'a [[x/Bayes|priors]]| b');
  assert.equal(take('a [[pri|', 'priors'), 'a [[priors]]|'); assert.equal(take('a [[pri|]] b', 'priors'), 'a [[priors]]| b'); assert.equal(take('a [[p|ri]] b', 'priors'), 'a [[priors]]| b'); assert.equal(take('[[a| and [[b]]', 'autism'), '[[autism]]| and [[b]]');
  const old = '[[old|my words]]', e = linkTo(linkingAt(old, 5, 5)!, 'new'); assert.equal(old.slice(0, e.from) + e.insert + old.slice(e.to), '[[new|my words]]'); // its own words stay
});
