// Runs a source file that needs Obsidian: bundled in memory by esbuild, with a stub 'obsidian' module and just enough of
// a page to press buttons and type. It proves what the code does when they are pressed, not that anything renders.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import esbuild from 'esbuild';

const ROOT = process.env.SRC_ROOT ?? join(import.meta.dirname, '..');

/** One element: children, text, value and handlers; `find` looks below it. */
export class El {
  [k: string]: any;
  tag: string; cls: string; text: string; children: El[] = []; parent: El | null = null; value = ''; disabled = false; attrs: Record<string, string> = {}; on: Record<string, ((e: any) => void)[]> = {};
  win: any = { requestAnimationFrame: () => 0, cancelAnimationFrame() {} };
  scrollTop = 0; scrollLeft = 0; selectionStart = 0; selectionEnd = 0; style: any = { setProperty() {}, removeProperty(k: string) { this[k] = ''; } }; dataset: Record<string, string> = {}; ownerDocument: any = doc;
  constructor(tag = 'div', o: { cls?: string; text?: string; attr?: Record<string, string>; type?: string; value?: string; href?: string } = {}) {
    this.tag = tag; this.cls = o.cls ?? ''; this.text = o.text ?? ''; this.attrs = { ...o.attr, ...(o.type ? { type: o.type } : {}), ...(o.href ? { href: o.href } : {}) }; if (o.value) this.value = o.value;
  }
  get tagName() { return this.tag.toUpperCase(); }
  get parentElement() { return this.parent; }
  get isConnected(): boolean { return this.parent ? this.parent.isConnected : !!this.root; }
  createEl(tag: string, o?: any) { const e = new El(tag, typeof o === 'string' ? { cls: o } : o); e.parent = this; this.children.push(e); return e; }
  createDiv(o?: any) { return this.createEl('div', o); }
  createSpan(o?: any) { return this.createEl('span', o); }
  appendChild(e: El) { e.parent = this; this.children.push(e); return e; }
  insertBefore(e: El, before: El) { e.remove(); e.parent = this; this.children.splice(this.children.indexOf(before), 0, e); return e; }
  before(e: El) { this.parent?.insertBefore(e, this); }
  get nextElementSibling(): El | null { const all = this.parent?.children ?? []; return all[all.indexOf(this) + 1] ?? null; }
  appendText(t: string) { this.text += t; }
  get textContent(): string { return this.text + this.children.map((c) => c.textContent).join(''); } set textContent(t: string) { this.empty(); this.text = t; }
  setText(t: string) { for (const c of this.children) c.parent = null; this.children = []; this.text = t; }
  empty() { for (const c of this.children) { c.parent = null; } if (doc.activeElement && !doc.activeElement.isConnected) doc.activeElement.blur(); /* as Chrome may */ this.children = []; this.text = ''; }
  setAttr(k: string, v: string) { this.attrs[k] = v; } setAttrs(o: Record<string, string>) { Object.assign(this.attrs, o); }
  removeAttribute(k: string) { delete this.attrs[k]; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addClass(...c: string[]) { this.cls = [...new Set([...this.cls.split(' '), ...c])].filter(Boolean).join(' '); }
  addClasses(c: string[]) { this.addClass(...c); } removeClasses(c: string[]) { this.removeClass(...c); }
  removeClass(...c: string[]) { this.cls = this.cls.split(' ').filter((x) => !c.includes(x)).join(' '); }
  setCssStyles(s: Record<string, string>) { Object.assign(this.style, s); }
  toggle(on: boolean) { this.style.display = on ? '' : 'none'; }
  toggleClass(c: string, on: boolean) { if (on) this.addClass(c); else this.removeClass(c); }
  hasClass(c: string) { return this.cls.split(' ').includes(c); }
  addEventListener(t: string, f: (e: any) => void) { (this.on[t] ??= []).push(f); }
  removeEventListener() {}
  fire(t: string, e: any = {}) { const ev = { target: this, preventDefault() {}, stopPropagation() {}, ...e }; this[`on${t}`]?.(ev); for (const f of this.on[t] ?? []) f(ev); }
  click() { if (!this.disabled) this.fire('click'); }
  focus() { if (doc.activeElement === this) return; doc.activeElement = this; this.fire('focus'); } blur() { if (doc.activeElement === this) { doc.activeElement = null; this.fire('blur'); this.fire('change'); } }
  /** As large as the test says, or as the element around it. */
  get clientWidth(): number { return this.wide ?? this.parent?.clientWidth ?? 0; } set clientWidth(v: number) { this.wide = v; }
  get clientHeight(): number { return this.high ?? this.parent?.clientHeight ?? 0; } set clientHeight(v: number) { this.high = v; }
  tabIndex = 0;
  setPointerCapture() {} releasePointerCapture() {}
  getContext() { return { drawImage() {}, fillRect() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }) }; }
  toBlob(f: (b: Blob) => void) { f(new Blob(["picture"])); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }; }
  remove() { const p = this.parent; if (p) p.children = p.children.filter((c) => c !== this); this.parent = null; }
  setSelectionRange(a: number, b: number) { this.selectionStart = a; this.selectionEnd = b; }
  scrollIntoView() {} select() {} hide() { this.hidden = true; } show() { this.hidden = false; }
  /** What `type` in a browser does: focus, the text, the input event. */
  type(t: string) { this.focus(); this.value = t; this.selectionStart = this.selectionEnd = t.length; this.fire('input'); }
  all(): El[] { return this.children.flatMap((c) => [c, ...c.all()]); }
  contains(e: El | null): boolean { return e === this || this.all().includes(e as El); }
  private is(s: string): boolean {
    return s.split(',').some((y) => { const [x, ...above] = y.trim().split(/\s+/).reverse(); if (above.length && !this.parent?.closest(above.reverse().join(' '))) return false; const m = /^(\w*)((?:\.[\w-]+)*)$/.exec(x.trim()); return !!m && (!m[1] || m[1] === this.tag) && m[2].split('.').filter(Boolean).every((c) => this.hasClass(c)); });
  }
  matches(s: string) { return this.is(s); }
  instanceOf(type: any): boolean { return this instanceof type; }
  closest(s: string): El | null { return this.is(s) ? this : this.parent?.closest(s) ?? null; }
  querySelector(s: string): El | null { return this.all().find((e) => e.is(s)) ?? null; }
  querySelectorAll(s: string): El[] { return this.all().filter((e) => e.is(s)); }
  /** By what it says; a button that is only a picture, by its name. */
  button(text: string | RegExp): El { const is = (t: string) => (typeof text === 'string' ? t === text : text.test(t)), all = this.all().filter((e) => e.tag === 'button'), b = all.find((e) => is(e.text)) ?? all.find((e) => !e.text && !e.children.length && is(e.attrs['aria-label'] ?? '')); if (!b) throw new Error(`no button ${text}`); return b; }
}
export const page = (): El => { const e = new El(); e.root = true; return e; };
export const doc: any = { activeElement: null, on: {} as Record<string, unknown>, createElement: (t: string) => new El(t), addEventListener() {}, removeEventListener() {} };
doc.win = { createEl: (t: string, o?: any) => new El(t, o), createDiv: (o?: any) => new El('div', o) };
doc.body = new El('body'); doc.body.root = true;   // what hangs on it is on the page

export const notices: string[] = [];
/** What was copied. */
export const clipboard: string[] = [];
class Setting {
  el: El; name = '';
  constructor(el: El) { this.el = el.createDiv(); }
  get settingEl() { return this.el; } get controlEl() { return this.el; } get descEl() { return this.el; }
  setClass(c: string) { this.el.addClass(c); return this; }
  setName(n: string | El) { if (typeof n !== 'string') { this.el.createDiv({ text: n.textContent }); return this; } this.name = n; this.el.dataset.setting = n; this.el.createDiv({ text: n }); return this; }
  setDesc(n: string) { this.el.createDiv({ text: n }); return this; }
  setHeading() { return this; }
  /** As in Obsidian, where it is for chaining. So a promise that gives a Setting asks it for its answer, gets the same Setting, and asks for ever: Obsidian stands still. */
  asked = 0;
  then(f: (s: this) => unknown) { if (++this.asked > 20) throw new Error('A promise gives a Setting, and never ends'); f(this); return this; }
  addButton(f: (b: any) => void) {
    const e = this.el.createEl('button');
    const b: any = { buttonEl: e, get disabled() { return e.disabled; }, setButtonText(t: string) { e.text = t; return b; }, setCta() { return b; }, setWarning() { return b; }, setDisabled(d: boolean) { e.disabled = d; return b; }, setTooltip() { return b; }, setIcon() { return b; },
      onClick(g: () => unknown) { e.press = async () => { if (!e.disabled) await g(); }; return b; } };
    f(b); return this;
  }
  addText(f: (t: any) => void) { return this.field('input', f); }
  addTextArea(f: (t: any) => void) { return this.field('textarea', f); }
  private field(tag: string, f: (t: any) => void) { const e = this.el.createEl(tag); const t: any = { inputEl: e, getValue: () => e.value, setValue(v: string) { e.value = v; return t; }, setPlaceholder(v: string) { e.placeholder = v; return t; }, onChange(g: (v: string) => void) { e.oninput = () => g(e.value); return t; } }; f(t); return this; }
  /** What can be chosen is in `options`, and `set` is you choosing. */
  addDropdown(f: (d: any) => void) {
    const e = this.el.createDiv({ cls: 'dropdown' }); e.options = {};
    const d: any = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'selectEl' ? e : k === 'addOption' ? (id: string, name: string) => { e.options[id] = name; return d; } : k === 'onChange' ? (g: (v: string) => unknown) => { e.set = g; return d; } : () => d) });
    f(d); return this;
  }
  /** A toggle keeps what it shows, and `set` is you pressing it. */
  addToggle(f: (d: any) => void) {
    const e = this.el.createDiv({ cls: 'toggle' });
    const d: any = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'setValue' ? (v: boolean) => { e.checked = v; return d; } : k === 'onChange' ? (g: (v: boolean) => unknown) => { e.set = (v: boolean) => { e.checked = v; return g(v); }; return d; } : () => d) });
    f(d); return this;
  }
  /** A slider: `input` while you drag, `change` when you let go. */
  addSlider(f: (s: any) => void) { const e = this.el.createEl('input'); const d: any = { sliderEl: e, getValue: () => Number(e.value), setLimits() { return d; }, setDynamicTooltip() { return d; }, setValue(v: number) { (e as any).value = v; return d; } }; f(d); return this; }
  addColorPicker(f: (d: any) => void) { const e = this.el.createEl('input', { cls: 'color-picker' }); const d: any = { getValue: () => e.value, setValue(v: string) { e.value = v; return d; }, onChange(g: (v: string) => unknown) { e.oninput = () => g(e.value); return d; } }; f(d); return this; }
  addExtraButton(f: (b: any) => void) {
    const e = this.el.createEl('button');
    const b: any = { extraSettingsEl: e, setIcon() { return b; }, setTooltip(t: string) { e.setAttr('aria-label', t); return b; }, setDisabled(d: boolean) { e.disabled = d; return b; }, onClick(g: () => unknown) { e.press = async () => { if (!e.disabled) await g(); }; return b; } };
    f(b); return this;
  }
}
class Component { load() {} unload() {} register() {} registerEvent() {} registerObsidianProtocolHandler() {} registerInterval() {} registerEditorExtension() {} registerEditorSuggest() {} registerMarkdownPostProcessor() {} registerDomEvent(el: El, t: string, f: (e: any) => void) { el.addEventListener?.(t, f); } addChild(c: unknown) { return c; } removeChild() {} }
class Modal extends Component { setTitle() {} app: any; containerEl = page(); contentEl = page(); titleEl = page(); modalEl = page(); constructor(app: any) { super(); this.app = app; } shut = false; open() { (this as any).onOpen?.(); } close() { this.shut = true; (this as any).onClose?.(); } }
class SuggestModal extends Modal { setPlaceholder() {} setInstructions() {} getSuggestions(_q: string): any { return []; } choose(q: string, i = 0): any { const x = this.getSuggestions(q)[i]; (this as any).onChooseSuggestion(x, {}); return x; } }
class Plugin extends Component { app: any; manifest = { id: 'x', name: 'X' }; constructor(app: any) { super(); this.app = app; }
  registerView() {} addRibbonIcon() {} addCommand() {} addSettingTab() {} addStatusBarItem() { return new El(); } async loadData() { return null; } async saveData() {} }
/** As much of it as a list of suggestions leans on. */
class EditorSuggest { app: any; context: any = null; constructor(app: any) { this.app = app; } setInstructions() {} close() {} }
class ItemView extends Component { addAction(icon: string, title: string, act: (e: any) => void) { const b = this.containerEl.createEl('button', { attr: { 'aria-label': title } }); b.icon = icon; b.onclick = act; return b; } async onOpen() {} app: any; leaf: any; contentEl = page(); containerEl = page(); constructor(leaf: any) { super(); this.leaf = leaf; this.app = leaf?.app; } async setState() {} getState() { return {}; } }
export class TFile { path: string; name: string; basename: string; extension: string; parent: { path: string }; stat = { size: 1 };
  constructor(path = '') { this.path = path; this.name = path.split('/').pop()!; this.basename = this.name.replace(/\.[^.]*$/, ''); this.extension = this.name.split('.').pop()!; this.parent = { path: path.split('/').slice(0, -1).join('/') }; } }
export class FileSystemAdapter { base: string; constructor(base = '') { this.base = base; } getBasePath() { return this.base; } }
/** One made of parts, with buttons, is in `said`. */
export const said: any[] = [];
class Notice { constructor(t: any) { if (typeof t === 'string') notices.push(t); else { said.push(t); notices.push(t.textContent ?? String(t)); } } hide() {} setMessage() {} }

/**
 * As Obsidian 1.13 and later (read in 1.16.2): what getSettingDefinitions gives is drawn by group, each row with its name and
 * description before `render` gets it and before it is on the page, and searched by name, description and aliases. Without any, display() draws the page.
 */
class PluginSettingTab extends Component {
  app: any; containerEl = page(); settingItems: any[] = []; page: string | null = null;
  constructor(app: any) { super(); this.app = app; }
  hide() {} display() {}
  getSettingDefinitions(): any[] { return []; }
  update() {
    this.settingItems = this.getSettingDefinitions();
    if (!this.settingItems.length) { this.display(); return; }
    this.containerEl.empty();
    const items = this.page === null ? this.settingItems : pagesIn(this.settingItems).find((x) => x.name === this.page || x.id === this.page).items;
    for (const g of items) {
      if (!shown(g)) continue;
      const el = this.containerEl.createDiv({ cls: `setting-group ${g.cls ?? ''}` });
      if (g.heading) el.createDiv({ text: g.heading });
      const keys = new Set<string>();
      for (const d of g.type === 'group' ? g.items : [g]) {
        if (!shown(d)) continue;
        const key = d.id ?? d.name; if (key && keys.has(key)) throw new Error(`two rows ${key} in ${g.heading}`); keys.add(key);
        const off = new El(), s = new Setting(off).setName(d.name); if (d.desc) s.setDesc(typeof d.desc === 'string' ? d.desc : d.desc.textContent);
        d.render?.(s); for (const c of [...off.children]) { off.children = []; c.parent = el; el.children.push(c); }   // drawn first, put on the page after
      }
    }
  }
}
const shown = (d: any): boolean => (typeof d.visible === 'function' ? d.visible() : d.visible ?? true);
const pagesIn = (items: any[]): any[] => items.flatMap((x) => (x.type === 'page' ? [x] : x.type === 'group' ? pagesIn(x.items) : []));
/** What Obsidian's own settings search finds in a page of settings: the names of the rows. */
export function findable(tab: any, query: string): string[] {
  const rows = (items: any[]): any[] => items.filter(shown).flatMap((x) => (x.items ? rows(x.items) : [x]));
  const text = (d: any): string => [d.name, typeof d.desc === 'string' ? d.desc : d.desc?.textContent ?? '', ...(d.aliases ?? [])].join('\n').toLowerCase();
  return rows(tab.getSettingDefinitions()).filter((d) => (d.searchable ?? true) && text(d).includes(query.toLowerCase())).map((d) => d.name);
}

export const obsidian: Record<string, any> = { requireApiVersion: () => true, EditorSuggest, sanitizeHTMLToDom: (html: string) => new El('fragment', { text: html }), Platform: { isMacOS: true, isMobile: false, get isDesktop() { return !this.isMobile; } } as Record<string, boolean>, Component, Modal, SuggestModal, Plugin, ItemView, FileView: ItemView, TextFileView: ItemView, PluginSettingTab, Setting, Notice, TFile, TAbstractFile: TFile, TFolder: class TFolder {}, FileSystemAdapter, Menu: Component, Scope: class { keys: { mods: string[]; key: string; fn: (e: any) => unknown }[] = []; register(mods: string[], key: string, fn: (e: any) => unknown) { const k = { mods: mods ?? ['any'], key, fn }; this.keys.push(k); return k; } unregister(k: any) { this.keys = this.keys.filter((x) => x !== k); } },
  setIcon() {}, loadPdfJs: async () => ({}), getLinkpath: (l: string) => l.split('|')[0].split('#')[0], normalizePath: (p: string) => p.replace(/\/+/g, '/').replace(/^\/|\/$/g, ''), debounce: (f: unknown) => f, requestUrl: async () => ({ status: 500, headers: {} }), parseYaml: (t: string) => Object.fromEntries(t.split('\n').filter((l) => /^[\w()-]+:/.test(l)).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; })), getFrontMatterInfo: (t: string) => { const m = /^---\n([\s\S]*?)\n---/.exec(t); return { exists: !!m, frontmatter: m?.[1] ?? '', contentStart: m ? m[0].length + 1 : 0 }; }, MarkdownRenderer: { async render() {} } };

/** The exports of one source file, run against the stubs. */
/** The microphones of the computer, set by a test that needs them (tests/ear.test.ts). */
export const mics: Record<string, any> = {};

export function adapter<T = Record<string, any>>(file: string): T {
  const code = esbuild.buildSync({ entryPoints: [join(ROOT, file)], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*'], logLevel: 'silent' }).outputFiles[0].text;
  const mod = { exports: {} as T };
  const real = createRequire(import.meta.url);
  const need = (n: string) => (obsidian.Platform.isMobile && ['fs', 'os', 'path'].includes(n) ? (() => { throw new Error(`no ${n} on a phone`); })() : n === 'obsidian' ? obsidian : n === '@codemirror/state' ? { Prec: { high: (x: unknown) => x } } : n === '@codemirror/view' ? { ViewPlugin: { fromClass: () => ({}) }, keymap: { of: (keys: unknown) => ({ keys }) }, runScopeHandlers: (v: any, e: any) => v.typed(e.key), EditorView: { updateListener: { of: (update: unknown) => ({ update }) }, contentAttributes: { of: (attrs: unknown) => ({ attrs }) } } } : n.startsWith('@') || n === 'electron' ? {} : real(n));
  const window: any = { ...doc.win, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, document: doc, matchMedia: () => ({ matches: true }), getSelection: () => null };
  runInNewContext(code, { module: mod, exports: mod.exports, require: need, console, process, Buffer, TextEncoder, TextDecoder, atob, btoa, URL, URLSearchParams, Blob, Response, CompressionStream, DecompressionStream, structuredClone, setTimeout, clearTimeout, requestAnimationFrame: () => 0, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, cancelAnimationFrame() {}, crypto, getComputedStyle: (e?: El) => (e?.isConnected ? { getPropertyValue: () => 'red', color: 'rgb(251, 70, 76)' } : { getPropertyValue: () => '', color: '' }), CSS: { escape: (s: string) => s },
    createDiv: (o?: any) => new El('div', o), KeyboardEvent: class { type: string; constructor(type: string, o: object) { this.type = type; Object.assign(this, o); } },
    createSpan: (o?: any) => new El('span', o), createFragment: (f?: (e: El) => void) => { const e = new El('fragment'); f?.(e); return e; },
    MutationObserver: class { observe() {} disconnect() {} },
    window, activeWindow: window, document: doc, activeDocument: doc, HTMLElement: El, HTMLInputElement: El, HTMLTextAreaElement: El, Node: El, Element: El, AudioContext: class { constructor() { return mics.context(); } }, navigator: { platform: 'MacIntel', mediaDevices: mics, clipboard: { writeText: async (s: string) => { clipboard.push(s); } } }, Map, Date, Math, JSON, Intl, performance });
  return mod.exports;
}
