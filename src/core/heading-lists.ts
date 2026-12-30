/**
 * Lists of linked headings: what each line of a note is in one. A linked heading with nothing under it is an entry of a list and not a
 * section; so is one that comes straight after another, also past the title of the next group.
 * The theme says the same in CSS alone (tools/contents-css.ts); here it is read from the text, so it holds for lines that are not on the page yet.
 */
import { isPdfHeading } from './pdf-head.ts';

/** The class of each part. An entry of level 3 has the first two, one of level 4 and below the first three. */
export const LOOK = { entry: 'pdfr-entry', third: 'pdfr-entry-3', fourth: 'pdfr-entry-4', group: 'pdfr-entry-group', gap: 'pdfr-entry-gap' } as const;
export const FILE = 'pdfr-file';

interface Line { at: number; level: number; linked: boolean; file: boolean; kind: 'heading' | 'empty' | 'rule' | 'text' }
const NOTHING: Line = { at: -1, level: 0, linked: false, file: false, kind: 'rule' };
const LINK = /\[\[[^\]\n]+\]\]|\[[^\]\n]*\]\([^)\n]+\)/;
/** Code and embeds, in which brackets are no link. */
const NO_LINK = /(`+)(?!`).*?[^`]\1(?!`)|!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\([^)\n]*\)/g;

function read(text: string, at: number): Line {
  if (!text.trim()) return { ...NOTHING, at, kind: 'empty' };
  const level = /^(#{1,6})(?:[ \t]|$)/.exec(text)?.[1].length ?? 0;
  if (level) return { at, level, linked: LINK.test(text.replace(NO_LINK, '')), file: isPdfHeading(text), kind: 'heading' };
  return { ...NOTHING, at, kind: /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(text) ? 'rule' : 'text' };
}

/** The classes of the lines that have any, by the number of the line, from 0. `rendered`: reading view, which leaves out empty lines. */
export function headingLists(lines: Iterable<string>, rendered = false): Map<number, string[]> {
  const all: Line[] = [], out = new Map<number, string[]>();
  let n = 0, fence = '', some = false;
  for (const text of lines) {
    const at = n++, mark = /^ {0,3}(`{3,}|~{3,})/.exec(text)?.[1] ?? '';
    const inside = !!fence;
    if (!fence) fence = mark; else if (mark.startsWith(fence) && text.trim() === mark) fence = '';
    const l = inside || mark ? { ...NOTHING, at, kind: 'text' as const } : read(text, at);
    some ||= l.linked;
    if (!rendered || l.kind !== 'empty') all.push(l);
  }
  if (!some) return out;

  /** The first line that is not empty, over at most `gaps` empty ones. */
  const step = (i: number, way: 1 | -1, gaps: number): number => { let k = i + way; for (let g = 0; g < gaps && all[k]?.kind === 'empty'; g++) k += way; return k; };
  const line = (i: number): Line => all[i] ?? NOTHING;
  /** A heading over a list: an entry comes next, and no text under that one. */
  const over = (i: number, own: number[], next: number[]): boolean => { const k = step(i, 1, 1), l = line(k); return own.includes(line(i).level) && next.includes(l.level) && l.linked && line(step(k, 1, 1)).kind !== 'text'; };
  const between = (i: number): boolean => { const k = line(step(i, 1, 1)); return line(i).level === 1 && line(step(i, -1, 1)).linked && k.linked && (k.level === 2 || k.level === 3); };
  all.forEach((l, i) => {
    const mine: string[] = [];
    if (l.level) {
      const p = step(i, -1, 1), before = line(p);
      const entry = l.linked && !l.file && (line(step(i, 1, 2)).kind !== 'text' || before.linked || (before.level === 1 && line(step(p, -1, 1)).linked));
      const group = between(i) || over(i, [1], [2, 3]) || (!l.linked && over(i, [1], [1])) || over(i, [2], [1]);
      if (entry || group || over(i, [2], [2, 3])) mine.push(LOOK.entry);
      if (entry && l.level > 2) mine.push(LOOK.third);
      if (entry && l.level > 3) mine.push(LOOK.fourth);
      if (group) mine.push(LOOK.group);
      if (l.file) mine.push(FILE);
    } else if (l.kind === 'empty' && line(i + 1).level && line(i - 1).level && (line(i - 1).linked || between(i - 1) || over(i - 1, [1, 2], [1, 2, 3]))) mine.push(LOOK.gap);
    if (mine.length) out.set(l.at, mine);
  });
  return out;
}
