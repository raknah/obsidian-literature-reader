import assert from 'node:assert/strict';
import test from 'node:test';
import { cutsOf } from '../src/core/m4a.ts';
import { bands, heightOf, pitchAt, ROWS, taken, topOf } from '../src/core/spectrum.ts';
import { filterAt, reach, shaped, SOUND, UNTOUCHED } from '../src/core/tape-sound.ts';

const RATE = 22050, tone = (...of: [number, number][]): Float32Array => Float32Array.from({ length: RATE * 2 }, (_, i) => of.reduce((s, [hz, a]) => s + a * Math.sin((2 * Math.PI * hz * i) / RATE), 0));
const rowOf = (hz: number): number => Math.floor(heightOf(hz, topOf(RATE)) * ROWS), near = (a: number, b: number, off: number, why = ''): void => assert.ok(Math.abs(a - b) <= off, `${why} ${a} is not ${b}`);

test('what the noise control takes is read pitch by pitch', () => {
  // A voice at 300 Hz, and a noise at 3 kHz that the cleaned channel has lost.
  const b = bands(tone([300, 0.3], [3000, 0.3]), tone([300, 0.3]), RATE), all = taken(b, 0, 1), half = taken(b, 0.5, 0.5), none = taken(b, 1, 0);
  near(all[rowOf(300)], 0, 0.1); assert.ok(all[rowOf(3000)] < -40, `${all[rowOf(3000)]}`);
  near(half[rowOf(300)], 0, 0.1, 'the voice is in both, so the two halves make it whole'); near(half[rowOf(3000)], -6.02, 0.1);
  assert.ok(none.every((v) => Math.abs(v) < 1e-6));
});
test('a silent stretch takes nothing and breaks nothing', () => { assert.ok(taken(bands(new Float32Array(RATE), new Float32Array(RATE), RATE), 0.2, 0.8).every((v) => v === 0)); });
test('places go back to pitches', () => { for (const hz of [50, 440, 8000]) near(pitchAt(heightOf(hz, 11000), 11000), hz, 0.01); });
test('the curve of a filter is that of the filter which is heard', () => {
  // Known by construction: a lift is whole at its middle, a shelf far below its corner, and a cut of this kind has its own Q in dB at its corner.
  near(filterAt('peaking', 2800, 0.8, 6, 2800, 48000), 6, 1e-6); near(filterAt('lowshelf', 200, 0, -5, 5, 48000), -5, 0.05); near(filterAt('lowshelf', 200, 0, -5, 200, 48000), -2.5, 1e-6);
  near(filterAt('highpass', 100, 1.3, 0, 100, 48000), 1.3, 1e-6); near(filterAt('lowpass', 6000, -2, 0, 6000, 48000), -2, 1e-6);
  near(filterAt('highpass', 100, 0, 0, 8000, 48000), 0, 0.01); assert.ok(filterAt('highpass', 100, 0, 0, 25, 48000) < -20);
});
test('the whole curve: flat as recorded, and each control where it works', () => {
  for (const hz of [60, 1000, 9000]) near(shaped(UNTOUCHED, hz), 0, 1e-9);
  const s = { ...UNTOUCHED, rumble: 120, hiss: 5000, hum: 50 as const, clarity: 6 };
  assert.ok(shaped(s, 40) < -20 && shaped(s, 10000) < -15 && shaped(s, 200) < -20, 'rumble, hiss, hum'); assert.ok(shaped(s, 2800) > 4);
  near(shaped({ ...UNTOUCHED, volume: 2 }, 1000), 6.02, 0.01);
});
test('a control that does nothing draws no line; the others say where they work', () => {
  assert.deepEqual(reach('rumble', SOUND), [80]);
  assert.deepEqual(reach('hiss', SOUND), []);
  assert.deepEqual(reach('hum', { ...SOUND, hum: 50 }), [50, 100, 150, 200, 250]);
  assert.deepEqual(reach('clarity', SOUND), [2800]);
  assert.deepEqual(reach('noise', SOUND), []);
});

// ---- a file, made here box by box ----
const u32 = (...v: number[]): number[] => v.flatMap((n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
const box = (name: string, ...body: number[][]): number[] => { const b = body.flat(); return [...u32(b.length + 8), ...[...name].map((c) => c.charCodeAt(0)), ...b]; };
function file(asc = [0x13, 0x90]): { bytes: Uint8Array; pieces: number[][] } {
  const pieces = [[1, 2, 3], [4, 5], [6], [7, 8, 9, 10], [11, 12]], free = box('free', [0, 0, 0]);
  const esds = box('esds', u32(0), [3, 0x80, 0x80, 0x80, 22, 0, 0, 0, 4, 0x80, 0x80, 0x80, 17, ...Array<number>(13).fill(0), 5, 2, ...asc]);
  const build = (at: number): number[] => box('moov', box('mvhd', u32(0)), box('trak', box('mdia', box('minf', box('stbl',
    box('stsd', u32(0, 1), box('mp4a', Array<number>(28).fill(0), esds)), box('stts', u32(0, 1, 5, 1024)),
    box('stsc', u32(0, 2, 1, 2, 1, 3, 1, 1)), box('stsz', u32(0, 0, 5, 3, 2, 1, 4, 2)), box('stco', u32(0, 3, at, at + 7, at + 14)))))));
  // Two pieces, two, one; between the chunks lies something else.
  const head = [...free, ...build(0)].length + 8, mdat = [...pieces[0], ...pieces[1], 0, 0, ...pieces[2], ...pieces[3], 0, 0, ...pieces[4]];
  return { bytes: Uint8Array.from([...free, ...build(head), ...box('mdat', mdat)]), pieces };
}
test('pieces are cut out of a file and each gets its head', async () => {
  const { bytes, pieces } = file(), cuts = await cutsOf(async (a, b) => bytes.subarray(a, b), bytes.length);
  assert.ok(cuts);
  assert.deepEqual([cuts.rate, cuts.channels, cuts.per, cuts.count], [22050, 2, 1024, 5]);
  const got = await cuts.cut(1, 9);
  let at = 0;
  for (const p of pieces.slice(1)) {
    assert.deepEqual([...got.subarray(at, at + 2)], [0xff, 0xf1]);
    assert.equal(((got[at + 3] & 3) << 11) | (got[at + 4] << 3) | (got[at + 5] >> 5), p.length + 7);
    assert.deepEqual([...got.subarray(at + 7, at + 7 + p.length)], p);
    at += p.length + 7;
  }
  assert.equal(at, got.length);
});
test('what is no such file, or AAC of another kind, is refused and not guessed', async () => {
  const other = file([0x2b, 0x90]).bytes, wav = Uint8Array.from([...'RIFF....WAVEfmt '].map((c) => c.charCodeAt(0)));
  assert.equal(await cutsOf(async (a, b) => other.subarray(a, b), other.length), null);
  assert.equal(await cutsOf(async (a, b) => wav.subarray(a, b), wav.length), null);
});
