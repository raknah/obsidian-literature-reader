/** The field of the pen that is Obsidian's own editor in live preview, against a stand-in for that editor. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, El, obsidian, page } from './adapter.ts';

const { liveField } = adapter<any>('src/literature-reader/field.ts'), { openPen } = adapter<any>('src/literature-reader/pen.ts');

/** An app with Obsidian's embedded notes: the editor of one stands two classes below what it hands out. */
function vault() {
  const log: string[] = [], made: any[] = [];
  class Editor {
    app: any; owner: any; sourceMode = true; parseFrontmatter = true; ext: any[] = []; doc = ''; line = ''; showing = false; atSet: any; ended = 0; opened: any[] = [];
    contentDOM: any; editor = { of: this }; editorSuggest = { isShowingSuggestion: () => this.showing };
    cm: any = { state: { doc: { toString: () => this.doc, lineAt: () => ({ text: this.line }) }, selection: { main: { head: 0 } } }, focus: () => { app.workspace.activeEditor = this.owner; }, typed: (key: string) => this.press(key) };
    constructor(a: any, into: any, owner: any) { this.app = a; this.owner = owner; this.contentDOM = this.cm.contentDOM = into.createDiv({ cls: 'cm-content' }); made.push(this); }
    buildLocalExtensions(): any[] { return [{ keys: [{ key: 'Enter', run: () => { this.doc += '\n'; return true; } }] }]; }
    set(text: string, clear: boolean) { this.atSet = { path: (this as any).path, source: this.sourceMode, front: this.parseFrontmatter, clear }; this.doc = text; this.ext = this.buildLocalExtensions(); }
    load() {} unload() {} destroy() { this.ended++; }
    triggerClickableToken(t: any, where: any) { this.opened.push([t.type, where]); }
    /** The keys of the pen stand before the editor's own, as `Prec.high` puts them. */
    press(key: string): boolean {
      const [mod, name] = key.startsWith('Shift-') && key !== 'Shift-Tab' ? ['shift', key.slice(6)] : ['run', key];
      return [...this.ext].reverse().flatMap((e) => e.keys ?? []).filter((k) => k.key === name).some((k) => k[mod]?.(this.cm));
    }
  }
  class InNote extends Editor {}
  const app: any = {
    workspace: { activeEditor: null, unsetActiveEditor(o: any) { if (this.activeEditor === o) this.activeEditor = null; } },
    embedRegistry: { embedByExtension: { md: () => { log.push('embed'); return { editable: false, editMode: null as any, showEditor() { if (this.editable) this.editMode = new InNote(app, page(), {}); }, destroyEditor() { this.editMode.destroy(); }, unload() {} }; } } },
  };
  return { app, log, made };
}
const field = (v = vault(), note: any = { path: 'notes/dream.md' }) => {
  const did: string[] = [], into: any = page(), f = liveField(v.app, into, () => note, { finish: (above: boolean) => did.push(above ? 'quote' : 'add'), tags: () => did.push('tags'), leave: () => did.push('leave'), size: () => did.push('size') });
  return { ...v, f, into, did, ed: v.made.at(-1) };
};

test('it is live preview whatever your notes open in, and knows the note your words go to only once its text is set', () => {
  const { ed, f, into, app, made } = field();
  assert.deepEqual(ed.atSet, { path: '', source: false, front: false, clear: true });
  assert.equal(ed.path, 'notes/dream.md'); assert.equal(ed.owner.file, null, 'the current file stays the PDF');
  assert.ok(into.querySelector('.pdfr-live')); assert.equal(f.text(), '');
  ed.doc = 'a **bold** word'; assert.equal(f.text(), 'a **bold** word');
  assert.equal(made[0].ended, 1, 'the note it was taken from is gone');
  liveField(app, page(), () => null, {}); assert.equal(made.length, 3, 'the class is looked up once');
});

test('Enter adds, Cmd+Enter adds with the quotation, Shift+Enter is what Enter does in a note', () => {
  const { ed, did } = field();
  assert.ok(ed.press('Enter')); assert.ok(ed.press('Mod-Enter')); assert.deepEqual(did, ['add', 'quote']); assert.equal(ed.doc, '');
  assert.ok(ed.press('Shift-Enter')); assert.equal(ed.doc, '\n'); assert.equal(did.length, 2);
  ed.press('Enter'); assert.equal(did.length, 3, 'and Enter adds again');
});

test('with a list of notes open, Enter and Escape belong to the list', () => {
  const { ed, did } = field();
  ed.showing = true; for (const k of ['Enter', 'Mod-Enter', 'Escape']) assert.ok(ed.press(k)); assert.deepEqual(did, []);
  ed.showing = false; ed.press('Escape'); assert.deepEqual(did, ['leave']);
});

test('Shift+Tab goes to the tags, but in a list inside a list it moves the entry out', () => {
  const { ed, did } = field();
  ed.line = '  - within'; assert.equal(ed.press('Shift-Tab'), false); ed.line = '- first'; assert.ok(ed.press('Shift-Tab')); assert.deepEqual(did, ['tags']);
});

test('a note opened from your words comes in its own tab; everything else goes where Obsidian says', () => {
  const { ed } = field();
  ed.triggerClickableToken({ type: 'internal-link' }, false); ed.triggerClickableToken({ type: 'internal-link' }, 'split'); ed.triggerClickableToken({ type: 'external-link' }, false);
  assert.deepEqual(ed.opened, [['internal-link', 'tab'], ['internal-link', 'split'], ['external-link', false]]);
});

test('closed, it gives the commands back and ends its editor', () => {
  const { ed, f, app } = field();
  f.focus(); assert.equal(app.workspace.activeEditor, ed.owner);
  f.close(); assert.equal(app.workspace.activeEditor, null); assert.equal(ed.ended, 1);
});

test('without that editor there is no field from here, and nothing is left behind', (t) => {
  t.mock.method(console, 'warn', () => {});
  const none = (app: any) => { const into: any = page(); assert.equal(liveField(app, into, () => null, {}), null); assert.equal(into.querySelector('.pdfr-live'), null); };
  none({ workspace: {} });
  const threw = vault(); threw.app.embedRegistry.embedByExtension.md = () => { throw new Error('another Obsidian'); }; none(threw.app);
  const bare = vault(); bare.app.embedRegistry.embedByExtension.md = () => ({ showEditor() {}, unload() {} }) as any; none(bare.app);
  obsidian.Platform.isMobile = true; try { none(vault().app); } finally { obsidian.Platform.isMobile = false; }
});

test('the pen writes what stands in it, holds on to it, and closes it once', () => {
  const v = vault(), into: any = page(), marks: any[] = []; into.clientWidth = into.clientHeight = 900;
  const pen = (field: any) => openPen({ into, at: { right: 300, top: 100, bottom: 140 }, picked: { kind: 'text', parts: [] }, colors: [{ id: 'idea', name: 'Idea', hex: '#f00' }], names: () => [], field, onMark: (m: any) => marks.push(m) });
  const p = pen((at: any, does: any) => liveField(v.app, at, () => null, does)); p.key('[');
  assert.equal(into.querySelector('textarea'), null);
  const ed = v.made.at(-1); assert.equal(p.held(), false); ed.doc = 'see [[oxytocin]]'; assert.ok(p.held()); assert.equal(p.words(), 'see [[oxytocin]]');
  ed.press('Enter'); assert.equal(marks[0].words, 'see [[oxytocin]]'); assert.equal(ed.ended, 1); assert.equal(into.querySelector('.pdfr-pen'), null);
  const q = pen(() => null); q.key('['); assert.ok(into.querySelector('textarea'), 'the plain field stands in'); q.close();
});
void El;
