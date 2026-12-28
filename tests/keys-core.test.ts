// The shortcuts as they are written, drawn and pressed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caps, partsOf, pressed, shownKeys } from '../src/core/keys.ts';

const said = (k: string, mac = true) => caps(k, mac).map((c) => (c.word ? `(${c.text})` : c.text)).join(' ').replaceAll('\u2009', '');
test('a key is drawn with the signs of the Mac, and with words elsewhere', () => {
  assert.deepEqual(['Mod+Enter', 'Shift+Mod+ArrowUp', 'a', ' ', 'Tab', 'Escape', '-', '+', 'Mod+.'].map((k) => said(k)), ['⌘↵', '⇧⌘↑', 'A', 'Space', '⇥', 'Esc', '−', '+', '⌘.']);
  assert.deepEqual(['Mod+Enter', 'Shift+Mod+ArrowUp', 'Alt+x'].map((k) => said(k, false)), ['Ctrl+↵', 'Shift+Ctrl+↑', 'Alt+X']);
});
test('a range is two keys, and what the mouse does is no key', () => {
  assert.equal(said('1..4'), '1 (to) 4'); assert.equal(said('Mod+1..7'), '⌘1 (to) 7'); assert.equal(said('~Mod+click'), '⌘ (click)'); assert.equal(said('~click'), '(click)');
});
test('every single key of a row; a plus can be the key itself', () => {
  assert.deepEqual(pressed(['x', 'Mod+1..3', '~click', 'z']), ['Mod+1', 'Mod+2', 'Mod+3', 'z']);
  assert.deepEqual([partsOf('+'), partsOf('Mod++')], [{ mods: [], key: '+' }, { mods: ['Mod'], key: '+' }]);
});
test('a row without a key and a group without a row are not drawn', () => {
  assert.deepEqual(shownKeys([[['no key']], [['a', 'b'], ['none']], []]), [[['a', 'b']]]);
});
