/** The types you mark with, each with its colour: the name stands in the callout and in its link, so old names must go on meaning something. */

/** `id` is what the notes say; `was` are names it had before. `gone`: not in the pen any more; its highlights keep the colour. */
export interface HlColor { id: string; name: string; hex: string; was?: string[]; gone?: true }
/** One for each number key. */
export const MOST = 9;

/** What the pen shows. */
export const inUse = (colors: HlColor[]): HlColor[] => colors.filter((c) => !c.gone);
const idOf = (name: string): string => name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const has = (c: HlColor, id: string): boolean => c.id === id || !!c.was?.includes(id);

export const colourOf = (colors: HlColor[], id: string): HlColor | undefined => colors.find((c) => c.id === id) ?? colors.find((c) => c.was?.includes(id));

/** The colours with one renamed; null if the name says nothing or is, or was, another colour's. */
export function rename(colors: HlColor[], at: number, name: string): HlColor[] | null {
  const id = idOf(name);
  if (!id || colors.some((x, i) => i !== at && has(x, id))) return null;
  return colors.map((x, i) => (i === at ? named(x, id, name) : x));
}
function named(c: HlColor, id: string, name: string): HlColor {
  const { was: _old, ...rest } = c, was = [...new Set([...(c.was ?? []), c.id])].filter((w) => w !== id);
  return { ...rest, id, name: name.trim(), ...(was.length ? { was } : {}) };
}

/** One type more; a removed one of this name returns to its place. Null: the name says nothing or is, or was, another's, or nine are in use. */
export function addType(colors: HlColor[], name: string, hex: string): HlColor[] | null {
  const id = idOf(name), there = colors.find((c) => has(c, id));
  if (!id || inUse(colors).length >= MOST || (there && !there.gone)) return null;
  if (!there) return [...colors, { id, name: name.trim(), hex }];
  const { gone: _gone, ...back } = there;
  return colors.map((c) => (c === there ? { ...named(back, id, name), hex } : c));
}

/** Out of the pen. Null for the last one there. */
export function removeType(colors: HlColor[], id: string): HlColor[] | null {
  const now = inUse(colors);
  return now.length > 1 && now.some((c) => c.id === id) ? colors.map((c) => (c.id === id ? { ...c, gone: true as const } : c)) : null;
}

/** Rules for callouts the theme does not colour by itself. `known`: names and colours the theme has. */
export function colourCss(colors: HlColor[], known: HlColor[]): string {
  return colors.flatMap((c) => [c.id, ...(c.was ?? [])].filter((id) => known.find((k) => k.id === id)?.hex.toLowerCase() !== c.hex.toLowerCase())
    .map((id) => `body [data-callout="hl"][data-callout-metadata="${id}"]:where(:not(:has(a.tag[href="#spaced"]))) { border-left-color: ${c.hex}; }`)).join('\n');
}

/** The line beside a passage, as the theme draws it in the note: gold for one marked #spaced, its type's colour, the accent for one that has only a tag. */
export function ruleOf(colors: HlColor[], f: { color: string; quote: string; concepts: string[] }): string {
  if (/(?:^|\s)#spaced(?![\p{L}\p{N}_/-])/u.test(f.quote)) return 'var(--hl-rule-spaced, #c9a227)';
  return colourOf(colors, f.color)?.hex ?? (f.concepts.length ? 'var(--hl-rule-tagged, var(--text-accent))' : 'var(--text-faint)');
}
/** The same for the highlights kept at the end of a literature note, whatever the theme. */
export const keptCss = (colors: HlColor[]): string => colors.flatMap((c) => [c.id, ...(c.was ?? [])]
  .map((id) => `.pdfr-bottom .pdfr-kept.pdfr-kept [data-callout="hl"][data-callout-metadata="${id}"]:not(:has(a.tag[href="#spaced"])) { border-left-color: ${c.hex}; }`)).join('\n');
