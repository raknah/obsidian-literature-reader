/** The chapters of a literature note's index and the notes that belong to them. A chapter's note is the one its heading links to, whatever its type says. */
import { sameName } from './note-make.ts';
import { asksFor } from './note-link.ts';
import { targetOf, targetsIn } from './note-props.ts';
import { linesOf } from './pdf-lines.ts';
import { chapterHead, headings } from './pdf-store.ts';

/** `note`: where its heading leads; `under`: where the deeper headings below it do. Links as you wrote them, those to a page of the PDF left out. `from` and `to`: its place in the text. */
export interface Chapter { name: string; note: string | null; under: string[]; from: number; to: number }
const last = (link: string): string => link.replace(/\.md$/i, '').split('/').pop()!;

export function chaptersIn(note: string): Chapter[] {
  const lines = linesOf(note), { all, end } = headings(lines), notes = (l: string[]): string[] => l.filter((x) => asksFor(x));
  return all.flatMap((h, i) => {
    if (h.level !== 2 || !h.text) return [];
    const next = all.findIndex((x, k) => k > i && x.level <= 2), below = all.slice(i + 1, next < 0 ? undefined : next);
    return [{ name: h.text, note: notes(h.to)[0] ?? null, under: below.flatMap((x) => notes(x.to)), from: lines[h.at].from, to: next < 0 ? lines[end].to : lines[all[next].at].from - 1 }];
  });
}
/** The same from one heading as Obsidian keeps it. */
export const chapterLink = (heading: string): string | null => targetsIn(heading).find((x) => asksFor(x)) ?? null;
/** By its name, as the index finds it. */
export function chapterNamed(note: string, name: string | null): Chapter | null {
  const h = name ? chapterHead(note, name) : null;
  return h && (chaptersIn(note).find((c) => c.name === h.text) ?? null);
}
export const chapterAround = (note: string, at: number): Chapter | null => chaptersIn(note).find((c) => at >= c.from && at <= c.to) ?? null;
/** Where the index has a note of this name already. */
export const chapterWith = (note: string, file: string): Chapter | null => chaptersIn(note).find((c) => c.under.some((l) => sameName(last(l), file))) ?? null;
/** The chapter a link stands in: at `at` if it is there, else the first that has it. */
export function chapterOfLink(note: string, link: string, at?: number): Chapter | null {
  const want = targetOf(link), here = [...note.matchAll(/\[\[([^\][]+)\]\]/g)].filter((m) => sameName(targetOf(m[1]), want)), pressed = here.find((m) => at !== undefined && at >= m.index && at <= m.index + m[0].length);
  for (const m of [...(pressed ? [pressed] : []), ...here]) { const c = chapterAround(note, m.index); if (c) return c; }
  return null;
}
