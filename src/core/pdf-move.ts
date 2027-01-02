/** Your comments into another note, and the quotation above a comment. Everything here gives changes; nothing is written. */
import { findPassages, type Change } from './pdf-callout.ts';
import { parseLink, samePlace, type PdfLink } from './pdf-link.ts';
import { eolOf, fences, isBlank, joined, linesOf, propertiesEnd, type Line } from './pdf-lines.ts';
import { HEADING, ITEM, overCode } from './pdf-place.ts';

const LINK = /\[\[([^\][]+?)\]\]/g;
/** A page number at the end of a comment: `label` is what it says, `link` the passage. */
export interface Ref { from: number; to: number; link: PdfLink; label: string }
/** Those that name a passage: a page alone has no words to quote. */
export const refsIn = (text: string, at = 0): Ref[] => [...text.matchAll(LINK)].flatMap((m) => {
  const link = parseLink(m[1]), label = m[1].split('|')[1]?.trim();
  return link && (link.range || link.rect) && label && label !== '↗' ? [{ from: at + m.index, to: at + m.index + m[0].length, link, label }] : [];
});

/** First and last line of the paragraph or list item a line is in, with code its reference stands under; null for an empty line, a heading, the properties or code. */
function block(lines: Line[], i: number): [number, number] | null {
  const props = propertiesEnd(lines), closed = fences(lines, props + 1), out = (k: number): boolean => k <= props || !lines[k] || isBlank(lines[k]) || HEADING.test(lines[k].text) || closed.some(([a, b]) => k >= a && k <= b);
  const [a0, b0] = overCode(lines, closed, (k) => !out(k)).find((o) => i >= o[0] && i <= o[1]) ?? [i, i];
  if (a0 === b0 && out(i)) return null;
  let a = a0, b = b0;
  while (a0 === b0 && !ITEM.test(lines[a].text) && !out(a - 1)) a--;
  while (!out(b + 1) && !ITEM.test(lines[b + 1].text)) b++;
  return [a, b];
}
const lineAt = (lines: Line[], at: number): number => { const i = lines.findIndex((l) => at <= l.to); return i < 0 ? lines.length - 1 : i; };

/** What you marked, or the paragraph at your cursor. `text` goes to the other note; `from` and `to` are what may leave this one. */
export function take(note: string, a: number, b: number): { from: number; to: number; text: string } | null {
  const lines = linesOf(note), props = propertiesEnd(lines), top = props < 0 ? 0 : lines[props].to;
  let from = Math.max(top, Math.min(a, b)), to = Math.max(top, a, b);
  if (a === b) {
    const own = a > top || props < 0 ? block(lines, lineAt(lines, a)) : null;
    return own && { from: lines[own[0]].from, to: lines[own[1]].to, text: note.slice(lines[own[0]].from, lines[own[1]].to) };
  }
  for (const m of note.matchAll(LINK)) { const x = m.index, y = x + m[0].length; if (x < from && y > from) from = x; if (x < to && y > to) to = y; }
  while (from < to && /\s/.test(note[from])) from++;
  while (to > from && /\s/.test(note[to - 1])) to--;
  if (from === to) return null;
  const end = block(lines, lineAt(lines, to)), rest = end ? note.slice(to, lines[end[1]].to) : '', refs = refsIn(rest);
  // Only the page number was left out: it belongs to the comment.
  if (refs.length && !rest.replace(LINK, '').replace(/[\s.,;]/g, '')) return { from, to: to + rest.length, text: note.slice(from, to + rest.length) };
  const text = note.slice(from, to);
  return { from, to, text: refs.length && !refsIn(text.slice(text.lastIndexOf('\n') + 1)).length ? joined(text, rest.slice(refs[0].from, refs[0].to)) : text };
}

/** The number at the cursor, or the last one of its paragraph. */
export function refAt(note: string, at: number): Ref | null {
  const lines = linesOf(note), b = block(lines, lineAt(lines, at)), all = b ? refsIn(note.slice(lines[b[0]].from, lines[b[1]].to), lines[b[0]].from) : [];
  return all.find((r) => at >= r.from && at <= r.to) ?? all.at(-1) ?? null;
}

/** The quotation above the paragraph with the number at `at`; in a list above the whole item. Null: it stands there already. */
export function above(note: string, at: number, callout: string, link: PdfLink): Change | null {
  const lines = linesOf(note), eol = eolOf(note), i = lineAt(lines, at), own = block(lines, i);
  let a = own ? own[0] : i;
  while (/^\s/.test(lines[a].text) && a > 0 && !isBlank(lines[a - 1]) && !HEADING.test(lines[a - 1].text)) a--;
  const marks = findPassages(note);
  for (let k = a - 1; k >= 0; k--) {
    if (isBlank(lines[k])) continue;
    if (marks.some((m) => lines[k].from >= m.from && lines[k].to <= m.to && m.links.some((l) => samePlace(l, link)))) return null;
    // More comments on the same passage may stand between.
    const b = block(lines, k);
    if (!b || !refsIn(note.slice(lines[b[0]].from, lines[b[1]].to)).some((r) => samePlace(r.link, link))) break;
    k = b[0];
  }
  return { from: lines[a].from, to: lines[a].from, insert: (a > 0 && !isBlank(lines[a - 1]) ? eol : '') + callout.replace(/\n/g, eol) + eol + eol };
}

/** Links that lead to the same places from another note; `to` gives the path there. Code is left alone. */
export const relink = (text: string, to: (path: string) => string): string =>
  text.replace(/(`+)[\s\S]*?\1|\[\[([^\][|#]+)/g, (m, _code: string | undefined, path: string | undefined) => (path === undefined ? m : `[[${to(path)}`));

/** The second-level heading a place stands under. */
export function chapterOver(note: string, at: number): string | null {
  const lines = linesOf(note), props = propertiesEnd(lines), closed = fences(lines, props + 1);
  for (let i = lineAt(lines, at); i > props; i--) {
    const m = closed.some(([a, b]) => i >= a && i <= b) ? null : /^ {0,3}##\s+(.*?)(?:\s+#+)?\s*$/.exec(lines[i].text);
    if (m) return m[1].replace(LINK, (_, l: string) => l.split('|')[1] ?? l.split('#')[0].split('/').pop()!).trim() || null;
  }
  return null;
}

/** A quotation as it is shown, or its lines as they stand in a note: without the tags, the line of related notes and the block's name that you put at its end. */
export function plainEnd(quote: string): string {
  for (let s = quote.trimEnd(); ;) {
    const next = s.replace(/(?:^|\s)#(?=[\p{L}\p{N}_/-]*[^\p{N}\s#.])[\p{L}\p{M}\p{N}_/-]+[.,;]?$/u, '').replace(/(?:^|\n)[ \t>]*related:(?:[\s,|·]*\[\[[^\][]+\]\])+[\s,|.]*$/i, '').replace(/ \^[\w-]+$/, '').replace(/(?:\n[ \t>]*)+$/, '').trimEnd();
    if (next === s) return s;
    s = next;
  }
}
