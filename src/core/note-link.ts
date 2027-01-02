/** Links that lead nowhere yet: the note they ask for, and pointing them at it (reading workflow, section 8). */
import type { Change } from './pdf-callout.ts';
import { fences, linesOf, propertiesEnd } from './pdf-lines.ts';
import { sameName } from './note-make.ts';

/** Endings of files that are no notes. A name may have a dot in it. */
export const NOT_A_NOTE = /\.(?:png|jpe?g|gif|svg|webp|bmp|avif|heic|tiff?|pdf|canvas|base|mp3|m4a|wav|ogg|flac|3gp|webm|mp4|mov|mkv|tape|docx?|pptx?|xlsx?|epub|zip|html?|csv|txt|json|css|js|ts|py|jl)$/i;
const LINK = /\[\[([^\][|#]*)(#[^\][|]*)?(?:\|([^\][]*))?\]\]/g;

/** `a/b#c|d` without its place and its words. In a table the bar has a backslash before it. */
const target = (link: string): string => link.split('|')[0].split('#')[0].replace(/\u00a0/g, ' ').replace(/\\$/, '').trim().replace(/\.md$/i, '');
const last = (path: string): string => path.split('/').pop()!.trim();

/** The name of the note a link asks for; null if it asks for another file, or for none. */
export function asksFor(link: string): string | null {
  const path = target(link);
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(path) || NOT_A_NOTE.test(path) ? null : last(path) || null;
}
/** Whether Obsidian will find the note at this path: by its name, or the end of its path. */
export const leadsTo = (link: string, path: string): boolean => `/${path.replace(/\.md$/i, '')}`.endsWith(`/${target(link).replace(/^\/+/, '')}`);

/** Every link of the note that has this target leads to `to` instead. What you read stays; of a folder only the name is left. */
export function pointTo(text: string, link: string, to: string): Change[] {
  const lines = linesOf(text), closed = fences(lines, propertiesEnd(lines) + 1);
  return lines.flatMap((l, n) => {
    if (closed.some(([a, b]) => n >= a && n <= b)) return [];
    // Code within the line keeps its length, so places stay true.
    const line = l.text.replace(/(`+)(?!`).*?[^`]\1(?!`)/g, (c) => ' '.repeat(c.length)), table = line.replace(LINK, '').replace(/\\\|/g, '').includes('|') && !/^\s*(?:> ?)+\s*\[!/.test(line);
    return [...line.matchAll(LINK)].flatMap((m): Change[] => {
      if (!sameName(target(m[1]), target(link))) return [];
      const name = last(target(m[1])), escaped = m[1].endsWith('\\') || !!m[2]?.endsWith('\\'), part = (m[2] ?? '').replace(/\\$/, ''), says = m[3] ?? (name === to ? null : name);
      return [{ from: l.from + m.index, to: l.from + m.index + m[0].length, insert: `[[${to}${part}${says === null ? '' : `${escaped || table ? '\\' : ''}|${says}`}]]` }];
    });
  });
}

/** The link at a place in the text, its edges included. */
export function linkAt(text: string, at: number): { link: string; from: number } | null {
  const from = text.lastIndexOf('\n', at - 1) + 1, end = text.indexOf('\n', at), line = text.slice(from, end < 0 ? undefined : end);
  for (const m of line.matchAll(LINK)) if (from + m.index <= at && at <= from + m.index + m[0].length) return { link: target(m[1]), from: from + m.index };
  return null;
}
