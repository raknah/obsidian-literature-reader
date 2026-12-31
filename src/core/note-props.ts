/** A property that holds links, read and changed in the text of a note. Nothing else in the note changes by a byte, and what cannot be read for certain is not touched. */
import type { Change } from './pdf-callout.ts';
import { eolOf, linesOf, propertiesEnd } from './pdf-lines.ts';

/** A value as it stands in the text, and what it says. */
interface Value { from: number; to: number; text: string }
/** `after`: where the colon ends; `end`: where the last line of the property ends. `comment`: what you wrote behind the value. */
interface Held { how: 'empty' | 'one' | 'row' | 'list'; after: number; end: number; comment: string; values: Value[]; /** Of a list: what stands before each value, `  - `. */ dash?: string }
/** A property written in a way this does not read: a text over several lines, a map, or no YAML at all. */
export class Unclear extends Error { constructor(key: string) { super(`The property ${key} could not be read.`); } }

const KEY = /^(?![\s#-])("?)('?)(.+?)\2\1:(?=\s|$)/, NOTHING = /^(?:null|Null|NULL|~)?$/, COMMENT = /^\s*(?:#.*)?$/;
/** One value: in quotes, a link without them, or plain words up to `stop`. Null: something else begins here. */
function valueAt(t: string, at: number, stop: RegExp): Value | null {
  const s = t.slice(at), q = /^"(?:[^"\\\n]|\\.)*"/.exec(s) ?? /^'(?:[^'\n]|'')*'/.exec(s) ?? /^\[\[[^\][\n]+\]\]/.exec(s);
  if (q) return { from: at, to: at + q[0].length, text: s[0] === '"' ? unquoted(q[0]) : s[0] === "'" ? q[0].slice(1, -1).replace(/''/g, "'") : q[0] };
  if (/^["'[\]{}|>&*!%@`,#]/.test(s)) return null;
  const text = s.slice(0, stop.exec(s)?.index ?? s.length).trimEnd();
  return { from: at, to: at + text.length, text: NOTHING.test(text) ? '' : text };
}
const unquoted = (s: string): string => { try { return String(JSON.parse(s)); } catch { return s.slice(1, -1); } };

/** Null: there is no such property. */
function held(t: string, key: string): Held | null {
  const lines = linesOf(t), end = propertiesEnd(lines), i = lines.findIndex((l, n) => n > 0 && n < end && KEY.exec(l.text)?.[3].toLowerCase() === key);
  if (i < 0) return null;
  const after = lines[i].from + KEY.exec(lines[i].text)![0].length, no = (): never => { throw new Unclear(key); };
  let next = i + 1;
  while (next < end && /^(?:\s|[#\]]|-(?:\s|$)|$)/.test(lines[next].text)) next++;
  const more = lines.slice(i + 1, next).filter((l) => !COMMENT.test(l.text)), last = more.at(-1) ?? lines[i], rest = t.slice(after, lines[i].to), from = after + /^\s*/.exec(rest)![0].length;
  const alone = (to: number): string => { const c = t.slice(to, last.to); return COMMENT.test(c) && (!c.trim() || /^\s/.test(c)) ? c.trim() : no(); };
  if (COMMENT.test(rest)) {
    const base = { after, end: last.to, comment: rest.trim() };
    if (!more.length) return { ...base, how: 'empty', values: [] };
    const dash = /^(\s*)-(?:\s+|$)/.exec(more[0].text) ?? no(), values: Value[] = [];
    for (const l of more) {
      const m = /^(\s*)-(?:\s+|$)/.exec(l.text);
      if (m?.[1] === dash[1]) { const at = l.from + m[0].length, text = t.slice(at, l.to); values.push(valueAt(t.slice(0, l.to), at, /\s#/) ?? { from: at, to: l.to, text }); }
      // The value goes on in this line.
      else if (/^\s*/.exec(l.text)![0].length > dash[1].length) { const v = values.at(-1)!; v.to = l.to; v.text += ` ${l.text.trim()}`; } else no();
    }
    return { ...base, how: 'list', values, dash: `${dash[1]}-${/^\s*-(\s+)\S/.exec(more[0].text)?.[1] ?? ' '}` };
  }
  if (t[from] === '[' && !/^\[\[[^\][]+\]\]/.test(t.slice(from))) {
    const values: Value[] = [], skip = (at: number): number => at + /^\s*/.exec(t.slice(at, last.to))![0].length;
    let at = skip(from + 1);
    while (t[at] !== ']') {
      const v = (at < last.to && valueAt(t.slice(0, last.to), at, /[,\]\n]|\s#/)) || no();
      values.push(v); at = skip(v.to);
      if (t[at] === ',') at = skip(at + 1); else if (t[at] !== ']') no();
    }
    return { how: values.length ? 'row' : 'empty', after, end: last.to, comment: alone(at + 1), values };
  }
  const v = valueAt(t.slice(0, lines[i].to), from, /\s#/) ?? no();
  return { how: v.text ? 'one' : 'empty', after, end: last.to, comment: alone(v.to), values: v.text ? [v] : [] };
}

/** A mark for programs that may stand at the very beginning of a file. */
const plain = (note: string): { t: string; by: number } => (note.startsWith('\uFEFF') ? { t: note.slice(1), by: 1 } : { t: note, by: 0 });
const moved = (c: Change, by: number): Change => ({ ...c, from: c.from + by, to: c.to + by });

/** What a property says; null if it cannot be read. */
export function saysOf(note: string, key: string): string[] | null { try { return (held(plain(note).t, key)?.values ?? []).map((v) => v.text).filter(Boolean); } catch { return null; } }
/** Where the links in a text lead: without the place in the note and the words shown. */
export const targetsIn = (s: string): string[] => [...s.matchAll(/\[\[([^\][]+)\]\]/g)].map((m) => targetOf(m[1])).filter(Boolean);
export const targetOf = (link: string): string => link.split('|')[0].split('#')[0].replace(/\\$/, '').trim();

/** Links that come last in a list, those that are not there yet. `is`: whether a link that is there leads to the same note. Null: all are there. Throws `Unclear`. */
export function addLinks(note: string, key: string, links: { link: string; is(there: string): boolean }[]): Change | null {
  const { t, by } = plain(note), eol = eolOf(t), h = held(t, key), there = (h?.values ?? []).flatMap((v) => targetsIn(v.text)), add = links.filter((l) => !there.some((x) => l.is(x))).map((l) => JSON.stringify(`[[${l.link}]]`));
  if (!add.length) return null;
  const items = (all: string[], dash = '  - '): string => all.map((x) => eol + dash + x).join(''), put = (from: number, to: number, insert: string): Change => moved({ from, to, insert }, by);
  if (!h) {
    const lines = linesOf(t), end = propertiesEnd(lines), text = `${key}:${items(add)}${eol}`;
    return end < 0 ? put(0, 0, `---${eol}${text}---${eol}`) : put(lines[end].from, lines[end].from, text);
  }
  const last = h.values.at(-1), as = (v: Value): string => (t[v.from] === '[' ? JSON.stringify(v.text) : t.slice(v.from, v.to));
  if (h.how === 'row') return put(last!.to, last!.to, `, ${add.join(', ')}`);
  // A dash with nothing behind it waits for a value.
  if (h.how === 'list' && last!.from === h.end && !last!.text) { const line = t.lastIndexOf('\n', h.end - 1) + 1; return put(line, h.end, items(add, h.dash).slice(eol.length)); }
  if (h.how === 'list') return put(h.end, h.end, items(add, h.dash));
  return put(h.after, h.end, (h.comment && ` ${h.comment}`) + items([...h.values.map(as), ...add]));
}
/** A property that is exactly one link, and leads where `is` says, leads to `to` instead. Null: it is anything else. */
export function moveLink(note: string, key: string, is: (there: string) => boolean, to: string): Change | null {
  const { t, by } = plain(note);
  let h: Held | null = null;
  try { h = held(t, key); } catch { return null; }
  const v = h?.values[0], one = h?.values.length === 1 && /^\[\[([^\][]+)\]\]$/.exec(v!.text.trim());
  return one && is(targetOf(one[1])) ? moved({ from: v!.from, to: v!.to, insert: JSON.stringify(`[[${to}]]`) }, by) : null;
}
