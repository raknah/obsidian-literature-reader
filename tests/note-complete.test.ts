// One sitting (reading workflow, Task 11): the rules for what a book's notes still lack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asWritten, gaps, isList, kindOf, unmade, usedBefore, valuesOf } from '../src/core/note-complete.ts';
import { HIS_KINDS } from './pdf-vault.ts';

/** Written for the layout before the defaults became neutral. */
const DEFAULT_KINDS = HIS_KINDS;
const kind = (id: string) => DEFAULT_KINDS.find((k) => k.id === id)!;

test('nine names, pictures and PDFs not among them', () => {
  const links = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'Dr. Smith', 'Vol. 2', 'a.png', 'b.JPG|300', 'paper.pdf#page=3', 'map.canvas', 'books.base#Author', 'voice.m4a', '#a heading here']
    .map((link) => ({ link }));
  assert.deepEqual(unmade(links, new Set()).map((m) => m.name), ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'Dr. Smith', 'Vol. 2']);
});

test('one name once, however it is linked', () => {
  const links = ['[[Śiva]]', 'śiva|the god', 'Śiva'.normalize('NFD') + '#later', 'folder/Śiva.md'].map((link) => ({ link }));
  assert.deepEqual(unmade(links, new Set()), [{ name: 'Śiva', kind: null }]);
});

test('a name from author(s) is an entity, one from the abbreviations a book, any other has no kind', () => {
  const links = [{ link: 'Vasudeva' }, { link: 'vasudeva', property: 'author(s).0' }, { link: 'Kṣemarāja', property: 'author(s)' }, { link: 'TĀ' }, { link: 'recognition', property: 'related.1' }];
  assert.deepEqual(unmade(links, new Set(['tā'])), [{ name: 'Vasudeva', kind: 'entity' }, { name: 'Kṣemarāja', kind: 'entity' }, { name: 'TĀ', kind: 'book' }, { name: 'recognition', kind: null }]);
});

test('kind, role and tradition of an entity are asked for, image is not', () => {
  const notes = [{ path: 'e.md', kind: kind('entity'), props: { kind: null, role: '', tradition: [null], image: null, tags: null } }];
  assert.deepEqual(gaps(notes, {}), ['kind', 'role', 'tradition'].map((property) => ({ path: 'e.md', property })));
});

test('each kind is asked its own; what has a value is not asked; a property not there is empty', () => {
  const notes = [
    { path: 'b.md', kind: kind('book'), props: { 'Author(s)': ['[[A]]'] } },
    { path: 'i.md', kind: kind('idea'), props: { tags: [] } },
    { path: 't.md', kind: kind('tag'), props: { tags: 'x' } },
    { path: 'c.md', kind: kind('concept'), props: { tags: ['y'] } },
  ];
  assert.deepEqual(gaps(notes, {}), [{ path: 'b.md', property: 'tags' }, { path: 'i.md', property: 'tags' }]);
});

test('Leave empty is not asked again, after a rename too', () => {
  const note = { path: 'old.md', kind: kind('entity'), props: {} }, left: Record<string, string[]> = { 'old.md': ['role'] };
  assert.deepEqual(gaps([note], left).map((g) => g.property), ['kind', 'tradition']);
  const moved = { 'new.md': left['old.md'] };
  assert.deepEqual(gaps([{ ...note, path: 'new.md' }], moved).map((g) => g.property), ['kind', 'tradition']);
});

test('nothing missing: nothing to say at the top', () => {
  assert.deepEqual(unmade([{ link: 'a.png' }], new Set()), []);
  assert.deepEqual(gaps([{ path: 'i.md', kind: kind('idea'), props: { tags: ['x'] } }], {}), []);
});

test('values used for this book come first, then the most used', () => {
  const at = (value: string, ...paths: string[]) => paths.map((path) => ({ path, value }));
  const all = [...at('common', 'v', 'w', 'x', 'y'), ...at('rare', 'z'), ...at('Śaiva', 'here1', 'v'), ...at('here once', 'here2'), ...at('often', 'x', 'y'), ...at('', 'x')];
  const here = new Set(['here1', 'here2']);
  assert.deepEqual(usedBefore(all, here, ''), ['Śaiva', 'here once', 'common', 'often', 'rare']);
  assert.deepEqual(usedBefore(all, here, 'saiv'), ['Śaiva']); // typed without the accents
  assert.deepEqual(usedBefore(all, here, ' ON'), ['here once', 'common']);
  assert.deepEqual(usedBefore(all, here, 'none'), []);
});

test('one value in two spellings is offered once, as it is mostly written; a note counts once', () => {
  const all = [{ path: 'a', value: 'yoga' }, { path: 'b', value: 'Yoga' }, { path: 'c', value: 'Yoga' }, { path: 'd', value: 'tantra' }, { path: 'd', value: 'tantra' }, { path: 'd', value: 'tantra' }, { path: 'd', value: 'tantra' }];
  assert.deepEqual(usedBefore(all, new Set(), ''), ['Yoga', 'tantra']);
});

test('a value written as a link and as a plain word is one value', () => {
  const all = [{ path: 'a', value: '[[Christianity]]' }, { path: 'b', value: 'Christianity' }, { path: 'c', value: 'Christianity' }, { path: 'd', value: '[[figures/Moore|M]]' }, { path: 'e', value: '[[Moore]]' }, { path: 'f', value: '[[Moore]]' }];
  assert.deepEqual(usedBefore(all, new Set(), ''), ['Christianity', '[[Moore]]']);
});
test('the values of a property, whichever way it is written', () => {
  assert.deepEqual(valuesOf('tags', ['yoga', '#tantra', null, '']), ['yoga', 'tantra']); assert.deepEqual(valuesOf('tags', 'yoga, tantra'), ['yoga', 'tantra']); assert.deepEqual(valuesOf('role', 'poet, monk'), ['poet, monk']); assert.deepEqual(valuesOf('kind', null), []); assert.deepEqual(valuesOf('year', 1936), ['1936']);
});
test('which properties take several values: tags and authors, and those that are mostly lists in the vault', () => {
  assert.equal(isList('tags', []), true); assert.equal(isList('author(s)', ['x']), true); assert.equal(isList('role', ['author', 'author', ['x']]), false); assert.equal(isList('themes', [['a'], ['b'], 'c', null]), true); assert.equal(isList('kind', []), false);
});
test('what you type is written as the others are', () => {
  assert.equal(asWritten('tags', ' #Kashmir Shaivism ', []), 'Kashmir-Shaivism'); assert.equal(asWritten('author(s)', 'Kṣemarāja', ['[[A]]', '[[B]]', 'C']), '[[Kṣemarāja]]'); assert.equal(asWritten('tradition', 'Trika', ['[[A]]', 'B', 'C']), 'Trika'); assert.equal(asWritten('author(s)', '[[X]]', ['[[A]]']), '[[X]]'); assert.equal(asWritten('role', '  a   poet ', []), 'a poet');
});
test('the kind of a note: by its type; one you added yourself by its folder', () => {
  const own = { id: 'place', name: 'Place', folder: '01 library/places', template: '', type: '', ask: ['tags'] }, kinds = [...DEFAULT_KINDS, own];
  assert.equal(kindOf(kinds, 'x/a.md', { type: ['[[entities]]'] })?.id, 'entity'); assert.equal(kindOf(kinds, 'x/a.md', { type: 'ideas' })?.id, 'idea'); assert.equal(kindOf(kinds, '01 library/places/Srinagar.md', {})?.id, 'place'); assert.equal(kindOf(kinds, '01 library/a.md', {}), null); assert.equal(kindOf(kinds, 'x.md', { Type: '[[x/tags|t]]' })?.id, 'tag');
});
