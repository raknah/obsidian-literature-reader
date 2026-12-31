// Literature Reader: the keys the reminder shows are the keys that work, on the page and with the pen.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { doc } from './adapter.ts';
import { agree, at, eventOf, names, seen, type Stage } from './key-check.ts';
import { reading, reset } from './literature-reader.ts';
import { partsOf } from '../src/core/keys.ts';

beforeEach(reset);
const TEXT = 'one two three four five';

/** As Obsidian does it: in the order they were registered; the first that has the key ends it, but for the one that hears every key and says nothing. */
function through(scope: any, k: string, target: unknown): void {
  const { mods, key } = partsOf(k), e = eventOf(k, target);
  for (const x of scope.keys) {
    if (x.key === null) { if (x.fn(e) === false) return; continue; }
    if (x.key.toLowerCase() === key.toLowerCase() && [...x.mods].sort().join() === [...mods].sort().join()) { x.fn(e); return; }
  }
}
async function stand(act: (r: any, v: any) => unknown = () => {}, more: any = {}): Promise<Stage & { r: any }> {
  doc.activeElement = null;
  const calls: unknown[] = [], said = (n: string) => (...x: any[]) => { calls.push([n, x.length]); };
  const r = await reading({ 1: TEXT }, { concept: said('concept'), undoMark: said('undo'), canUndo: () => true, refer: said('link'), source: said('source'), capture: said('mark'), ...more }), v = r.v;
  v.toClipboard = said('copied'); v.larger = said('size'); v.togglePanel = said('panel');
  // The columns of the stand-in PDF are not known, so what Z does to the page is only counted.
  const fit = v.fitColumn.bind(v); v.fitColumn = () => { calls.push('column'); if (v.zoom) fit(); };
  await act(r, v);
  const el = v.contentEl;
  return { r, keys: () => v.keys(), press: (k) => through(v.scope, k, at(el)), sees: () => JSON.stringify([seen(el), calls, !!v.pen, !!v.field, v.zoom]) };
}
const pick = (r: any) => { r.drag(r.at(1, 0), r.at(1, 10)); };

test('the page alone; with something to undo and without', async () => {
  assert.ok(names(await agree('the page', () => stand(), ['='])).includes('Undo'));
  const s = await stand(() => {}, { canUndo: () => false }); assert.ok(!names(s.keys()).includes('Undo'));
});
test('one column fitted: Escape gives the whole page back', async () => {
  assert.ok(names(await agree('a column', () => stand((_r, v) => { v.zoom = { page: 1, x0: 0.1, x1: 0.5 }; }), ['='])).includes('The whole page'));
});
test('another size: 0 gives the usual one back, and is shown only then; the options open: Escape closes them', async () => {
  assert.ok(names(await agree('another size', () => stand((_r, v) => { v.host.data.size = 1.2; v.usual = () => { v.contentEl.createDiv({ cls: 'usual' }); }; }), ['='])).includes('The usual size'));
  assert.ok(names(await agree('the options', () => stand((_r, v) => v.toggleOptions()), ['='])).includes('Close the options'));
});
test('the pen on a passage: its own keys; the page\'s go on working and are not repeated', async () => {
  const k = await agree('the pen', () => stand(pick), ['=', '+', '-', 'z', 'n', 't', 'a', 'Mod+f', 'Mod+z', '[', 'Mod+Enter']);
  assert.deepEqual([...names(k)].slice(0, 2), ['Idea, Important, Concept', 'Tag or comment']); assert.ok(names(k).includes('Copy the text')); assert.ok(names(k).includes('Close the pen'));
});
test('in the fields of the pen: what Enter, Tab and Escape do there', async () => {
  const tag = await stand((r, v) => { pick(r); v.press('Tab'); }); assert.equal(doc.activeElement.tag, 'input');
  assert.deepEqual([...names(tag.keys())], ['Add', 'To the comment', 'Back to the page']);
  const el = tag.r.v.contentEl; doc.activeElement.fire('keydown', eventOf('Tab', doc.activeElement)); assert.equal(doc.activeElement.tag, 'textarea');
  assert.deepEqual([...names(tag.keys())], ['Add', 'Bold', 'Italic', 'Web link', 'To the tags', 'Back to the page']);
  doc.activeElement.fire('keydown', eventOf('Shift+Tab', doc.activeElement)); assert.equal(doc.activeElement.tag, 'input');
  doc.activeElement.fire('keydown', eventOf('Escape', doc.activeElement)); assert.ok(names(tag.keys()).includes('Close the pen')); assert.ok(el.querySelector('.pdfr-pen'));
});
test('Cmd+B in a comment: the view lets the key through to the field, before a command of Obsidian\'s takes it', async () => {
  const s = await stand((r, v) => { pick(r); v.press('Tab'); }), v = s.r.v, held = () => v.scope.keys.filter((k: any) => ['B', 'I', 'K'].includes(k.key)).map((k: any) => k.fn(eventOf('Mod+b', doc.activeElement)));
  assert.deepEqual(held(), []); doc.activeElement.fire('keydown', eventOf('Tab', doc.activeElement)); assert.deepEqual(held(), [true, true, true]);
  const w = doc.activeElement; w.setRangeText = (t: string, a: number, b: number) => { w.value = w.value.slice(0, a) + t + w.value.slice(b); }; w.type('word'); w.setSelectionRange(0, 4); w.fire('keydown', eventOf('Mod+b', w)); assert.equal(w.value, '**word**');
  v.pen.close(); assert.deepEqual(held(), []);
});
test('the search field: next, the one before, closed', async () => {
  const s = await stand((_r, v) => v.find()); assert.deepEqual([...names(s.keys())], ['Next', 'The one before', 'Close']);
  doc.activeElement = null; assert.ok(names(s.keys()).includes('Close the search'));
});
test('Escape closes the list first, and the pen stays', async () => {
  const s = await stand((r, v) => { v.reminder.adopt(v.containerEl.createEl('button')); v.containerEl.root = true; pick(r); }), v = s.r.v;
  through(v.scope, '?', v.contentEl); assert.ok(v.reminder.open);
  through(v.scope, 'Escape', v.contentEl); assert.ok(!v.reminder.open); assert.ok(v.pen);
  through(v.scope, 'Escape', v.contentEl); assert.ok(!v.pen);
});
