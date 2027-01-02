/** Where in a note something new goes (design 4.6): after the block the cursor is in, never inside one. */
import type { Change } from './pdf-callout.ts';
import { behindCode, eolOf, fences, isBlank, linesOf, propertiesEnd, type Line } from './pdf-lines.ts';

export const HEADING = /^ {0,3}#{1,6}(\s|$)/;
/** A heading of the first level, the one your highlights are kept under, and a rule. */
export const TOP = /^ {0,3}#(\s|$)/, STORE = /^ {0,3}#\s+Highlights\s*#*\s*$/i, RULE = /^ {0,3}---+\s*$/;
export const ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;

/** Comments whose reference stands alone under code or a formula (`joined`): first and last line of each, with the lines directly above. `plain`: a line that can be part of a paragraph. */
export function overCode(lines: Line[], closed: [number, number][], plain: (i: number) => boolean): [number, number][] {
  return closed.flatMap(([a, b]): [number, number][] => {
    if (/^\s*>/.test(lines[a].text) || !/^\s*\[\[[^\][|]+\.(?:pdf|epub|tape)#[^\][]+\]\]\s*$/i.test(lines[b + 1]?.text ?? '')) return [];
    let from = a;
    for (;;) {
      const over = closed.find((c) => c[1] === from - 1);
      if (over) from = over[0]; else if (!ITEM.test(lines[from].text) && plain(from - 1)) from--; else return [[from, b + 1]];
    }
  });
}

/** `cursor` is null when you have not put it anywhere: then the end of your text. The new cursor stands below what was put in. */
export function insertAt(note: string, cursor: number | null, callout: string): { change: Change; cursor: number } {
  const lines = linesOf(note), eol = eolOf(note), props = propertiesEnd(lines), closed = fences(lines, props + 1);
  let at = cursor === null ? -1 : lines.findIndex((l) => cursor <= l.to || l === lines.at(-1));
  if (at <= props) at = -1;
  const placed = at >= 0;
  if (!placed) at = endOfText(lines, props, closed);
  const text = callout.replace(/\n/g, eol), empty = isBlank(lines[at]) && !closed.some(([a, b]) => at > a && at < b);
  const last = empty ? at : blockEnd(lines, at, closed);
  let above = last, below = last + 1;
  while (above >= 0 && isBlank(lines[above])) above--;
  while (below < lines.length && isBlank(lines[below])) below++;
  // One empty line above. Below: one, the one you can write on, and one before what follows. Those that are there count;
  // a heading needs none before it, so the two empty lines of BibLib's notes are enough as they are.
  const up = empty ? at - above : 0, next = lines[below], down = (next ? below : lines.length - 1) - last;
  const need = next && !placed ? 2 : !next ? 2 + Math.min(1, down) : down === 3 && HEADING.test(next.text) ? 3 : 4;
  const before = eol.repeat(above >= 0 ? Math.max(0, 2 - up) : 0), after = eol.repeat(Math.max(0, need - down));
  const from = empty ? lines[at].from : lines[last].to;
  return { change: { from, to: lines[last].to, insert: before + text + after }, cursor: from + (before + text).length + 2 * eol.length };
}

/** At your cursor, in the middle of a sentence too, with a space where one is missing, or below code that ends there. Null: you have put none in your text. */
export function insertIn(note: string, cursor: number | null, text: string): { change: Change; cursor: number } | null {
  const props = propertiesEnd(linesOf(note));
  if (cursor === null || (props >= 0 && cursor <= linesOf(note)[props].to)) return null;
  const before = behindCode(note, cursor) ? eolOf(note) : /[^\s([{“‘"'—–/]$/.test(note.slice(0, cursor)) ? ' ' : '', after = /^[\p{L}\p{N}[(“‘]/u.test(note.slice(cursor)) ? ' ' : '';
  return { change: { from: cursor, to: cursor, insert: before + text + after }, cursor: cursor + (before + text).length };
}

/** The last line of your text: above a rule with a first-level heading below it (# Flashcards, # References), and above your highlights. */
export function endOfText(lines: Line[], props: number, closed: [number, number][]): number {
  const free = (i: number): boolean => i > props && !closed.some(([a, b]) => i >= a && i <= b);
  const up = (i: number): number => { while (i > Math.max(0, props) && isBlank(lines[i])) i--; return i; };
  for (let i = props + 1; i < lines.length; i++) {
    if (!free(i) || !TOP.test(lines[i].text)) continue;
    const above = up(i - 1), rule = above > props && RULE.test(lines[above].text) && (above - 1 === props || isBlank(lines[above - 1]));
    if (rule) return up(above - 1);
    if (STORE.test(lines[i].text)) return Math.max(above, 0);
  }
  return up(lines.length - 1);
}

function blockEnd(lines: Line[], cursor: number, closed: [number, number][]): number {
  // A comment with code goes as far as its reference.
  const at = overCode(lines, closed, (i) => i > propertiesEnd(lines) && !isBlank(lines[i]) && !HEADING.test(lines[i].text)).find(([a, b]) => cursor >= a && cursor < b)?.[1] ?? cursor;
  const inside = (i: number): [number, number] | undefined => closed.find(([a, b]) => i >= a && i <= b);
  const c = inside(at);
  if (c) return c[1];
  if (HEADING.test(lines[at].text)) return at;
  let top = at;
  while (top > 0 && !isBlank(lines[top - 1]) && !HEADING.test(lines[top - 1].text) && !inside(top - 1)) top--;
  let list = ITEM.test(lines[top].text), i = at;
  // The cursor may stand in a later paragraph of a list item.
  for (let k = top - 1; !list && k > 0 && /^\s+\S/.test(lines[top].text) && (isBlank(lines[k]) || /^\s/.test(lines[k].text) || ITEM.test(lines[k].text)); k--) if (ITEM.test(lines[k].text)) list = true;
  for (;;) {
    const n = i + 1, f = inside(n);
    if (n >= lines.length || HEADING.test(lines[n].text)) return i;
    if (f) { if (!list && f[0] === n) return i; i = f[1]; continue; }
    if (!isBlank(lines[n])) { if (ITEM.test(lines[n].text)) list = true; i = n; continue; }
    let k = n;
    while (k < lines.length && isBlank(lines[k])) k++;
    if (!list || k >= lines.length || !(ITEM.test(lines[k].text) || /^\s+\S/.test(lines[k].text))) return i;
    i = k;
  }
}
