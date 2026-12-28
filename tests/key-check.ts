// What the keyboard reminder shows against what the keys do. Every key is pressed in a state: one that is shown
// must change something, one that is not shown must change nothing, but for the few that a test names as a second way.
import assert from 'node:assert/strict';
import { doc, type El } from './adapter.ts';
import { partsOf, pressed, shownKeys, type Keys } from '../src/core/keys.ts';

export interface Stage { keys(): Keys; press(e: any): unknown; /** All you could notice, as text. */ sees(): string }

const PLAIN = ['Enter', ' ', 'Tab', 'Escape', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const ONE = [...'abcdefghijklmnopqrstuvwxyz1234567890[+=-.'];
/** `?` and Cmd+/ are the reminder's own (tests/keys-reminder.test.ts). */
export const EVERY: string[] = ['', 'Shift+', 'Mod+', 'Shift+Mod+'].flatMap((m) => [...PLAIN, ...(m === 'Shift+' ? [] : ONE)].map((k) => m + k));

export function eventOf(name: string, target: unknown): any {
  const { mods, key } = partsOf(name), up = mods.includes('Shift');
  const e: any = { key: up && key.length === 1 ? key.toUpperCase() : key, code: /^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key === ' ' ? 'Space' : key, metaKey: mods.includes('Mod'), ctrlKey: false, altKey: false, shiftKey: up, repeat: false, isComposing: false, target, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; }, stopPropagation() {} };
  return e;
}
/** Where a key arrives: the field you write in, else the page. */
export const at = (el: El): El => (doc.activeElement && el.contains(doc.activeElement) ? doc.activeElement : el);
/** Everything on a page: words, classes, names, what is written in its fields and where the cursor is. */
export const seen = (el: El): string => el.all().filter((e) => !e.closest('.csrs-keyspot, .csrs-keylist')).map((e) => [e.tag, e.cls.replace(/ is-(?:new|opening)\b/g, '') /* how it fades in */, e.text, e.value, e.attrs['aria-label'] ?? '', e.disabled ? 'off' : '', e === doc.activeElement ? 'here' : ''].join(',')).join('\n');

export const wait = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms));
export async function agree(name: string, make: () => Promise<Stage>, second: string[] = [], ticks = 6, /** Shown, and done by the field you write in: undoing what you typed. */ field: string[] = []): Promise<Keys> {
  const settle = async (): Promise<void> => { for (let i = 0; i < ticks; i++) await wait(1); };
  let s = await make(); await settle();
  const keys = s.keys(), shown = new Set(shownKeys(keys).flat().flatMap(pressed)), wrong: string[] = [];
  const all = [...new Set([...EVERY, ...shown])];
  // Shift held by mistake with a key that is shown: it may do what the key does.
  const slip = (x: string): boolean => x.startsWith('Shift+') && (shown.has(x.slice(6)) || second.includes(x.slice(6)));
  for (const k of all.filter((x) => !shown.has(x) && !second.includes(x) && !slip(x))) {
    const was = s.sees(); await s.press(k); await wait(0);
    if (s.sees() !== was) { wrong.push(`${k} works and is not shown`); s = await make(); await settle(); }
  }
  const was = s.sees(); await settle();
  if (s.sees() !== was) wrong.push('one of the keys that are not shown did something later');
  for (const k of [...shown, ...second]) {
    s = await make(); await settle();
    const before = s.sees(); await s.press(k); await settle();
    if (s.sees() === before && !field.includes(k)) wrong.push(shown.has(k) ? `${k} is shown and does nothing` : `${k} is no second way any more`);
  }
  assert.deepEqual(wrong, [], name);
  return keys;
}
export const names = (keys: Keys): string[] => shownKeys(keys).flat().map((r) => r[0]);
