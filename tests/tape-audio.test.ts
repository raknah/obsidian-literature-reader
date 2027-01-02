// Literature Reader: the player of a recording, with a stand-in for the browser's. That a screen that is off gives no pictures is how browsers are, and is not proved here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapter, page } from './adapter.ts';

const { TapeAudio } = adapter<any>('src/literature-reader/tape-audio.ts'), { Deck } = adapter<any>('src/literature-reader/deck.ts');
function player() {
  const on: Record<string, (() => void)[]> = {}, fire = (t: string): void => { for (const f of on[t] ?? []) f(); };
  const el: any = { paused: true, ended: false, currentTime: 0, duration: 9000, readyState: 4, src: 'blob:x', addEventListener: (t: string, f: () => void) => (on[t] ??= []).push(f), removeEventListener() {}, removeAttribute() {}, load() {}, pause() { if (!el.paused) { el.paused = true; fire('pause'); } } };
  let frames: (() => void)[] = [];
  const win: any = { requestAnimationFrame: (f: () => void) => frames.push(f), cancelAnimationFrame: () => { frames = []; }, navigator: {}, setTimeout, clearTimeout }, d: any = { createElement: () => el, addEventListener() {}, removeEventListener() {}, defaultView: win }; el.ownerDocument = d;
  const a = new TapeAudio(undefined, d), told: number[] = []; a.onTime = (t: number) => { told.push(t); };
  return { a, el, told, fire, begin: () => { el.paused = false; fire('play'); }, frame: () => frames.shift()?.() };
}

test('in a window nobody sees the time is told all the same; while pictures come nothing is told twice', async (t) => {
  const p = player(); t.after(() => p.a.drop()); p.begin(); p.el.currentTime = 1; p.frame(); p.fire('timeupdate'); assert.deepEqual(p.told, [1]);
  await new Promise((r) => setTimeout(r, 230)); for (const at of [60, 61]) { p.el.currentTime = at; p.fire('timeupdate'); } assert.deepEqual(p.told, [1, 60, 61]);
  p.el.currentTime = 62; p.frame(); p.fire('timeupdate'); assert.deepEqual(p.told, [1, 60, 61, 62]);
  p.a.pause(); const n = p.told.length; await new Promise((r) => setTimeout(r, 230)); p.fire('timeupdate'); assert.equal(p.told.length, n);
});
test('one recording begins: the other one stops', (t) => {
  const a = player(), b = player(), is: boolean[] = []; t.after(() => { a.a.drop(); b.a.drop(); }); a.a.onState = (on: boolean) => is.push(on);
  a.begin(); b.begin(); assert.deepEqual([a.a.playing, b.a.playing], [false, true]); assert.deepEqual(is, [true, false]); a.begin(); assert.deepEqual([a.a.playing, b.a.playing], [true, false]);
});
test('the deck goes: what it had open and what listens for it goes too', () => {
  let shut = 0; const d = Object.create(Deck.prototype); d.ends = []; d.o = { audio: { compare() {} } }; d.el = page(); d.size = { minute: { w: 1 } }; d.curve = null; d.shut = () => { shut++; };
  d.drop(); d.drop(); assert.equal(shut, 1);
});
