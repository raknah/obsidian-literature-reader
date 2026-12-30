/** Markup taken apart, forgivingly: the files of an EPUB are XML, but not all are written well. No browser is needed, and nothing in them is ever run. */

/** `tag` is lower case and without its prefix. `raw`: an SVG drawing as it stands in the file. */
export interface El { tag: string; attrs: Record<string, string>; kids: (El | string)[]; raw?: string }

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** Their text is not markup. */
const RAW = new Set(['script', 'style']);
const NAMED: Record<string, string> = Object.fromEntries(('amp & lt < gt > quot " apos \' nbsp \u00a0 ensp \u2002 emsp \u2003 thinsp \u2009 zwnj \u200c zwj \u200d shy \u00ad ndash – mdash — lsquo ‘ rsquo ’ sbquo ‚ ldquo “ rdquo ” bdquo „ laquo « raquo » lsaquo ‹ rsaquo › hellip … bull • middot · prime ′ Prime ″ dagger † Dagger ‡ sect § para ¶ copy © reg ® trade ™ deg ° plusmn ± times × divide ÷ minus − frac12 ½ frac14 ¼ frac34 ¾ sup1 ¹ sup2 ² sup3 ³ micro µ cent ¢ pound £ yen ¥ euro € iexcl ¡ iquest ¿ larr ← uarr ↑ rarr → darr ↓ harr ↔ infin ∞ ne ≠ le ≤ ge ≥ asymp ≈ equiv ≡ sum ∑ prod ∏ radic √ int ∫ part ∂ nabla ∇ isin ∈ '
  + 'Agrave À Aacute Á Acirc Â Atilde Ã Auml Ä Aring Å AElig Æ Ccedil Ç Egrave È Eacute É Ecirc Ê Euml Ë Igrave Ì Iacute Í Icirc Î Iuml Ï Ntilde Ñ Ograve Ò Oacute Ó Ocirc Ô Otilde Õ Ouml Ö Oslash Ø Ugrave Ù Uacute Ú Ucirc Û Uuml Ü Yacute Ý szlig ß agrave à aacute á acirc â atilde ã auml ä aring å aelig æ ccedil ç egrave è eacute é ecirc ê euml ë igrave ì iacute í icirc î iuml ï ntilde ñ ograve ò oacute ó ocirc ô otilde õ ouml ö oslash ø ugrave ù uacute ú ucirc û uuml ü yacute ý yuml ÿ OElig Œ oelig œ Scaron Š scaron š eth ð ETH Ð thorn þ THORN Þ '
  + 'Alpha Α Beta Β Gamma Γ Delta Δ Theta Θ Lambda Λ Pi Π Sigma Σ Phi Φ Psi Ψ Omega Ω alpha α beta β gamma γ delta δ epsilon ε zeta ζ eta η theta θ iota ι kappa κ lambda λ mu μ nu ν xi ξ pi π rho ρ sigma σ sigmaf ς tau τ upsilon υ phi φ chi χ psi ψ omega ω').split(' ').reduce<[string, string][]>((out, x, i, all) => { if (i % 2) out.push([all[i - 1], x]); return out; }, []));

export function decode(s: string): string {
  return s.includes('&') ? s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all: string, hex?: string, n?: string, name?: string) => {
    if (name) return NAMED[name] ?? all;
    const c = hex ? parseInt(hex, 16) : Number(n);
    return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c < 0xe000) ? String.fromCodePoint(c) : '';
  }) : s;
}

const local = (name: string): string => name.slice(name.indexOf(':') + 1).toLowerCase();
/** Attributes by their local name, but `epub:type` keeps its prefix: `type` alone means something else. */
function attributes(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([^\s=/>"']+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = m[1].toLowerCase(), key = name === 'epub:type' ? name : local(name);
    if (!name.startsWith('xmlns') && !(key in out)) out[key] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

/** The whole file as one element with the tag ''. */
export function parseXml(text: string): El {
  const root: El = { tag: '', attrs: {}, kids: [] }, open: El[] = [root], starts: number[] = [0];
  const say = (s: string): void => { if (s) open.at(-1)!.kids.push(s); };
  let at = 0;
  while (at < text.length) {
    const lt = text.indexOf('<', at);
    if (lt < 0) { say(decode(text.slice(at))); break; }
    if (lt > at) say(decode(text.slice(at, lt)));
    const past = (end: string, from: number): number => { const i = text.indexOf(end, from); return i < 0 ? text.length : i + end.length; };
    if (text.startsWith('<!--', lt)) { at = past('-->', lt + 4); continue; }
    if (text.startsWith('<![CDATA[', lt)) { at = past(']]>', lt + 9); say(text.slice(lt + 9, at - 3)); continue; }
    if (text[lt + 1] === '?') { at = past('?>', lt); continue; }
    if (text[lt + 1] === '!') { const sub = text.indexOf('[', lt), gt = text.indexOf('>', lt); at = sub > 0 && sub < gt ? past('>', past(']', sub)) : past('>', lt); continue; }
    // A sign that opens nothing.
    if (!/[a-z/_]/i.test(text[lt + 1] ?? '')) { say('<'); at = lt + 1; continue; }
    let end = lt + 1;
    for (let q = ''; end < text.length; end++) { const c = text[end]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === '\'') q = c; else if (c === '>') break; }
    const inside = text.slice(lt + 1, end);
    at = end + 1;
    if (inside[0] === '/') {
      const tag = local(inside.slice(1).trim()), i = open.findLastIndex((e) => e.tag === tag);
      if (i > 0) { if (tag === 'svg') open[i].raw = text.slice(starts[i], at); open.length = i; starts.length = i; }
      continue;
    }
    const name = /^[^\s/>]+/.exec(inside)![0], tag = local(name), el: El = { tag, attrs: attributes(inside.slice(name.length)), kids: [] };
    open.at(-1)!.kids.push(el);
    if (inside.endsWith('/') || VOID.has(tag)) continue;
    if (RAW.has(tag)) { const close = text.toLowerCase().indexOf(`</${name.toLowerCase()}`, at), stop = close < 0 ? text.length : close; el.kids.push(text.slice(at, stop)); at = past('>', stop); continue; }
    open.push(el); starts.push(lt);
  }
  return root;
}

export function* all(e: El, tag?: string): Generator<El, undefined> { for (const k of e.kids) if (typeof k !== 'string') { if (!tag || k.tag === tag) yield k; yield* all(k, tag); } }
export const first = (e: El, tag: string): El | null => all(e, tag).next().value ?? null;
export const textOf = (e: El | null): string => (e ? e.kids.map((k) => (typeof k === 'string' ? k : textOf(k))).join('') : '');
export const oneLine = (e: El | null): string => textOf(e).replace(/\s+/g, ' ').trim();
