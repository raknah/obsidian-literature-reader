// Literature Reader: the sound of a recording. Steps, words, what is kept, and what the nodes are told. How it sounds is measured in the harness, not here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changed, faster, HARMONICS, Loudness, nodesOf, notch, PRESETS, presetOf, says, type Sound, SOUND, soundOf, stepAt, STEPS, UNTOUCHED, withPreset } from '../src/core/tape-sound.ts';

const dials = Object.keys(STEPS) as (keyof typeof STEPS)[];

test('every default and every preset stands on a step, and says something', () => {
  for (const s of [SOUND, UNTOUCHED, ...PRESETS.map((p) => withPreset(SOUND, p))]) for (const k of dials) { assert.ok(STEPS[k].includes(s[k]), `${k} ${s[k]}`); assert.ok(says(k, s[k])); }
  for (const k of dials) for (const v of STEPS[k]) assert.doesNotMatch(says(k, v), /NaN|undefined|\.\d{3}/, `${k} ${v}`);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, 4);
});
test('a slider goes from nothing done to most, and a value from elsewhere finds its nearest step', () => {
  for (const k of dials) for (const [i, v] of STEPS[k].entries()) assert.equal(stepAt(k, v), i, `${k} ${v}`);
  assert.equal(STEPS.rumble[stepAt('rumble', 84)], 80); assert.equal(STEPS.hiss[stepAt('hiss', 99999)], 12000); assert.equal(STEPS.hiss[stepAt('hiss', 100)], 2500);
  // A little rumble taken away is not the same as none.
  assert.equal(STEPS.rumble[stepAt('rumble', 3)], 40); assert.equal(STEPS.rumble[stepAt('rumble', 0)], 0);
});
test('what is on the disk is made whole; only what differs is kept', () => {
  for (const bad of [undefined, null, 7, 'x', [], { noise: 'much', hum: 55, volume: NaN, speed: null, even: Infinity }]) assert.deepEqual(soundOf(bad), SOUND);
  const s = soundOf({ noise: 7, rumble: 9000, hiss: 1, hum: 50, clarity: -99, warmth: 99, even: -1, volume: 50, speed: 0, later: 1 });
  assert.deepEqual(s, { noise: 1, rumble: 300, hiss: 2500, hum: 50, clarity: -6, warmth: 6, even: 0, volume: 3, speed: 0.5 });
  assert.deepEqual(changed(SOUND), {}); assert.deepEqual(changed(soundOf({ speed: 1.5, noise: SOUND.noise })), { speed: 1.5 });
  assert.deepEqual(soundOf(changed(s)), s); assert.notEqual(soundOf({}), SOUND);
});
test('a preset leaves volume and speed alone, and is known again by its values', () => {
  const mine: Sound = { ...SOUND, volume: 2, speed: 1.5, hum: 60 };
  for (const p of PRESETS) { const s = withPreset(mine, p); assert.equal(s.volume, 2); assert.equal(s.speed, 1.5); assert.equal(presetOf(s), p); }
  assert.equal(presetOf(SOUND)?.id, 'voice'); assert.equal(presetOf(UNTOUCHED)?.id, 'recorded'); assert.equal(presetOf({ ...SOUND, clarity: 1 }), null);
});
test('speed goes by tenths, from wherever it stands, and ends at the ends', () => {
  assert.equal(faster(1, 1), 1.1); assert.equal(faster(1, -1), 0.9); assert.equal(faster(1.25, 1), 1.3); assert.equal(faster(1.25, -1), 1.2);
  assert.equal(faster(2.5, 1), 2.5); assert.equal(faster(0.5, -1), 0.5);
  let v = 0.5; for (let i = 0; i < 20; i++) { v = faster(v, 1); assert.equal(STEPS.speed[stepAt('speed', v)], v); } assert.equal(v, 2.5);
});
test('the voice is as loud wherever *Noise* and *Evenness* stand; the noise goes', () => {
  let last = 2;
  for (const noise of STEPS.noise) { const n = nodesOf({ ...SOUND, noise }); assert.ok(Math.abs(n.raw + n.clean - 1) < 1e-12); assert.ok(n.raw < last); last = n.raw; }
  for (const even of STEPS.even) { const n = nodesOf({ ...SOUND, even }); assert.ok(Math.abs(n.free + n.pressed - 1) < 1e-12); }
  assert.equal(nodesOf({ ...SOUND, noise: 0 }).raw, 1); assert.equal(nodesOf({ ...SOUND, noise: 1 }).raw, 0); assert.equal(nodesOf({ ...SOUND, noise: 0.5 }).raw, 0.25);
});
test('what is off stands where nothing is heard of it', () => {
  const n = nodesOf(UNTOUCHED);
  assert.ok(n.rumble < 10 && n.hiss >= 20000); assert.deepEqual([n.hum50, n.hum60, n.clarity, n.warmth, n.pressed, n.volume], [0, 0, 0, 0, 0, 1]);
  const fifty = nodesOf({ ...UNTOUCHED, hum: 50 }), sixty = nodesOf({ ...UNTOUCHED, hum: 60 });
  assert.ok(fifty.hum50 < -20 && !fifty.hum60 && sixty.hum60 < -20 && !sixty.hum50);
  for (const i of HARMONICS) assert.equal(notch(50, i).hz / notch(50, i).q, notch(50, 1).hz / notch(50, 1).q);
});
test('loudness: means of any stretch, the edge as wide as the noise that is left', () => {
  const raw = Uint8Array.from([90, 90, 230, 230, 90, 10]), clean = Uint8Array.from([0, 0, 220, 220, 0, 20]), l = new Loudness(raw, clean, 10);
  assert.equal(l.voice(0, 0.2), 0); assert.ok(l.heard(0, 0.2, 0) > 0.05); assert.equal(l.heard(0, 0.2, 1), 0);
  assert.ok(Math.abs(l.heard(0, 0.2, 0.5) - l.heard(0, 0.2, 0) / 2) < 1e-12);
  assert.ok(l.voice(0.2, 0.4) > 0.75 && l.voice(0.2, 0.4) <= 1);
  assert.ok(Math.abs(l.voice(0.1, 0.3) - l.voice(0.2, 0.3) / 2) < 1e-12);
  // Never an edge inside the ink, and nothing before the beginning or after the end.
  assert.equal(l.heard(0.5, 0.6, 0), l.voice(0.5, 0.6)); assert.equal(l.voice(-3, -1), 0); assert.equal(l.voice(5, 9), 0); assert.equal(l.voice(1, 1), 0);
});
test('seven hours are summed up once and then cost nothing', () => {
  const n = 252000, raw = new Uint8Array(n).fill(200), l = new Loudness(raw, raw, 10), from = performance.now();
  for (let i = 0; i < 20000; i++) l.heard(i, i + 20, 0.5);
  assert.ok(performance.now() - from < 200);
  assert.ok(Math.abs(l.voice(0, 25200) - l.voice(7, 8)) < 1e-9);
});
