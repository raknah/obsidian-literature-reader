/** A recording's words: passages, places and times, and the links that lead to them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { begins, between, clock, ordered, passageAt, passages, readTape, SECTION, sections, sentenceOf, SOUND, these, titleFrom, unclock, wordAt, wordNow, type Said } from '../src/core/tape.ts';
import { formatLink, isTape, keyFor, kindFor, parseLink, SOURCE } from '../src/core/pdf-link.ts';

/** Speech: `n` sentences of `len` words, half a second a word, `pause` after each sentence. */
const talk = (n: number, len: number, pause = 0.4, start = 0): Said[] => {
  const out: Said[] = [];
  let t = start;
  for (let s = 0; s < n; s++) for (let w = 0; w < len; w++) { const last = w === len - 1; out.push([Math.round(t * 100), Math.round((t + 0.45) * 100), `w${s}-${w}${last ? '.' : ''}`]); t += 0.5 + (last ? pause : 0); }
  return out;
};

test('every word is in exactly one passage, in order, and none is longer than allowed', () => {
  for (const words of [talk(60, 9), talk(3, 400, 0), talk(200, 2, 0.1), talk(1, 1), talk(5, 30, 6)]) {
    const all = passages(words);
    assert.equal(all[0].first, 0);
    assert.equal(all.at(-1)!.last, words.length);
    all.forEach((p, i) => { assert.ok(p.last > p.first); if (i) assert.equal(p.first, all[i - 1].last); assert.ok(p.to - p.from <= 25.01, `${p.to - p.from}`); });
  }
  assert.deepEqual(passages([]), []);
});
test('a passage ends with a sentence where there is one in reach', () => {
  const words = talk(60, 9), all = passages(words);
  for (const p of all) assert.match(words[p.last - 1][2], /\.$/);
  assert.ok(all.slice(0, -1).every((p) => p.to - p.from >= 10));
});
test('a long silence ends a passage, however short it is', () => {
  const a = talk(1, 6), b = talk(3, 9, 0.4, 20), all = passages([...a, ...b]);
  assert.equal(all[0].last, 6);
  assert.equal(all[1].from, 20);
});
test('a single word that lasts very long does not stop it', () => {
  const all = passages([[0, 9000, 'Om'], [9000, 9050, 'so.']]);
  assert.equal(all.length, 2);
});

test('sections are five minutes of the clock, and each passage is an item of the one it begins in', () => {
  const words = talk(400, 9), { parts, all } = sections(words, 2100);
  assert.equal(parts.length, 7);
  for (const p of all) { assert.equal(p.page, Math.floor(p.from / SECTION) + 1); assert.equal(parts[p.page - 1].items[p.item].str, p.text); }
  for (const s of parts) { let y = 0; for (const i of s.items) { assert.ok(i.y > y); y = i.y + i.str.length; } assert.ok(s.tall > y || !s.items.length); }
  // Silence at the end, or a length the file does not know: no word is left out.
  assert.equal(sections(words, 0).all.length, all.length);
  assert.equal(sections([], 610).parts.length, 3);
});
test('a letter gives its word, and a moment the word that is said', () => {
  const words = talk(4, 9), { all } = sections(words, 60), p = all[0];
  for (let i = p.first; i < p.last; i++) {
    const at = p.starts[i - p.first];
    assert.equal(p.text.slice(at, at + words[i][2].length), words[i][2]);
    assert.equal(wordAt(p, at), i); assert.equal(wordAt(p, at + 1), i);
    assert.equal(wordNow(words, p, words[i][0] / 100), i);
  }
  assert.equal(passageAt(all, -1), -1); assert.equal(passageAt(all, 0), 0); assert.equal(passageAt(all, 9999), all.length - 1);
  const s = sentenceOf(words, p, 12);
  assert.equal(p.text.slice(s.from, s.to), words.slice(9, 18).map((w) => w[2]).join(' '));
});
test('a stretch of time is whole words, also over the edge of a section', () => {
  const words = talk(100, 9, 0.4, 250), { all, parts } = sections(words, 800), got = between(words, all, 290, 312), said = got.map((s) => parts[s.page - 1].items.slice(s.range.from.item, s.range.to.item + 1).map((i, n, l) => i.str.slice(n ? 0 : s.range.from.offset, n === l.length - 1 ? s.range.to.offset : undefined)).join(' ')).join(' ');
  assert.deepEqual(got.map((s) => s.page), [1, 2]);
  assert.equal(said, words.filter((w) => (w[0] + w[1]) / 200 >= 290 && (w[0] + w[1]) / 200 <= 312).map((w) => w[2]).join(' '));
  assert.deepEqual(between(words, all, 0, 100), []);
  assert.deepEqual(between([], [], 0, 100), []);
  const two = these(all, 0, 1);
  assert.deepEqual(two[0].range.from, { item: 0, offset: 0 });
  assert.deepEqual(these(all, 5, 4), []);
});

test('the clock, there and back', () => {
  assert.equal(clock(0), '0:00'); assert.equal(clock(754), '12:34'); assert.equal(clock(3754.9), '1:02:34'); assert.equal(clock(-3), '0:00');
  for (const s of [0, 59, 60, 754, 3599, 3600, 3754]) assert.equal(unclock(clock(s)), s);
  assert.equal(unclock('90'), 5400); assert.equal(unclock('x'), null); assert.equal(unclock('1:75'), null);
});
test('a file that is not one is refused, and what is missing in one is made good', () => {
  assert.throws(() => readTape('{}')); assert.throws(() => readTape('no')); assert.throws(() => readTape('null'));
  const t = readTape(JSON.stringify({ v: 1, words: [[0, 50, 'a'], [1], 'x', [60, 90, ' '], [100, 150, 'b']] }));
  assert.equal(t.words.length, 2); assert.equal(t.seconds, 1.5); assert.equal(t.rate, 10);
  const w = readTape(ordered('a.WAV', { path: '/x/a.WAV', language: 'en-US', terms: 'wick' }));
  assert.deepEqual(w.order, { path: '/x/a.WAV', language: 'en-US', terms: 'wick' }); assert.deepEqual(w.words, []);
});
test('links to a recording are counted like those to a book, and those of books stay as they are', () => {
  const l = { path: 'rec.tape', page: 3, range: { from: { item: 4, offset: 0 }, to: { item: 6, offset: 31 } }, color: 'idea' }, s = formatLink(l);
  assert.equal(s, 'rec.tape#section=3&selection=4,0,6,31&color=idea');
  assert.deepEqual(parseLink(s), parseLink(formatLink(parseLink(s)!)));
  assert.match(formatLink({ ...l, path: 'a.pdf' }), /#page=3/);
  assert.ok(isTape('A.TAPE') && SOURCE.test('x.tape') && !isTape('a.pdf'));
  assert.deepEqual(['a.pdf', 'a.epub', 'a.tape'].map(keyFor), ['pdf', 'epub', 'tape']); assert.equal(kindFor('a.tape'), 'Recording');
});
test('names', () => {
  assert.equal(titleFrom('winter-lamps-1.WAV'), 'Winter lamps 1');
  assert.ok(SOUND.test('a.WAV') && SOUND.test('b.m4a') && !SOUND.test('c.pdf') && !SOUND.test('d.tape'));
  assert.equal(begins('one two three four', 9), 'one two…'.slice(0, 8)); assert.equal(begins('short'), 'short');
});
test('no passage goes over the place where another file begins', () => {
  const words = talk(60, 9), at = words[100][0] / 100, plain = passages(words), cut = passages(words, [at]);
  assert.ok(!plain.some((p) => p.first === 100)); assert.ok(cut.some((p) => p.first === 100)); assert.equal(cut.at(-1)!.last, words.length); assert.deepEqual(passages(words, [0]), plain);
  for (let i = 1; i < cut.length; i++) assert.equal(cut[i].first, cut[i - 1].last);
});
