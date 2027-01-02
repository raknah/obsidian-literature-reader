/** A lecture on YouTube: which video an address means, which note is about it, and what its title says of speaker and year. Nothing of the video itself is fetched. */

export interface Video { id: string; /** The address as it is kept, without what the share button adds. */ url: string }

const ADDRESS = /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\/?\?(?:[^\s)\]>"']*?[&;])?v=|(?:live|shorts|embed|v)\/))([\w-]{11})(?![\w-])/i;
/** The first video that is named in a text. */
export function videoOf(text: string): Video | null { const id = ADDRESS.exec(text)?.[1]; return id ? { id, url: `https://www.youtube.com/watch?v=${id}` } : null; }

const said = (v: unknown): string => (Array.isArray(v) ? v.map(said).join(' ') : typeof v === 'string' ? v : '');
/** The video a note is about, by its properties: notes of another kind may only name one as where a thought is from. */
export function videoIn(p: Record<string, unknown>): Video | null {
  const type = said(p.type).trim();
  return !type || /\b(?:lectures?|videos?|talks?|speech)\b/i.test(type) ? videoOf(said(p.url)) ?? videoOf(said(p.URL)) ?? videoOf(said(p.source)) : null;
}
/** One that was shared into the vault and is nothing but its link yet: no kind, and the link stands first under any heading. */
export function videoShared(p: Record<string, unknown>, text: string): Video | null {
  if (said(p.type).trim()) return null;
  const first = text.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '').split('\n').find((l) => l.trim() && !/^#{1,6}\s+(?!.*https?:)/.test(l));
  return first ? videoOf(first) : null;
}

const SMALL = new Set(['de', 'da', 'del', 'della', 'di', 'du', 'van', 'von', 'der', 'den', 'ter', 'la', 'le', 'al', 'el', 'bin', 'ibn', 'y', 'and', '&']);
/** Words that stand in titles and hardly in names. */
const NEVER = /^(?:the|an?|of|on|in|to|for|with|how|why|what|who|when|is|are|as|at|by|from|vs|my|your|our|their|his|her|its|part|lecture|lectures|talk|talks|episode|ep|full|series|introduction|intro|interview|podcast|course|class|lesson|seminar|workshop|symposium|conference|university|college|institute|school|channel|archive|archives|audio|video|official|complete|chapter|book|audiobook|live|new|history|philosophy|psychology|science|theory|art|documentary|keynote|lessons|foundation|society|center|centre|academy|library|museum|press|tv|radio|media)$/i;
const TITLES = /^(?:(?:dr|prof|professor|mr|mrs|ms|sir|rev|fr)\.?\s+)+/i, AFTER = /,?\s+(?:ph\.?\s?d|m\.?d|m\.?a|psy\.?d)\.?$/i;
function nameIn(s: string): string | null {
  const t = s.trim().replace(/^["'“‘]|["'”’]$/g, '').replace(AFTER, ''), plain = t.replace(TITLES, ''), words = plain.split(/\s+/), big = words.filter((w) => !SMALL.has(w.toLowerCase()));
  const fine = big.every((w) => /^(?:\p{Lu}\.?){1,3}$|^\p{Lu}[\p{L}'’.-]*$/u.test(w) && !NEVER.test(w));
  return fine && big.length >= (plain === t ? 2 : 1) && words.length <= 5 && !/^\p{Lu}+$/u.test(big.join('')) && big.some((w) => w.length > 2) ? plain : null;
}
const flat = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** What a title and the name of its channel say. A guess, shown to you before anything is written. */
export function heard(title: string, channel: string): { title: string; speaker: string; year: string } {
  // What is said of the file and not of the lecture.
  let t = title.replace(/\s*[([](?:[^)\]]*\b(?:full|complete|official|audio only|hd|hq|4k|1080p|720p|remaster(?:ed)?|restored|subtitles?|captions?)\b[^)\]]*)[)\]]/gi, '').replace(/\s+/g, ' ').trim();
  const year = /(?:^|[^\d-])(19[2-9]\d|20[0-4]\d)(?![\d-])/.exec(t)?.[1] ?? '';
  if (year) t = t.replace(new RegExp(`\\s*[(\\[]\\s*${year}\\s*[)\\]]|(?:\\s*[,|–—-])\\s*${year}$`), '').trim();
  const by = /^(.+?)[\s,]+(?:by|with)\s+(.+)$/i.exec(t), name = by && nameIn(by[2].split(/\s[|–—-]\s/)[0]);
  const tidy = (s: string): string => s.replace(/^[\s|:,–—-]+|[\s|:,–—-]+$/g, '').replace(/^["“](.+)["”]$/, '$1');
  if (by && name && flat(name) !== flat(t)) return { title: tidy(by[1]), speaker: name, year };
  const cut = /\s+[|–—-]\s+|\s*\|\s*|:\s+/, parts = t.split(cut).map((s) => s.trim()).filter(Boolean), own = nameIn(channel);
  const names = parts.map(nameIn), is = (n: string | null): boolean => !!n && !!own && flat(n) === flat(own);
  const at = names.findIndex(is), i = at >= 0 ? at : names.findIndex(Boolean);
  if (i < 0 || parts.length < 2) return { title: tidy(t), speaker: own ?? '', year };
  // Only the name goes, with the sign beside it: the others stay as they stand.
  const from = t.indexOf(parts[i]), rest = i ? t.slice(0, from).replace(/(?:\s+[|–—-]\s+|\s*\|\s*|:\s+)$/, '') + t.slice(from + parts[i].length) : t.slice(from + parts[i].length);
  return { title: tidy(rest), speaker: names[i]!, year };
}
/** The same from the name of a file that was made of a video: without what a downloader put before the title. Null for any other name. */
export function named(file: string): { title: string; speaker: string; year: string } | null {
  const t = file.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
  if (!/\s[|–—-]\s/.test(t)) return null;
  // "[RM12]", "012 -", and a colon that the system made a hyphen of.
  return heard(t.replace(/^before you continue to youtube\s*/i, '').replace(/^(?:\s*[-–—]\s*|\s*\d{1,3}\s*[-–—.]\s+|\s*\[[^\]]{1,12}\]\s*)+/, '').replace(/(\p{L})- (?=\p{Lu})/gu, '$1: '), '');
}
