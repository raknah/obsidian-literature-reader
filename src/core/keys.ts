/**
 * The shortcuts a view has at this moment, as the keyboard reminder shows them. A key is written the way
 * Obsidian writes one: *Mod+Enter*, *Shift+Mod+ArrowUp*, *a*. Something done with the mouse begins with `~`: *~click*,
 * *~Mod+click*. *1..4* is every digit from one to the other. The views handle their keys themselves; tests/keys-*.test.ts
 * press every key in every state, so that what is shown and what works cannot drift apart.
 */
export type Row = readonly [what: string, ...keys: string[]];
/** Groups of rows; an empty group is left out. */
export type Keys = readonly (readonly Row[])[];

const MAC: Record<string, string> = { Mod: '⌘', Meta: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧' };
const PC: Record<string, string> = { Mod: 'Ctrl', Meta: 'Win' };
const ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod', 'Meta'];
const NAMES: Record<string, string> = { Enter: '↵', Tab: '⇥', Escape: 'Esc', Backspace: '⌫', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ' ': 'Space', '-': '−' };

/** A drawn key; `word`: something between keys, or a mouse gesture, that is no key. */
export interface Cap { text: string; word?: true }

/** *Shift+Mod+Enter* in its parts. The key itself may be a plus. */
export function partsOf(key: string): { mods: string[]; key: string } {
  const m = /^((?:(?:Mod|Meta|Ctrl|Alt|Shift)\+)*)([\s\S]+)$/.exec(key)!;
  return { mods: m[1].split('+').filter(Boolean), key: m[2] };
}
const nameOf = (k: string): string => NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k);
/** The modifiers in the order the Mac writes them. */
const held = (mods: readonly string[], mac: boolean): string[] => ORDER.filter((x) => mods.includes(x)).map((x) => (mac ? MAC[x] : PC[x] ?? x));

/** What is drawn for one key: on a Mac its signs, a thin space apart; elsewhere the words. */
export function caps(key: string, mac: boolean): Cap[] {
  const mouse = key.startsWith('~'), { mods, key: k } = partsOf(mouse ? key.slice(1) : key), before = held(mods, mac), sep = mac ? '\u2009' : '+';
  if (mouse) return [...(before.length ? [{ text: before.join(sep) }] : []), { text: k, word: true as const }];
  const range = /^(\d)\.\.(\d)$/.exec(k);
  if (range) return [{ text: [...before, range[1]].join(sep) }, { text: 'to', word: true }, { text: range[2] }];
  return [{ text: [...before, nameOf(k)].join(sep) }];
}

/** Every single key a row stands for, without what is done with the mouse. */
export const pressed = (row: Row): string[] => row.slice(1).filter((k) => !k.startsWith('~')).flatMap((k) => {
  const { mods, key } = partsOf(k), range = /^(\d)\.\.(\d)$/.exec(key), head = mods.map((m) => `${m}+`).join('');
  if (!range) return [k];
  return Array.from({ length: Number(range[2]) - Number(range[1]) + 1 }, (_, i) => `${head}${Number(range[1]) + i}`);
});

/** Rows without a key and groups without a row are left out. */
export const shownKeys = (keys: Keys): Row[][] => keys.map((g) => g.filter((r) => r.length > 1)).filter((g) => g.length > 0);
