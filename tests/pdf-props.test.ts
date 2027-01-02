// Literature Reader: the properties of a literature note, told in words; the citation folded into one row. Nothing of it is written.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { isReference, listed, said } from '../src/core/pdf-props.ts';
import { adapter, page, obsidian } from './adapter.ts';
import { reset } from './literature-reader.ts';

const { Tidy } = adapter<{ Tidy: any }>('src/literature-reader/properties.ts');
beforeEach(reset);

test('a date of a citation in words: year, month, day, from and to', () => {
  const d = (...p: unknown[]) => said({ 'date-parts': p });
  assert.equal(d([2004]), '2004'); assert.equal(d(['2004']), '2004'); assert.equal(d([2026, 3]), 'March 2026'); assert.equal(d([2026, 3, 12]), '12 March 2026'); assert.equal(d([2004], [2006]), '2004 to 2006');
  assert.equal(said({ literal: 'around 900' }), 'around 900'); assert.equal(said({ raw: '2004/5' }), '2004/5');
});
test('names of a citation in words, particles too', () => {
  assert.equal(said([{ family: 'Vasudeva', given: 'Somadeva' }]), 'Somadeva Vasudeva');
  assert.equal(said([{ family: 'Vasudeva', given: 'Somadeva' }, { literal: 'Institut français de Pondichéry' }]), 'Somadeva Vasudeva and Institut français de Pondichéry');
  assert.equal(said([{ family: 'A' }, { family: 'B' }, { family: 'Beethoven', given: 'Ludwig', 'non-dropping-particle': 'van', suffix: 'Jr.' }]), 'A, B and Ludwig van Beethoven Jr.');
});
test('what is neither a date nor names stays as it is', () => { for (const v of [null, 3, 'x', {}, [], { a: 1 }, [{ a: 1 }], [{ family: 'A' }, { a: 1 }], { 'date-parts': [] }, { 'date-parts': [[]] }, { 'date-parts': 'x' }, [[1]]]) assert.equal(said(v), null, JSON.stringify(v)); });
test('the citation is what a reference manager keeps; your own properties are not', () => {
  for (const k of ['id', 'title', 'issued', 'ISBN', 'author', 'publisher-place', 'DOI', 'citation', 'cover']) assert.ok(isReference(k), k);
  for (const k of ['type', 'tags', 'author(s)', 'year', 'related', 'links', 'reading-status', 'rating', 'pdf', 'created', 'aliases', 'project']) assert.ok(!isReference(k), k);
});
test('the folded row says what is in it', () => { assert.equal(listed(['id', 'title', 'issued']), 'id, title and issued'); assert.equal(listed(['id', 'title', 'issued', 'ISBN']), 'id, title, issued and ISBN'); assert.equal(listed(['id', 'title', 'issued', 'ISBN', 'DOI']), 'id, title, issued and 2 more'); });

/** Obsidian's block, as far as it matters here. */
function block(rows: [string, unknown?][]) {
  const box: any = page(), content = box.createDiv({ cls: 'metadata-content' }), list = content.createDiv({ cls: 'metadata-properties' }), add = content.createDiv({ cls: 'metadata-add-button' });
  for (const [k, v] of rows) { const r = list.createDiv({ cls: 'metadata-property', attr: { 'data-property-key': k.toLowerCase() } }); r.createEl('input', { cls: 'metadata-property-key-input', value: k }); const val = r.createDiv({ cls: 'metadata-property-value' }); if (v !== undefined) val.createSpan({ cls: 'mod-unknown', text: JSON.stringify(v) }); r.createDiv({ cls: 'metadata-property-warning-icon' }); }
  const row = (k: string) => list.children.find((r: any) => r.getAttribute('data-property-key') === k);
  return { box, content, add, row, value: (k: string) => row(k).querySelector('.mod-unknown').text, folded: () => list.children.filter((r: any) => r.hasClass('pdfr-cited')).map((r: any) => r.getAttribute('data-property-key')), more: () => content.querySelector('.pdfr-refs') };
}
const BOOK: [string, unknown?][] = [['id'], ['type'], ['issued', { 'date-parts': [[2004]] }], ['author', [{ family: 'Vasudeva', given: 'Somadeva' }]], ['ISBN'], ['odd', { a: 1 }], ['tags']];
test('raw data is told in words and loses its false warning; anything else keeps both', () => {
  const b = block(BOOK), t = new Tidy(); t.draw(b.box, 'n.md'); assert.equal(b.value('issued'), '2004'); assert.equal(b.value('author'), 'Somadeva Vasudeva'); assert.equal(b.value('odd'), '{"a":1}');
  assert.deepEqual(['issued', 'author', 'odd', 'id'].map((k) => b.row(k).hasClass('pdfr-said')), [true, true, false, false]);
  t.draw(b.box, 'n.md'); assert.equal(b.value('issued'), '2004'); assert.ok(b.row('issued').hasClass('pdfr-said'));
  b.row('issued').querySelector('.mod-unknown').setText('{"date-parts":[[2005,2]]}'); t.draw(b.box, 'n.md'); assert.equal(b.value('issued'), 'February 2005'); // you changed it in the source
  b.row('issued').querySelector('.mod-unknown').setText('{"b":1}'); t.draw(b.box, 'n.md'); assert.equal(b.value('issued'), '{"b":1}'); assert.ok(!b.row('issued').hasClass('pdfr-said'));
});
test('the citation is one row: a click opens it, for this note; the order stays yours', () => {
  const b = block(BOOK), t = new Tidy(); t.draw(b.box, 'n.md'); assert.deepEqual(b.folded(), ['id', 'issued', 'author', 'isbn']); assert.ok(b.box.hasClass('pdfr-shut')); assert.equal(b.content.children.indexOf(b.more()), b.content.children.indexOf(b.add) - 1);
  assert.equal(b.more().querySelector('span').text, 'id, issued, author and ISBN'); assert.equal(b.more().getAttribute('aria-expanded'), 'false');
  b.more().fire('click'); assert.ok(!b.box.hasClass('pdfr-shut')); assert.equal(b.more().getAttribute('aria-expanded'), 'true'); t.draw(b.box, 'n.md'); assert.ok(!b.box.hasClass('pdfr-shut')); assert.equal(b.content.querySelectorAll('.pdfr-refs').length, 1);
  t.draw(b.box, 'other.md'); assert.ok(b.box.hasClass('pdfr-shut'));
});
test('the keyboard goes into a folded property: they open, it is never on something you cannot see', () => { const b = block(BOOK), t = new Tidy(); t.draw(b.box, 'n.md'); b.box.fire('focusin', { target: b.row('tags') }); assert.ok(b.box.hasClass('pdfr-shut')); b.box.fire('focusin', { target: b.row('id') }); assert.ok(!b.box.hasClass('pdfr-shut')); });
test('one or two such properties are not worth a click', () => { const b = block([['title'], ['issued', { 'date-parts': [[2004]] }], ['tags']]), t = new Tidy(); t.draw(b.box, 'n.md'); assert.equal(b.more(), null); assert.deepEqual(b.folded(), []); assert.equal(b.value('issued'), '2004'); });
test('switched off, or another note in the tab: everything is Obsidian\'s again', () => {
  const b = block(BOOK), t = new Tidy(); t.draw(b.box, 'n.md'); t.clear(b.box); assert.equal(b.value('issued'), '{"date-parts":[[2004]]}'); assert.equal(b.more(), null); assert.deepEqual(b.folded(), []); assert.ok(!b.box.hasClass('pdfr-shut')); assert.ok(!b.row('issued').hasClass('pdfr-said'));
  b.box.fire('focusin', { target: b.row('id') }); t.clear(b.box); // twice does no harm
  assert.ok(obsidian);
});

/** Drawn without a rule of their own: they take the look of what is around them, or are only there to be found. */
const BARE = new Set(['pdfr-con', 'pdfr-name', 'pdfr-panel-tab', 'pdfr-printed', 'pdfr-says']);
test('everything the reader draws has a rule in its stylesheet: a part of it cannot be lost unseen', () => {
  const css = readFileSync('styles.css', 'utf8'), used = new Set<string>();
  for (const f of readdirSync('src/literature-reader')) for (const m of readFileSync(`src/literature-reader/${f}`, 'utf8').matchAll(/(?:cls: |createDiv\(|addClass\()['"`]([^'"`]*pdfr-[^'"`]*)['"`]/g)) for (const c of m[1].replace(/\$\{[^}]*\}?/g, ' ').split(/\s+/)) if (/^pdfr-[a-z-]*[a-z]$/.test(c)) used.add(c);
  assert.ok(used.size > 60); assert.deepEqual([...used].filter((c) => !BARE.has(c) && !new RegExp(`\\.${c}(?![a-z-])`).test(css)).sort(), []);
});
