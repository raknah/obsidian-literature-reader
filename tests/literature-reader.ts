// A Literature Reader tab on a made-up PDF.js, for tests/pdf-view, pdf-spine, pdf-pen and pdf-write.
import { adapter, doc, obsidian, TFile } from './adapter.ts';

export const { ReaderView } = adapter<{ ReaderView: new (leaf: any, host: any) => any }>('src/literature-reader/view.ts');
/** A plugin whose settings are drawn: else the spelling of macOS starts and keeps the test waiting for five minutes. */
export const quiet = <T>(p: T): T => { (p as any).tongues.speller.start = async () => ({ codes: [], his: [] }); return p; };
export const rest = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** `slow` pages wait until `go` is called; `drawn` says which pages were asked for at full size. */
export const lib = { pages: 614, fail: '', size: (_n: number): [number, number] => [600, 800], outline: null as any, labels: null as string[] | null, text: null as ((n: number) => string) | null, layer: false, slow: new Set<number>(), go: [] as (() => void)[], drawn: [] as number[], cancelled: [] as number[], links: {} as Record<number, any[]>, dests: {} as Record<string, any>,
  /** The small pictures of the panel: what was asked for, which of them wait, and which were given up. */
  thumbs: [] as { page: number; width: number }[], slowThumbs: false, thumbGo: [] as (() => void)[], thumbCancelled: [] as number[] };
obsidian.loadPdfJs = async () => ({
  OPS: {},
  /** Lays letters 5 px wide; the sheet itself has no size here, as if it were changing just then. */
  TextLayer: class { textDivs = [{ firstChild: {} }]; async render() { if (!lib.layer) throw new Error('no layer'); doc.createRange = () => { let a = 0, b = 0; return { setStart(_n: unknown, i: number) { a = i; }, setEnd(_n: unknown, i: number) { b = i; }, getBoundingClientRect: () => ({ left: a * 5, width: (b - a) * 5, top: 0, height: 10 }) }; }; } },
  getDocument: () => ({ promise: lib.fail ? Promise.reject(Object.assign(new Error(), { name: lib.fail })) : Promise.resolve({
    numPages: lib.pages, getPageLabels: async () => lib.labels, getOutline: async () => lib.outline, getMetadata: async () => null, destroy() {}, getDestination: async (n: string) => lib.dests[n] ?? null, getPageIndex: async (r: any) => r.page - 1,
    getPage: async (n: number) => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: lib.size(n)[0] * scale, height: lib.size(n)[1] * scale, transform: [1, 0, 0, -1, 0, lib.size(n)[1]] }),
      getTextContent: async () => ({ items: lib.text ? [{ str: lib.text(n), hasEOL: true, transform: [10, 0, 0, 10, 50, 700], width: 200 }] : [] }), getOperatorList: async () => ({ fnArray: [], argsArray: [] }), cleanup() {}, getAnnotations: async () => lib.links[n] ?? [],
      render: ({ viewport, canvas }: { viewport: { width: number }; canvas?: any }) => {
        if (canvas?.hasClass?.('pdfr-pg-ink')) {
          lib.thumbs.push({ page: n, width: Math.round(viewport.width) });
          let give = (): void => {};
          const promise = lib.slowThumbs ? new Promise<void>((ok, no) => { lib.thumbGo.push(ok); give = () => { lib.thumbCancelled.push(n); no(new Error('cancelled')); }; }) : Promise.resolve();
          return { promise, cancel: () => give() };
        }
        if (viewport.width === 720 || viewport.width === 2160) return { promise: Promise.resolve(), cancel() {} }; // a look at the page, not a drawing
        lib.drawn.push(n);
        let stop = (): void => {};
        const promise = lib.slow.has(n) ? new Promise<void>((ok, no) => { lib.go.push(ok); stop = () => { lib.cancelled.push(n); no(new Error('cancelled')); }; }) : Promise.resolve();
        return { promise, cancel: () => stop() };
      },
    }),
  }) }),
});
const views: any[] = [];
export async function reset(): Promise<void> { for (const v of views.splice(0)) await v.onUnloadFile(); Object.assign(lib, { pages: 614, fail: '', outline: null, labels: null, text: null, layer: false, size: () => [600, 800], slow: new Set(), go: [], drawn: [], cancelled: [], links: {}, dests: {}, thumbs: [], slowThumbs: false, thumbGo: [], thumbCancelled: [] }); }

export function host(data: any = {}) { return { data, saved: 0, later() { this.saved++; }, prefs: () => ({ colors: [] }), opened() {}, async known() {}, looked() {} }; }
export async function open(h = host(), bytes = 'one', path = 'a.pdf') {
  const states: any[] = [], leaf = { app: { workspace: { on() {} }, vault: { readBinary: async () => new TextEncoder().encode(bytes).buffer } }, setViewState: (s: any) => states.push(s) };
  const v = new ReaderView(leaf, h); v.file = new TFile(path);
  views.push(v); v.contentEl.clientWidth = 900; v.contentEl.clientHeight = 900;
  await v.onLoadFile(v.file); await rest(5);
  const at = (page: number): any => v.contentEl.querySelectorAll('.pdfr-page').find((e: any) => e.dataset.page === String(page));
  const scroll = async (page: number): Promise<void> => { v.scroll.scrollTop = v.top(page); v.scroll.fire('scroll'); await rest(5); };
  return { v, states, at, scroll, shown: () => v.contentEl.querySelectorAll('.pdfr-page').map((e: any) => Number(e.dataset.page)).sort((a: number, b: number) => a - b) };
}

export const COLORS = [{ id: 'idea', name: 'Idea', hex: '#19b5b8' }, { id: 'important', name: 'Important', hex: '#ff0000' }, { id: 'concept', name: 'Concept', hex: '#a4c115' }];
/** The words of the stand-in PDF have no measured place, so the test gives them one. */
export async function reading(texts: Record<number, string>, more: any = {}, path = 'a.pdf') {
  lib.pages = 4; lib.text = (n) => texts[n] ?? 'nothing';
  const h: any = host(), caught: any[] = []; h.prefs = () => ({ colors: COLORS, dropRefs: true }); h.capture = (...a: any[]) => caught.push(a); h.names = () => () => []; h.writing = () => null; h.home = () => null; h.refer = () => {}; h.concept = () => {}; h.word = () => undefined; Object.assign(h, more);
  const o = await open(h, path, path);
  for (const p of o.v.drawn.values()) {
    const s: string = texts[p.page] ?? 'nothing'; p.items = [{ str: s, hasEOL: true, x: 50, y: 92, w: 200, h: 10 }];
    p.found = [...s.matchAll(/\S+/g)].map((m) => ({ item: 0, from: m.index, to: m.index! + m[0].length, box: { x: 0.1 + m.index! * 0.01, y: 0.1, w: m[0].length * 0.01, h: 0.012 } }));
    p.sheet.getBoundingClientRect = () => ({ left: 0, top: o.v.top(p.page) - o.v.scroll.scrollTop, width: 600, height: 800, right: 600, bottom: 0 });
  }
  /** At a letter of a page. */
  const at = (page: number, letter: number) => ({ clientX: (0.105 + letter * 0.01) * 600, clientY: o.v.top(page) - o.v.scroll.scrollTop + 0.105 * 800, button: 0, pointerId: 1 });
  const drag = (a: any, b: any, more = {}): void => { o.v.scroll.fire('pointerdown', { ...a, ...more }); o.v.scroll.fire('pointermove', { ...b, ...more }); o.v.scroll.fire('pointerup', { ...b, ...more }); };
  return { ...o, caught, at, drag, press: (k: string) => o.v.press(k) };
}
