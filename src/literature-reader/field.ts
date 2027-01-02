/** The field for your words in the pen, as Obsidian's own editor in live preview. Obsidian does not document that editor: if a version lacks a piece of it there is no field from here, and the pen has its plain one. */
import { Prec, type Extension } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';
import { Platform, type App, type Editor, type TFile } from 'obsidian';

/** What the pen needs of a field, whichever it is. */
export interface Field {
  text(): string;
  focus(): void;
  /** Whether the keyboard is in it. */
  has(at: Element | null): boolean;
  close(): void;
}
/** What the pen does when you leave the field, and when its height changes. */
export interface FieldDoes { finish(above: boolean): void; tags(): void; leave(): void; size(): void }

interface Inner {
  app: App; cm: EditorView; editor: Editor; sourceMode: boolean; parseFrontmatter?: boolean;
  editorSuggest?: { isShowingSuggestion?(): boolean };
  set(text: string, clear: boolean): void; load(): void; unload(): void; destroy(): void;
  buildLocalExtensions(): Extension[]; triggerClickableToken(token: { type: string }, where: unknown): void;
}
type InnerClass = new (app: App, into: HTMLElement, owner: object) => Inner;
interface Embed { editable: boolean; editMode: Inner | null; showEditor(): void; destroyEditor?(): void; unload(): void }
type Registry = { embedByExtension?: { md?(ctx: object, file: TFile | null, subpath: string): Embed } } | undefined;
type Space = { activeEditor: unknown; unsetActiveEditor?(owner: object): void };

const known = new WeakMap<App, InnerClass>();
/** The class of the editor in a note, taken from an embedded note that is never shown: Obsidian hands it out nowhere. */
function editorOf(app: App): InnerClass | null {
  const had = known.get(app);
  if (had) return had;
  const make = (app as unknown as { embedRegistry?: Registry }).embedRegistry?.embedByExtension?.md;
  if (!make) return null;
  const embed = make({ app, containerEl: createDiv(), state: {} }, null, '');
  embed.editable = true;
  embed.showEditor();
  // The embed's editor adds saving to a file; the class below it is the editor alone.
  const found = embed.editMode && (Object.getPrototypeOf(Object.getPrototypeOf(embed.editMode)) as { constructor: InnerClass }).constructor;
  embed.destroyEditor?.(); embed.unload();
  if (!found || !['set', 'buildLocalExtensions', 'destroy'].every((k) => typeof (found.prototype as Record<string, unknown>)[k] === 'function')) return null;
  known.set(app, found);
  return found;
}

/** `note`: where your words go, from which Obsidian follows the links in them. Null where Obsidian has no such editor. */
export function liveField(app: App, into: HTMLElement, note: () => TFile | null, does: FieldDoes): Field | null {
  if (Platform.isMobile) return null; // the keyboard's own bar and the sheet of the pen are made for a plain field
  const box = into.createDiv({ cls: 'pdfr-live' });
  try {
    const Base = editorOf(app);
    if (!Base) { box.remove(); return null; }
    return open(app, Base, box, note, does);
  } catch (e) {
    console.warn('Literature Reader: this Obsidian has no editor for the pen; the plain field stands in.', e);
    box.remove();
    return null;
  }
}

function open(app: App, Base: InnerClass, box: HTMLElement, note: () => TFile | null, does: FieldDoes): Field {
  let ready = false, through = false;
  class Live extends Base {
    /** Not before the text is set: Obsidian would bring back what was undone in that note. */
    get file(): TFile | null { return ready ? note() : null; }
    get path(): string { return this.file?.path ?? ''; }
    /** A note you open from your words comes in a tab of its own: in this one it would take the place of the PDF, and close the pen. */
    override triggerClickableToken(token: { type: string }, where: unknown): void { super.triggerClickableToken(token, token.type === 'internal-link' && !where ? 'tab' : where); }
    override buildLocalExtensions(): Extension[] {
      const list = (): boolean => !!this.editorSuggest?.isShowingSuggestion?.(), run = (f: () => void) => (): boolean => { if (!list()) f(); return true; };
      const nested = (v: EditorView): boolean => /^\s+(?:[-*+]|\d+[.)])\s/.test(v.state.doc.lineAt(v.state.selection.main.head).text);
      return [...super.buildLocalExtensions(),
        // Not the highest: what a plugin of yours does with a key inside a formula comes first.
        Prec.high(keymap.of([
          { key: 'Mod-Enter', run: run(() => does.finish(true)) },
          // Shift and Enter is what Enter does in a note: a new line, or the next entry of a list.
          { key: 'Enter', run: () => { if (through) return false; if (!list()) does.finish(false); return true; }, shift: (v) => { through = true; try { return runScopeHandlers(v, new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter' }), 'editor'); } finally { through = false; } } },
          { key: 'Shift-Tab', run: (v) => { if (nested(v)) return false; does.tags(); return true; } },
          { key: 'Escape', run: run(() => does.leave()) },
        ])),
        EditorView.contentAttributes.of({ 'aria-labelledby': 'pdfr-into' }),
        EditorView.updateListener.of((u) => { if (u.heightChanged || u.docChanged) does.size(); }),
      ];
    }
  }
  // To Obsidian and its plugins this is an editor without a file: "the current file" stays the PDF.
  let inner: Live | null = null;
  const space = app.workspace as unknown as Space;
  const owner = { app, file: null, hoverPopover: null, get path() { return inner?.path ?? ''; }, get editor() { return inner?.editor; }, get editMode() { return inner; }, getMode: () => 'source', syncScroll() {}, showSearch() {} };
  const free = (): void => { if (space.unsetActiveEditor) space.unsetActiveEditor(owner); else if (space.activeEditor === owner) space.activeEditor = null; };
  const it = inner = new Live(app, box, owner);
  const end = (): void => { free(); it.unload(); it.destroy(); };
  try {
    it.sourceMode = false; // live preview, also for one whose notes open as source
    it.parseFrontmatter = false; // three dashes are a line here, no properties
    it.load();
    it.set('', true);
  } catch (e) { try { end(); } catch { /* it was never whole */ } throw e; }
  ready = true;
  // Commands and "[[" work on the editor that has the keyboard. It keeps them while the command palette is open, and gives them back to the page or the tags.
  it.cm.contentDOM.addEventListener('blur', (e) => { const to = e.relatedTarget as Node | null; if (to && !box.contains(to) && box.closest('.workspace-leaf-content')?.contains(to)) free(); });
  // The page has keys of its own.
  box.addEventListener('keydown', (e) => e.stopPropagation());
  return { text: () => it.cm.state.doc.toString(), focus: () => it.cm.focus(), has: (at) => !!at && box.contains(at), close: end };
}
