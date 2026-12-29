// What a drawn page shows: where its ink is, how tall its letters are, which parts are photographs (design 4.4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inkOf, isDrawn, isPhoto, letterHeight, pictures } from '../src/core/pdf-ink.ts';
import { spread } from '../src/core/pdf-layout.ts';

const sheet = (w: number, h: number, v = 255) => new Uint8ClampedArray(w * h * 4).fill(v);
const paint = (d: Uint8ClampedArray, W: number, x: number, y: number, w: number, h: number, v: number): void => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) d.fill(v, (j * W + i) * 4, (j * W + i) * 4 + 3); };

test('ink: a cell with one dark point has ink; paper that is not quite white has none', () => {
  const d = sheet(720, 960); d.fill(235); paint(d, 720, 13, 7, 1, 1, 40);
  const ink = inkOf(d, 720, 960);
  assert.deepEqual([ink.cols, ink.rows, ink.ratio], [120, 160, 0.75]);
  assert.deepEqual([...ink.cells.keys()].filter((i) => ink.cells[i]), [1 * 120 + 2]);
  assert.equal(inkOf(sheet(1000, 500), 1000, 500).cells.length, 19200);
});

test('the height of small letters, from lines whose tall letters are fewer', () => {
  // Lines of a 20-pixel font: every second column is a small letter 9 high, every sixth a tall one 15 high.
  const W = 600, d = sheet(W, 400), lines = [];
  for (let l = 0; l < 6; l++) {
    const base = 40 + l * 50; lines.push({ x: 20, y: base, w: 500, h: 20 });
    for (let x = 20; x < 520; x += 2) paint(d, W, x, base - (x % 12 === 8 ? 15 : 9), 1, x % 12 === 8 ? 15 : 9, 0);
  }
  assert.ok(Math.abs(letterHeight(d, W, lines)! - 0.45) < 0.03, String(letterHeight(d, W, lines)));
  assert.equal(letterHeight(d, W, []), null);
  assert.equal(letterHeight(sheet(W, 400), W, lines), null);
});

const OPS = { save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5, paintImageXObject: 6, paintInlineImageXObject: 7, paintImageMaskXObject: 8 };
test('pictures: where the page puts them, inside forms and after a restore', () => {
  const view = [1, 0, 0, -1, 0, 800];
  const got = pictures([1, 3, 6, 2, 4, 6, 5, 3, 8, 6], [null, [100, 0, 0, 200, 50, 500], ['a', 10, 20], null, [[2, 0, 0, 2, 100, 100], null], ['b', 1, 1], null, [300, 0, 0, 80, 60, 40], ['m'], ['c', 3, 1]], OPS, view, 600, 800);
  const r = got.map((b) => [b.x * 600, b.y * 800, b.w * 600, b.h * 800].map(Math.round));
  assert.deepEqual(r, [[50, 100, 100, 200], [60, 680, 300, 80]]); // the 2 by 2 point one is a speck
});
test('a page that is one picture is a scan or a cover, which its darkness tells; strips of one are a scan', () => {
  const view = [1, 0, 0, -1, 0, 800], strip = (y: number) => [[600, 0, 0, 100, 0, y], ['s']];
  assert.deepEqual(pictures([3, 6], [[600, 0, 0, 800, 0, 0], ['a']], OPS, view, 600, 800), [{ x: 0, y: 0, w: 1, h: 1 }]);
  const scan = sheet(100, 100, 205), cover = sheet(100, 100, 90);
  paint(scan, 100, 20, 10, 60, 30, 20); paint(cover, 100, 20, 20, 60, 20, 255);
  assert.equal(isPhoto(scan, 100, 100, true), false); assert.equal(isPhoto(cover, 100, 100, true), true);
  const fns: number[] = [], args: unknown[] = [];
  for (let y = 0; y < 800; y += 100) { fns.push(1, 3, 6, 2); args.push(null, ...strip(y), null); }
  assert.deepEqual(pictures(fns, args, OPS, view, 600, 800), []);
});
test('a photograph fills its place to the edge; a drawing on white does not', () => {
  const photo = sheet(100, 80, 90), chart = sheet(100, 80);
  paint(chart, 100, 5, 5, 1, 70, 0); paint(chart, 100, 5, 75, 90, 1, 0);
  assert.equal(isPhoto(photo, 100, 80), true); assert.equal(isPhoto(chart, 100, 80), false);
});

test('pages below each other, each with its own size, all held', () => {
  assert.deepEqual(spread([{ h: 100 }, { h: 50 }, { h: 100 }], 10, 20), { tops: [10, 130, 200], total: 300 });
});
test('in a book: a chart on a tinted panel takes the paper, a photograph does not, nor a pale one full of grain', () => {
  const make = (at: (x: number, y: number) => number[]): Uint8ClampedArray => { const a = new Uint8ClampedArray(100 * 80 * 4); for (let y = 0; y < 80; y++) for (let x = 0; x < 100; x++) a.set([...at(x, y), 255], (y * 100 + x) * 4); return a; };
  assert.equal(isDrawn(make((x, y) => (x === y ? [0, 0, 0] : [225, 230, 245])), 100, 80), true);
  assert.equal(isDrawn(make(() => [60, 50, 40]), 100, 80), false);
  assert.equal(isDrawn(make((x, y) => [200 + (x * 7 + y * 13) % 40, 150 + (x * 11) % 30, 190]), 100, 80), false);
});
