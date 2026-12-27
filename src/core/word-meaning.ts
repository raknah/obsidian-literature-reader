// The Mac's dictionary gives an entry as one run of text (reading workflow 14.2). Only the form of its English dictionary
// is read: word | sound | kind definition: example. DERIVATIVES … ORIGIN …
// Anything else is null, since Wiktionary is asked next and a garbled meaning would be learned by heart.

export interface Meaning { word: string; from?: string; pos: string; ipa: string; senses: string[]; source: 'mac' | 'wiktionary' | 'wikipedia' } // from: the root it is given under

const KIND = 'plural noun|proper noun|noun|verb|adjective|adverb|preposition|conjunction|pronoun|exclamation|determiner';
const SECTION = /\s(PHRASES?|PHRASAL VERBS?|DERIVATIVES|ORIGIN|USAGE)(?=\s|$)/;
const NEXT_KIND = new RegExp(`[.!?’”] (?:${KIND})(?!\\p{L})`, 'u'); // the meaning ends after its first character
const REGISTER = /^(?:(?:formal|informal|literary|technical|rare|humorous|dated|archaic|historical|chiefly|mainly|British|US|North American|derogatory|offensive|figurative) +(?!and |or ))+/;
const SUBJECT = /^(?:(?:Anatomy|Anthropology|Architecture|Art|Astronomy|Biochemistry|Biology|Botany|Chemistry|Christian(?: [Tt]heology| Church)?|Computing|Ecology|Economics|Finance|Genetics|Geology|Geometry|Grammar|History|Law|Linguistics|Logic|Mathematics|Medicine|Military|Music|Nautical|Philosophy|Phonetics|Physics|Physiology|Politics|Prosody|Psychiatry|Psychology|Religion|Rhetoric|Sociology|Statistics|Surgery|Theology|Zoology),? +)+(?=[\p{Ll}([])/u;
const SHORTENED = /\b(?:e\.g|i\.e|etc|St|c|cf|vs)$/; // the stop after one of these ends no sentence
/** Where an example begins or the sentence ends; -1: nowhere. */
function fullStop(s: string): number {
  for (const m of s.matchAll(/:|\.(?=\s|$)/g)) if (m[0] === ':' || !SHORTENED.test(s.slice(0, m.index))) return m.index;
  return -1;
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The bracket at the start, which may hold brackets of its own: (chthonian | ˈ(k)… |). */
function bracket(s: string): [string, string] | null {
  if (s[0] !== '(') return null;
  for (let i = 0, depth = 0; i < s.length; i++) { if (s[i] === '(') depth++; else if (s[i] === ')' && !--depth) return [s.slice(1, i), s.slice(i + 1).trimStart()]; }
  return null;
}
/** The forms a bracket lists: "plural x | sound |" or "xs, xing, xed". A bracket that is part of the meaning lists none. */
function listed(inner: string): string[] {
  const t = inner.replace(/\|[^|]*\|/g, ' ');
  return /^(?:usually |also )?plural |^\p{L}+, (?:[\p{L}-]+[,;]? )*[\p{L}-]+ing\b/u.test(t) ? t.split(/[,;\s]+/).filter((w) => w && !/^(?:plural|usually|also|or|US)$/.test(w)) : [];
}
/** A regular plural or verb form of the headword; only for the kind of word that has it. */
function regular(head: string, kind: string, asked: string): boolean {
  const h = head.toLowerCase(), a = asked.toLowerCase(), y = /[^aeiou]y$/.test(h) ? h.slice(0, -1) + 'i' : '';
  const s = [h + 's', h + 'es', ...(y ? [y + 'es'] : [])];
  if (kind === 'noun' || kind === 'proper noun') return s.includes(a);
  if (kind !== 'verb') return false;
  const e = h.endsWith('e') ? h.slice(0, -1) : h, twice = /[^aeiou][aeiou][bdgklmnprt]$/.test(h) ? h + h.at(-1) : h;
  return [...s, h + 'ed', h + 'ing', h + 'd', e + 'ing', twice + 'ed', twice + 'ing', ...(y ? [y + 'ed'] : [])].includes(a);
}
/** Grammar, register and subject labels stand before a meaning; a bracket that restricts it stays. */
function unlabelled(s: string): string {
  for (let was = ''; was !== s;) {
    was = s;
    const b = bracket(s);
    if (b && (listed(b[0]).length || /^(?:also|usually|US|British)\b/.test(b[0]))) s = b[1];
    s = s.replace(/^(?:\[[^\]]*\]|:)\s*/, '').replace(REGISTER, '').replace(SUBJECT, '');
  }
  return s;
}
/** The first three numbered meanings, or the one there is. null: one of them cannot be read to its end. */
function senses(body: string): string[] | null {
  let parts = [body];
  if (body.startsWith('1 ')) {
    parts = [];
    let rest = body.slice(2);
    for (let n = 2; n <= 3; n++) {
      const at = new RegExp(`[.!?’”] ${n} `).exec(rest);
      if (!at) break;
      parts.push(rest.slice(0, at.index + 1)); rest = rest.slice(at.index + at[0].length);
    }
    parts.push(rest);
  }
  const out = parts.map((p) => {
    const s = unlabelled(p).split(' • ')[0], end = fullStop(s);
    return end >= 0 ? s.slice(0, end).replace(/ \(see [^)]*\)/g, '').trim() : ''; // no end: a translation, or cut off
  });
  return out.every((s) => s.length > 2 && !/[|▶▸→]|^\d/.test(s)) ? out : null;
}

export function readEntry(entry: string, asked: string): Meaning | null {
  const word = asked.trim(), m = /^([^|]+?)(?: \d+)? \| ([^|]*) \| (.*)$/s.exec(entry.trim());
  if (!word || !m) return null;
  const head = m[1].replace(/·/g, ''), sound = m[2];
  if (/BrE|AmE|[ʀʁɥøœ]|\u0303/.test(sound.normalize('NFD'))) return null; // two languages, or a French word
  let rest = m[3].trim();
  const forms: string[] = [];
  const brackets = () => { for (let b = bracket(rest); b; b = bracket(rest)) { forms.push(...listed(b[0])); rest = b[1]; } };
  const spelt = /^\([^()|]*\b(?:also|English) (\p{L}+)\)/u.exec(rest)?.[1]; // (British English also …), (US English …)
  brackets(); // (also …), (usually …) before the kind
  const k = new RegExp(`^(${KIND})(?!\\p{L}| *[,&])`, 'u').exec(rest); // the kind first: French and German say their gender here
  if (!k) return null;
  const kind = k[1];
  rest = rest.slice(kind.length).trim();
  const after = bracket(rest);
  if (after) forms.push(...listed(after[0]));
  const at = SECTION.exec(rest), cut = at ? rest.slice(0, at.index) : rest, next = NEXT_KIND.exec(cut);
  const meant = senses(unlabelled(next ? cut.slice(0, next.index + 1) : cut));
  if (!meant) return null;
  const meaning = (w: string, pos: string, ipa: string, from?: string): Meaning => ({ word: w, ...(from ? { from } : {}), pos, ipa: ipa.split(',')[0].trim(), senses: meant, source: 'mac' });
  if (spelt && same(spelt, word)) return meaning(spelt, kind, sound);
  if (same(head, word) || forms.some((f) => same(f, word)) || regular(head, kind, word)) return meaning(head, kind, sound);
  // A derived word: its own kind and sound, the meaning of the root.
  const derived = rest.split(/\sDERIVATIVES\s/)[1]?.split(SECTION)[0];
  for (const w of derived ? [word, ...(word.endsWith('s') ? [word.slice(0, -1)] : [])] : []) {
    const d = new RegExp(`(?:^|\\s)(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?: \\| ([^|]*) \\|)?(?: \\([^)]*\\))? (noun|adjective|adverb|verb)(?!\\p{L})`, 'iu').exec(derived!);
    if (d && (w === word || d[3] === 'noun')) return meaning(d[1], d[3], d[2] ?? '', head);
  }
  return null;
}
