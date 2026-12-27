// The top of a literature note: what the properties say, and how far you have read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { along, firstNames, isPdfHeading, passages, workOf } from '../src/core/pdf-head.ts';

const NOEL = {
  title: 'A common computational and neural anomaly across mouse models of autism', issued: { 'date-parts': [[2025, 7]] }, page: '1519-1532', 'container-title': 'Nature Neuroscience', year: 2025,
  author: [{ family: 'Noel', given: 'Jean-Paul' }, { family: 'Cristina Savin' }], 'author(s)': ['[[Jean-Paul Noel]]', '[[people/Savin|Cristina Savin]]'],
};
test('an article: journal, month and year, pages; authors lead to their notes', () => {
  assert.deepEqual(workOf(NOEL), { title: NOEL.title, authors: [{ name: 'Jean-Paul Noel', link: 'Jean-Paul Noel' }, { name: 'Cristina Savin', link: 'people/Savin' }], where: 'Nature Neuroscience, July 2025, pages 1519–1532' });
  assert.deepEqual(workOf({ ...NOEL, 'author(s)': null })!.authors, [{ name: 'Jean-Paul Noel' }, { name: 'Cristina Savin' }]);
  assert.equal(workOf({ ...NOEL, page: '130', year: '2025' })!.where, 'Nature Neuroscience, July 2025'); // the number of the article, not a page
});
test('a book: your year before the year of the edition, no month that belongs to another year', () => {
  const b = { title: 'Yoga: Immortality and Freedom', issued: { 'date-parts': [[2009, 3]] }, publisher: 'Princeton university press', year: 1936, 'author(s)': ['[[Mircea Eliade]]'], cover: 'files/books/Yoga.png' };
  assert.deepEqual(workOf(b), { title: b.title, authors: [{ name: 'Mircea Eliade', link: 'Mircea Eliade' }], where: '1936, Princeton university press', cover: 'files/books/Yoga.png' });
  assert.equal(workOf({ title: 'x', published: 2022, publisher: 'Cambridge' })!.where, '2022, Cambridge');
  assert.equal(workOf({ title: 'x', issued: '2024-05-01', 'container-title': 'J' })!.where, 'J, May 2024');
});
test('nothing without a title; odd properties do no harm', () => {
  assert.equal(workOf({}), null); assert.equal(workOf({ title: null, 'author(s)': null }), null); assert.equal(workOf({ title: '  ' }), null);
  assert.deepEqual(workOf({ title: 1984, author: 'Orwell', issued: { 'date-parts': [] }, cover: null, abstract: '<jats:p>In  short.</jats:p>', page: {} }), { title: '1984', authors: [{ name: 'Orwell' }], where: '', abstract: 'In short.' });
  assert.deepEqual(workOf({ title: 'x', author: [null, {}, { literal: 'WHO' }] })!.authors, [{ name: 'WHO' }]);
});
test('four names stand in full, of more the first three', () => {
  const n = (k: number) => Array.from({ length: k }, (_, i) => ({ name: String(i) }));
  assert.equal(firstNames(n(4)).shown.length, 4); assert.deepEqual([firstNames(n(6)).shown.length, firstNames(n(6)).more], [3, 3]);
});
test('marks on the line, in the order of the note; never past its end', () => {
  assert.deepEqual(along([1, 3], 4), [0.125, 0.625]); assert.deepEqual(along([1, 1, 1], 1), [0.25, 0.5, 0.75]); assert.deepEqual(along([9], 4), [1]);
});
test('words for the passages; the heading that is only the PDF', () => {
  assert.deepEqual([0, 1, 2].map(passages), ['No passages yet', '1 passage', '2 passages']);
  for (const l of ['# [[noel2025common.pdf|A Common Anomaly]]', '#  [[a b/c.PDF]] ']) assert.equal(isPdfHeading(l), true, l);
  for (const l of ['# [[note]]', '## [[a.pdf]]', '# My [[a.pdf|PDF]]', '# [[a.pdf]] and more', '# a.pdf']) assert.equal(isPdfHeading(l), false, l);
});
