/** The page reference that ends a comment is drawn small and quiet. Only the look: the note is not changed, and it stays a link. */
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view';
import { parseLink } from '../core/pdf-link.ts';

export interface Ref { from: number; to: number }

/** A way into a page of a PDF that says something of its own. The arrow of a highlight's title keeps its look. */
function quiet(target: string, shown: string): boolean {
  const says = shown.replace(/[\uFE0E\uFE0F]/g, '').trim();
  return !!says && says !== '↗' && !/^[a-z][a-z\d+.-]+:/i.test(target) && !!parseLink(target);
}

/** Code (first, so that a link inside it is eaten with it), a wikilink, a markdown link. Without looking behind: backticks
    that open no code are eaten as one run, and a bracket after ! or \ is eaten with that sign, so no link begins there. */
const PIECE = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)|`+|[!\\]\[|\[\[([^[\]|\n]+?)\\?\|([^[\]\n]*)\]\]|\[((?:\\.|[^[\]\\\n])*)\]\(<?([^()<>\s]+)>?\)/g;

/** The links of a whole note to be drawn so: only from its top is it known what is properties or code. A link the selection touches shows its source, and is left alone. */
export function findRefs(text: string, selection: readonly Ref[] = []): Ref[] {
  const out: Ref[] = [];
  if (!/\.(?:pdf|epub|tape)/i.test(text)) return out;
  let at = /^---\n[\s\S]*?\n---(?:\n|$)/.exec(text)?.[0].length ?? 0, fence = '', blank = true, list = false, code = false;
  for (const line of text.slice(at).split('\n')) {
    const bare = line.replace(/^(?:\s*>)+ ?/, ''), mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(bare);
    if (fence) { if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = ''; }
    else if (mark && !(mark[1][0] === '`' && mark[2].includes('`'))) fence = mark[1];
    else if (!bare.trim()) blank = true;
    else {
      const deep = /^(?: {4}|\t)/.test(bare);
      // Indented text is code after a gap, but under a list it is more of the list.
      code = deep && !list && (blank || code);
      if (!deep) list = /^\s*(?:[-*+]|\d+[.)])\s/.test(bare);
      blank = false;
      if (!code) for (const m of line.matchAll(PIECE)) {
        const target = m[2] ?? m[5], shown = m[3] ?? m[4];
        const from = at + m.index, to = from + m[0].length;
        if (target !== undefined && quiet(target, shown) && !selection.some((s) => s.from <= to && s.to >= from)) out.push({ from, to });
      }
    }
    at += line.length + 1;
  }
  return out;
}

/** Live preview. */
export const quietLinks = (): unknown => ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = marks(view); }
  update(u: ViewUpdate): void { if (u.docChanged || u.selectionSet || u.focusChanged) this.decorations = marks(u.view); }
}, { decorations: (p) => p.decorations });
/** Obsidian shows the source of the link beside the cursor only while you type there. */
function marks(view: EditorView): DecorationSet {
  const mark = Decoration.mark({ class: 'pdfr-ref' });
  return Decoration.set(findRefs(view.state.doc.toString(), view.hasFocus ? view.state.selection.ranges : []).map((r) => mark.range(r.from, r.to)));
}

/** The same in reading view, and in what live preview draws as a block (callouts, tables). */
export function quietRefs(el: HTMLElement): void {
  for (const a of Array.from(el.querySelectorAll('a.internal-link'))) {
    const target = a.getAttribute('data-href') ?? a.getAttribute('href') ?? '', shown = a.textContent ?? '';
    // Without a shown text of its own Obsidian shows the target, with the # drawn as an arrow head.
    const plain = (s: string): string => s.replace(/[\s#>]/g, '');
    if (plain(shown) !== plain(target) && quiet(target, shown)) a.addClass('pdfr-ref');
  }
}
