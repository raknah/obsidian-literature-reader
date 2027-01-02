/** What work a PDF is: numbers in its first pages, words to search with, and whether an answer fits (design 4.3). */
import { accents } from './pdf-text.ts';

/** An ISBN as 13 digits, or null if its check digit is wrong. */
export function isbn13(s: string): string | null {
  const d = s.replace(/[^\dXx]/g, '').toUpperCase();
  const check = (t: string): string => String((10 - [...t].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10) % 10);
  if (/^97[89]\d{10}$/.test(d)) return check(d.slice(0, 12)) === d[12] ? d : null;
  if (!/^\d{9}[\dX]$/.test(d) || [...d].reduce((n, c, i) => n + (c === 'X' ? 10 : Number(c)) * (10 - i), 0) % 11) return null;
  return `978${d.slice(0, 9)}${check(`978${d.slice(0, 9)}`)}`;
}

/** DOI and arXiv number of the first 3 pages, ISBN of the first 12. The one that stands on most pages comes first. */
export function identifiers(firstPages: string[]): string[] {
  const seen = new Map<string, { id: string; pages: Set<number>; kind: number }>();
  const add = (id: string, page: number, kind: number): void => { const k = id.toLowerCase(), e = seen.get(k) ?? { id, pages: new Set(), kind }; e.pages.add(page); seen.set(k, e); };
  firstPages.slice(0, 12).forEach((t, p) => {
    if (p < 3) {
      for (const m of t.matchAll(/10\.\d{4,9}\/[^\s"“”]+/g)) { const id = trimDoi(m[0]); if (id) add(id, p, 0); }
      for (const m of t.matchAll(/arXiv:\s?(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})/gi)) add(`arXiv:${m[1]}`, p, 1);
    }
    for (const m of t.matchAll(/97[89](?:[ \-–]?\d){10}(?!\d)|ISBN[^\d\n]{0,14}(\d(?:[ \-–]?\d){8}[ \-–]?[\dXx])(?!\d)/g)) { const id = isbn13(m[1] ?? m[0]); if (id) add(id, p, 2); }
  });
  return [...seen.values()].sort((a, b) => a.kind - b.kind || b.pages.size - a.pages.size).map((e) => e.id);
}

function trimDoi(s: string): string {
  let d = s.replace(/(?:Article|Review|Letter|Check)$/, '');
  for (;;) {
    const c = d.at(-1)!;
    if (/[.,;:'’\]}]/.test(c) || (c === ')' && d.split('(').length < d.split(')').length) || (c === '>' && !d.includes('<'))) d = d.slice(0, -1); else return d;
  }
}

const plainName = (file: string): string => file.replace(/\.(?:pdf|epub|tape)$/i, '').replace(/[_\s-]*\btext$/i, '').replace(/\(\d\)/g, ' ').replace(/_text\b/gi, ' ').replace(/([\p{L}\p{N}])_ /gu, '$1: ').replace(/\([^)]*\d{4}[^)]*\)|\[[^\]]*\]/g, ' ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
const says = (s: string): boolean => (s.match(/\p{L}{3,}/gu) ?? []).length >= 2 && !/^(?:1-s2|download|scan|untitled|document|main|microsoft word)\b/i.test(s) && !/\.(?:tex|docx?|indd|dvi|pages|rtf|qxd)\b/i.test(s) && !/\d{6,}/.test(s);
/** Surnames in "F. William Lawvere, Stephen H. Schanuel", "Alon, U." and the like. */
const surnames = (s: string): string[] => s.split(/,|;|&| and /).map((p) => p.trim().split(/\s+/).filter((w) => /^\p{L}[\p{L}'’-]{2,}$/u.test(w)).at(-1) ?? '').filter(Boolean).slice(0, 3);
const short = (title: string): string => title.split(/:|\s[–—]\s/)[0].trim();

/** Title and author in a file name such as "Title - Author (2009).pdf"; null if it says nothing. */
function named(file: string): { what: string; who: string } | null {
  const name = plainName(file);
  if (!says(name)) return null;
  const parts = name.split(/\s+-\s+/), looks = (s: string): boolean => /\b(?:the|a|an|of|and|in|to|for|on)\b/i.test(s.replace(/ and /g, ' ')), names = (s: string): boolean => !/\s/.test(s) || /[,;&]/.test(s);
  if (parts.length < 2) return { what: name, who: '' };
  // The part with small words is the title; if that does not decide it, one word, or a list, is the authors.
  const first = looks(parts[0]) !== looks(parts[1]) ? looks(parts[0]) : names(parts[1]) && !names(parts[0]);
  return first ? { what: parts[0], who: parts[1] } : { what: parts.slice(1).join(' - '), who: parts[0] };
}

/** Title and surnames, from the file name; if that says nothing, from the PDF's own title, then from its first page. */
export function searchWords(o: { file: string; title?: string; author?: string; firstPage: string }): string {
  const n = named(o.file);
  if (n) return [short(n.what), ...surnames(n.who)].join(' ');
  if (o.title && says(o.title)) return [short(o.title), ...surnames(o.author ?? '')].join(' ');
  const line = o.firstPage.split('\n').map((l) => accents(l).replace(/\s+/g, ' ').trim()).find((l) => (l.match(/\p{L}{3,}/gu) ?? []).length >= 2 && l.length < 120);
  return line ?? '';
}

/** What a note is called while the work is not known. */
export function titleOf(o: { file: string; title?: string; firstPage: string }): string {
  return named(o.file)?.what ?? (o.title && says(o.title) ? o.title.trim() : o.file.replace(/\.(?:pdf|epub|tape)$/i, ''));
}

const flat = (s: string): string[] => accents(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/-\s*\n\s*/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Does this title stand, as a title does, on the first pages? One in a list of references does not count. */
export function fits(title: string, firstPages: string[]): boolean {
  const all: string[] = flat(title), long = all.filter((w) => w.length >= 4), want: string[] = [...new Set<string>(long.length >= 2 ? long : all)];
  if (!want.length) return false;
  const text: string[] = flat(firstPages.slice(0, 12).join('\n').split(/\n\s*(?:references|bibliography|literature cited|works cited)\s*\n/i)[0]);
  const span = Math.max(8, all.length * 2), at = new Map<string, number>();
  for (let i = 0; i < text.length; i++) {
    // A hyphen at a line end may have made two words of one, or one of two.
    for (const w of want) if (text[i] === w || (w.length > 5 && (text[i].length > w.length && text[i].includes(w) || w === `${text[i]}${text[i + 1]}`))) at.set(w, i);
    let near = 0;
    for (const p of at.values()) if (i - p < span) near++;
    if (near >= want.length * 0.8) return true;
  }
  return false;
}

export function rank<T extends { year: string }>(found: T[], file: string): T[] {
  // A year is a whole run of digits.
  const years: string[] = (file.match(/\d+/g) ?? []).filter((n) => /^(?:1[5-9]|20)\d\d$/.test(n));
  return [...found.filter((f) => years.includes(f.year)), ...found.filter((f) => !years.includes(f.year))];
}
