/** The people your notes know, and which of them a name from a catalogue, a file or a video means. Nothing here changes a name by itself. */

export interface Person { /** As the link to them is written. */ name: string; /** Other names of their note. */ also?: string[]; /** They have a note of their own. */ note?: boolean; /** In how many notes they stand as author. */ works: number }

const fold = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/đ/gi, 'd').replace(/ß/g, 'ss').replace(/æ/gi, 'ae').toLowerCase();
const words = (s: string): string[] => fold(s).replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** What you type may be a link: `[[figures/Ada Winter|Ada]]` is Ada Winter. */
export const unlinked = (s: string): string => s.replace(/\[\[([^\][]*)\]\]/g, (_, l: string) => l.split('|')[0].split('#')[0].split('/').pop()!.trim());
/** Names as they are spoken, surname last. */
const order = (s: string): string[] => { const m = /^([^,]+),\s*(.+)$/.exec(s.trim()); return words(m ? `${m[2]} ${m[1]}` : s); };

const fits = (a: string, b: string): boolean => a === b || (a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b));
/** Whether two names may be one person: the same surname, first names that do not contradict each other, and middle ones that only one of them has. `full`: both say the whole first name. */
function may(a: string[], b: string[]): { full: boolean } | null {
  if (a.length < 2 || b.length < 2 || a.at(-1) !== b.at(-1) || !fits(a[0], b[0])) return null;
  const [few, many] = [a.slice(1, -1), b.slice(1, -1)].sort((x, y) => x.length - y.length);
  let at = 0;
  for (const w of few) { while (at < many.length && !fits(w, many[at])) at++; if (at++ >= many.length) return null; }
  return { full: a[0] === b[0] && a[0].length > 1 };
}

/**
 * The one of them whom a name means, if your notes write it otherwise; null if the name is right as it is, if nobody fits, or if several do.
 * `sure`: the whole first name is the same, so that it may stand in a field you are about to confirm.
 */
export function meant(name: string, people: Person[]): { name: string; sure: boolean } | null {
  const own = order(unlinked(name)), said = unlinked(name).trim(), key = own.join(' ');
  if (!key) return null;
  const exact = people.find((p) => p.name === said) ?? people.find((p) => order(p.name).join(' ') === key);
  // One with a note, or more used than any other spelling, is the right one.
  if (exact?.note) return exact.name === said || said.includes(',') ? null : { name: exact.name, sure: true };
  const alias = people.filter((p) => p.also?.some((x) => order(x).join(' ') === key));
  if (alias.length === 1 && alias[0] !== exact) return { name: alias[0].name, sure: true };
  const near = people.filter((p) => p !== exact).map((p) => ({ p, is: may(own, order(p.name)) })).filter((x) => x.is);
  const noted = near.filter((x) => x.p.note), one = near.length === 1 ? near[0] : noted.length === 1 ? noted[0] : null;
  if (one && (!exact || one.p.note || one.p.works > exact.works)) return { name: one.p.name, sure: one.is!.full };
  return exact && exact.name !== said && !said.includes(',') ? { name: exact.name, sure: true } : null;
}

/** Those that fit what you have typed so far, in any order of its words: surnames first, then who has most. */
export function peopleLike(typed: string, people: Person[], most = 5): Person[] {
  const want = words(unlinked(typed.replace(/\[\[(?![^\][]*\]\])/g, '')));
  if (!want.length) return [];
  const rank = (p: Person): number => {
    let best = 9;
    for (const n of [p.name, ...(p.also ?? [])]) {
      const has = order(n), left = [...has];
      if (!want.every((w) => { const i = left.findIndex((h) => h.startsWith(w)); if (i >= 0) left.splice(i, 1); return i >= 0; })) continue;
      best = Math.min(best, (has.at(-1)!.startsWith(want.at(-1)!) ? 0 : 1) + (n === p.name ? 0 : 2));
    }
    return best;
  };
  return people.map((p) => ({ p, r: rank(p) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || Number(!!b.p.note) - Number(!!a.p.note) || b.p.works - a.p.works || a.p.name.localeCompare(b.p.name)).slice(0, most).map((x) => x.p);
}

/** Several speakers in one line, by commas; `Winter, Ada` is one. One to a line, as the form for a reference has them. */
export const speakers = (s: string): string => unlinked(s).replace(/(\S\s+[^\s,]+),\s*(?=\p{Lu}[\p{L}.]*\s)/gu, '$1\n');
/** The name in a field that the cursor stands in: from, to. `many`: one to a line; else divided by commas after a whole name. */
export function nameAt(text: string, cursor: number, many: boolean): [number, number] {
  if (many) { const from = text.lastIndexOf('\n', cursor - 1) + 1, to = text.indexOf('\n', cursor); return [from, to < 0 ? text.length : to]; }
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    // `Winter, Ada` is one name: only after a whole one does a comma end it.
    if (text[i] !== ',' || !/\S\s+\S/.test(text.slice(from, i).trim())) continue;
    if (i >= cursor) return [from, i];
    from = i + 1; while (text[from] === ' ') from++;
  }
  return [Math.min(from, text.length), text.length];
}
