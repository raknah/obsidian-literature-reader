/** The top of a literature note: what the work is, and how far you have read it. Made from the note's properties; nothing is written. */

export interface Name { name: string; link?: string }
export interface Work { title: string; authors: Name[]; where: string; cover?: string; abstract?: string }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A property as one line of text: the first of a list; empty for what is no text. */
function text(v: unknown): string {
  const one: unknown = Array.isArray(v) ? v[0] : v;
  return typeof one === 'string' || typeof one === 'number' ? String(one).replace(/\s+/g, ' ').trim() : '';
}

/** `[[Name]]` and `[[folder/note|Name]]` lead to a note; anything else is a name only. */
function named(v: unknown): Name | null {
  if (v && typeof v === 'object') { const a = v as Record<string, unknown>, n = text(a.literal) || [a.given, a.family].map(text).filter(Boolean).join(' '); return n ? { name: n } : null; }
  const s = text(v), m = /^\[\[([^\][|]+)(?:\|([^\][]*))?\]\]$/.exec(s);
  if (m) return { name: (m[2] || m[1].split('/').pop()!.split('#')[0]).trim(), link: m[1].trim() };
  return s ? { name: s } : null;
}
const names = (v: unknown): Name[] => (Array.isArray(v) ? v : [v]).map(named).filter((n): n is Name => !!n);

/** Year and month from a CSL date, in whichever of its forms, or from a date written out. */
function issued(v: unknown): { year: string; month: number } {
  const parts = (v as { 'date-parts'?: unknown[][] } | null)?.['date-parts']?.[0];
  if (Array.isArray(parts)) return { year: text(parts[0]), month: Number(parts[1]) || 0 };
  const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(text(v));
  return { year: m?.[1] ?? '', month: Number(m?.[2]) || 0 };
}

/** What the properties say of the work; null without a title: then there is nothing better to show than the name of the note. */
export function workOf(p: Record<string, unknown>): Work | null {
  const title = text(p.title);
  if (!title) return null;
  const authors = [p['author(s)'], p.authors, p.author].map(names).find((l) => l.length) ?? [];
  const date = issued(p.issued), year = /\d{4}/.exec(text(p.year) || text(p.published))?.[0] ?? date.year, journal = text(p['container-title']);
  // A single number is the number of an article as often as a page.
  const pages = /^(\w+)\s*[-–—]+\s*(\w+)$/.exec(text(p.page)), month = date.year === year ? MONTHS[date.month - 1] : undefined;
  const where = (journal ? [journal, [month, year].filter(Boolean).join(' '), pages ? `pages ${pages[1]}–${pages[2]}` : ''] : [year, text(p.publisher)]).filter(Boolean).join(', ');
  const abstract = text(p.abstract).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), cover = text(p.cover).replace(/^\[\[|\]\]$/g, '').split('|')[0];
  return { title, authors, where, ...(cover ? { cover } : {}), ...(abstract ? { abstract } : {}) };
}

/** The names shown at once, and how many wait behind a click: one more is not worth a click. */
export function firstNames(all: Name[]): { shown: Name[]; more: number } {
  return all.length > 4 ? { shown: all.slice(0, 3), more: all.length - 3 } : { shown: all, more: 0 };
}

/** Where marks stand on the line, 0 to 1. Those of one page stand spread over it: how high on the page is not known until the PDF is open. */
export function along(pages: number[], of: number): number[] {
  const seen = new Map<number, number>(), many = new Map<number, number>();
  for (const p of pages) many.set(p, (many.get(p) ?? 0) + 1);
  return pages.map((p) => { const i = (seen.get(p) ?? 0) + 1; seen.set(p, i); return Math.min(1, (p - 1 + i / (many.get(p)! + 1)) / of); });
}

export const passages = (n: number): string => (n === 0 ? 'No passages yet' : n === 1 ? '1 passage' : `${n} passages`);

/** A first heading that is only the link to a PDF, as BibLib writes it. */
export const isPdfHeading = (line: string): boolean => /^#\s+\[\[[^\][|]+\.(?:pdf|epub|tape)(?:\|[^\][]*)?\]\]\s*$/i.test(line);
