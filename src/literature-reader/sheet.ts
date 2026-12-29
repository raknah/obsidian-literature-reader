/** A sheet of rules of its own for one window. None on iOS below 16.4, which cannot make one. */
export function sheetIn(d: Document): CSSStyleSheet | null {
  try {
    const sheet = new d.defaultView!.CSSStyleSheet();
    d.adoptedStyleSheets = [...d.adoptedStyleSheets, sheet];
    return sheet;
  } catch (e) { console.error('Literature Reader', e); return null; }
}
export function takeOut(d: Document, sheet: CSSStyleSheet | null): void { if (sheet) d.adoptedStyleSheets = d.adoptedStyleSheets.filter((x) => x !== sheet); }
