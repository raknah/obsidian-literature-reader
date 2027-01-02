/** Your own words about a passage: plain text, never in a quotation, joined to it by the reference at their end (reading workflow, section 5). */
import { findCallouts, removeCallout, type Change, type IsPdf } from './pdf-callout.ts';
import { parseLink, type PdfLink } from './pdf-link.ts';
import { eolOf, fences, isBlank, joined, linesOf, oneBlock, propertiesEnd } from './pdf-lines.ts';
import { HEADING, ITEM, overCode } from './pdf-place.ts';

/** One paragraph with one reference: empty lines become line breaks, but not inside code. */
export const paragraph = (words: string, reference: string): string => joined(oneBlock(words.trim()), reference);

/** What a dictionary can be asked about in a selection: one word to three (DEFAULT), without the signs around them; '' if it is anything else. */
export function askable(selection: string): string {
  const s = selection.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
  return /^\p{L}[\p{L}\p{M}'’-]*(?: \p{L}[\p{L}\p{M}'’-]*){0,2}$/u.test(s) ? s : '';
}

/** A sentence that goes on from the page before, or on the next one, says so. */
export function cutOff(sentence: string): string {
  const s = sentence.replace(/\s+/g, ' ').trim();
  return `${/^\p{Ll}/u.test(s) ? '… ' : ''}${s}${/[.?!…:;]["'“”‘’)\]]*$/u.test(s) ? '' : ' …'}`;
}

/** A paragraph of yours with references to a PDF. `text`: without them. */
export interface Words { from: number; to: number; text: string; links: PdfLink[] }
const LINK = /\[\[([^\][]+?)\]\]/g;
const linksIn = (text: string): PdfLink[] => [...text.matchAll(LINK)].flatMap((m) => parseLink(m[1]) ?? []);

/** One item of a list, or lines without an empty one between them, wherever in the note you have put them. */
export function findWords(note: string, isPdf: IsPdf): Words[] {
  if (!/\.(?:pdf|epub|tape)#/i.test(note)) return [];
  const lines = linesOf(note), start = propertiesEnd(lines) + 1, out: Words[] = [], not = new Set<number>();
  const closed = fences(lines, start), code = new Set<number>();
  for (const [a, b] of closed) for (let i = a; i <= b; i++) { not.add(i); code.add(i); }
  const marks = findCallouts(note, () => true);
  lines.forEach((l, i) => { if (isBlank(l) || HEADING.test(l.text) || marks.some((m) => l.from >= m.from && l.to <= m.to)) not.add(i); });
  const over = overCode(lines, closed, (i) => i >= start && !not.has(i));
  for (let i = start; i < lines.length; i++) {
    if (not.has(i)) continue;
    let j = i;
    while (j + 1 < lines.length && !not.has(j + 1) && !ITEM.test(lines[j + 1].text)) j++;
    const first = over.find((o) => o[1] === i)?.[0] ?? i, from = lines[first].from, to = lines[j].to, links = linksIn(lines.slice(first, j + 1).filter((_, k) => !code.has(first + k)).map((l) => l.text).join('\n')).filter((l) => isPdf(l.path));
    // Words above the code that have a reference too: all of it is one.
    while (links.length && (out.at(-1)?.from ?? -1) >= from) out.pop();
    if (links.length) out.push({ from, to, links, text: lines.slice(first, j + 1).map((l, k) => (code.has(first + k) ? l.text : l.text.replace(ITEM, '').replace(LINK, (m, t: string) => (parseLink(t) ? '' : m)).replace(/[ \t]+/g, ' ').replace(/ (?=[,.;:!?)])/g, '').trim())).filter((s, k) => s || code.has(first + k)).join('\n') });
    i = j;
  }
  return out;
}
/** Your words as they were written, with one of the gaps around them; null if you have changed them or gone on in the same paragraph. */
export function removeWords(note: string, text: string): Change | null {
  const said = text.replace(/\n/g, eolOf(note)), from = note.lastIndexOf(said), to = from + said.length, lines = linesOf(note);
  const a = lines.findIndex((l) => l.from === from), b = lines.findIndex((l) => l.to === to), free = (i: number): boolean => !lines[i] || isBlank(lines[i]);
  return from >= 0 && a >= 0 && b >= 0 && free(a - 1) && free(b + 1) ? removeCallout(note, { from, to }) : null;
}
