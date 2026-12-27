/** The properties of a literature note, in words. A citation keeps dates and names in a form for programs; this only reads it. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const word = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function day(p: unknown): string {
  if (!Array.isArray(p)) return '';
  const [y, m, d] = p.map(word), month = MONTHS[Number(m) - 1];
  return y ? [month && Number(d) ? Number(d) : '', month ?? '', y].filter(Boolean).join(' ') : '';
}
function person(v: unknown): string {
  if (!isObject(v)) return '';
  return word(v.literal) || (word(v.family) || word(v.given) ? [v.given, v['dropping-particle'], v['non-dropping-particle'], v.family, v.suffix].map(word).filter(Boolean).join(' ') : '');
}
const joined = (all: string[]): string => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0] ?? '');

/** A date or the names of a citation as one would write them; null for anything else. */
export function said(v: unknown): string | null {
  if (Array.isArray(v)) { const all = v.map(person); return all.length && all.every(Boolean) ? joined(all) : null; }
  if (!isObject(v)) return null;
  const parts = v['date-parts'];
  if (Array.isArray(parts)) { const days = parts.map(day); return days.length && days.every(Boolean) ? days.join(' to ') : null; }
  return word(v.literal) || word(v.raw) || null;
}

/** What a reference manager keeps for the citation (the names of CSL, and what BibLib and Book Search add to them). The rest is for the reader. */
const REFERENCE = new Set(('id citekey title title-short shorttitle subtitle issued published accessed author editor translator director composer illustrator collection-editor container-author original-author reviewed-author '
  + 'publisher publisher-place place container-title container-title-short journalabbreviation collection-title collection-number event event-title event-place volume number-of-volumes issue number page number-of-pages chapter-number edition version section '
  + 'original-title original-date original-publisher original-publisher-place genre medium archive archive_location call-number source language isbn issn doi pmid pmcid url abstract citation cover').split(' '));
export const isReference = (key: string): boolean => REFERENCE.has(key.toLowerCase());

/** The names of what is folded away. */
export const listed = (keys: string[]): string => (keys.length > 4 ? `${keys.slice(0, 3).join(', ')} and ${keys.length - 3} more` : joined(keys));
