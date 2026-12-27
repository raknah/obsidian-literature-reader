import { Notice, Platform, PluginSettingTab, Setting, type App } from 'obsidian';
import { addType, inUse, MOST, removeType, rename, type HlColor } from '../core/pdf-colors.ts';
import { addKind, DEFAULT_KINDS, MOST_KINDS, pathOf, renameKind, type Kind } from '../core/note-make.ts';
import { templateOf } from './make.ts';
import { languagesOf } from './scans.ts';
import type LiteratureReaderPlugin from './main.ts';

export interface Settings {
  colors: HlColor[];
  dropRefs: boolean;
  noteSide: 'right' | 'left';
  opens: 'reader' | 'obsidian';
  /** The languages of scans, as Tesseract names them: eng, or eng+deu. */
  read: string;
  /** Title, authors and reading place above the properties of a literature note. */
  head: boolean;
  /** Under a tag, idea or concept note: the highlights tagged with it. */
  passages: boolean;
  /** The highlights kept in a literature note, and Obsidian's linked mentions, look like those passages. */
  bottom: boolean;
  /** The golden light around the letters of a PDF in the dark theme: 0 is none, 100 the most. */
  glow: number;
  /** Folders of literature notes, PDFs, notes of books without a PDF, and covers; the bibliography; what a new note begins with. */
  folder: string; files: string; books: string; covers: string; bibliography: string; body: string;
  /** When the meaning of a selected word is looked up. */
  lookUp: 'at once' | 'asked' | 'never';
  /** An added PDF is looked up by the numbers printed in it. */
  findRefs: boolean;
  /** The template for the note of a text that a book quotes; without it that note has only what is known. */
  quoted: string;
  /** The kinds of notes made while reading. */
  kinds: Kind[];
}

/** Neutral: the reader is given to others. The three types are as in PDF++. */
export const DEFAULTS: Settings = {
  colors: [{ id: 'idea', name: 'Idea', hex: '#19b5b8' }, { id: 'important', name: 'Important', hex: '#ff0000' }, { id: 'concept', name: 'Concept', hex: '#a4c115' }],
  dropRefs: true, noteSide: 'right', opens: 'reader', read: 'eng', head: true, passages: true, bottom: true, glow: 0, lookUp: 'at once', findRefs: true,
  folder: 'References', files: 'References/PDFs', books: '', covers: 'References/covers', bibliography: '', body: '', quoted: '', kinds: DEFAULT_KINDS,
};

/** The kinds the code looks up by their id. */
const NEEDED = ['tag', 'idea', 'concept', 'book', 'chapter'];

export class ReaderSettings extends PluginSettingTab {
  private plugin: LiteratureReaderPlugin;
  constructor(app: App, plugin: LiteratureReaderPlugin) { super(app, plugin); this.plugin = plugin; this.icon = 'book-open-text'; }

  display(): void {
    const el = this.containerEl, p = this.plugin, now = p.prefs();
    el.empty();
    new Setting(el).setName('Highlight types').setDesc('Each has a number key and a colour. The name goes into the callout and its link; highlights that are there keep the name they have.').setHeading();
    const save = (colors: HlColor[]): void => { void p.set({ colors }).then(() => this.display()); };
    inUse(now.colors).forEach((c, n) => {
      const at = now.colors.indexOf(c), last = inUse(now.colors).length === 1;
      new Setting(el).setName(`Key ${n + 1}`).setDesc(c.was ? `Highlights named ${c.was.join(', ')} have this colour too.` : '')
        .addText((t) => {
          t.setValue(c.name);
          t.inputEl.setAttr('aria-label', `Name of type ${n + 1}`);
          // On leaving the field: every letter on the way would become a name of its own.
          t.inputEl.addEventListener('change', () => {
            const next = rename(p.prefs().colors, at, t.getValue());
            if (next) save(next); else { new Notice('This name is empty or belongs to another type.'); t.setValue(p.prefs().colors[at].name); }
          });
        })
        .addColorPicker((k) => k.setValue(c.hex).onChange((hex) => void p.set({ colors: p.prefs().colors.map((x, i) => (i === at ? { ...x, hex } : x)) })))
        .addExtraButton((b) => b.setIcon('x').setTooltip(last ? 'The last type stays' : `Remove ${c.name}. Its highlights keep their colour.`).setDisabled(last).onClick(() => { const next = removeType(p.prefs().colors, c.id); if (next) save(next); }));
    });
    if (inUse(now.colors).length < MOST) {
      let name = '', hex = '#8e7cc3';
      const add = (): void => { const next = addType(p.prefs().colors, name, hex); if (next) save(next); else new Notice(name.trim() ? `${name.trim()} is, or was, the name of another type.` : 'Give the type a name first.'); };
      new Setting(el).setName('Add a type').setDesc('The name of a removed one brings it back.')
        .addText((t) => { t.setPlaceholder('Question').onChange((v) => { name = v; }); t.inputEl.setAttr('aria-label', 'Name of the new type'); t.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } }); })
        .addColorPicker((k) => k.setValue(hex).onChange((v) => { hex = v; }))
        .addButton((b) => b.setButtonText('Add').onClick(add));
    }
    new Setting(el).setName('Reading').setHeading();
    new Setting(el).setName('Leave out reference numbers').setDesc('Raised numbers after a word do not go into the quote. Numbers in brackets stay.').addToggle((t) => t.setValue(now.dropRefs).onChange((dropRefs) => void p.set({ dropRefs })));
    if (!Platform.isMobile) new Setting(el).setName('Side of the note').setDesc('For notes that open from now on.').addDropdown((d) => d.addOptions({ right: 'Right', left: 'Left' }).setValue(now.noteSide).onChange((v) => void p.set({ noteSide: v as Settings['noteSide'] })));
    new Setting(el).setName('Title above the note').setDesc('Literature notes begin with title, authors and where you stopped reading, and their properties show the citation as one row. It is only shown, not written into the note.').addToggle((t) => t.setValue(now.head).onChange((head) => void p.set({ head })));
    new Setting(el).setName('Passages under an idea').setDesc('Below a note, the highlights tagged with it and what you wrote about them. They are only shown, not written into the note.').addToggle((t) => t.setValue(now.passages).onChange((passages) => void p.set({ passages })));
    new Setting(el).setName('One look for the bottom of a note').setDesc('The highlights kept in a literature note, and Obsidian\'s linked mentions, look like those passages. Tags at the end of a highlight show as the colour of its line. Nothing in the note changes.').addToggle((t) => t.setValue(now.bottom).onChange((bottom) => void p.set({ bottom })));
    new Setting(el).setName('Golden glow').setDesc('In the dark theme, a golden light around the letters of a PDF. All the way left is none. Not in the original look.').addSlider((s) => {
      s.setLimits(0, 100, 5).setValue(now.glow).setDynamicTooltip();
      // You see it on the page while you drag; it is kept when you let go.
      s.sliderEl.addEventListener('input', () => p.paint(s.getValue()));
      s.sliderEl.addEventListener('change', () => void p.set({ glow: s.getValue() }));
    });
    if (!Platform.isMobile) new Setting(el).setName('PDFs open in').setDesc('Changes at once. PDFs inside notes and canvases, and PDFs with a password, always use Obsidian\'s viewer.').addDropdown((d) => d.addOptions({ reader: 'Literature Reader', obsidian: 'Obsidian\'s viewer' }).setValue(now.opens).onChange((v) => void p.set({ opens: v as Settings['opens'] })));
    if (!Platform.isMobile) {
      const s = new Setting(el).setName('Languages of scans').setDesc('Looking for Tesseract…').addText((t) => {
        t.setValue(now.read).setPlaceholder('eng'); t.inputEl.setAttr('aria-label', 'Languages of scans');
        t.inputEl.addEventListener('change', () => { void p.scans.tesseract().then((x) => {
          const read = languagesOf(t.getValue(), x?.languages ?? ['eng']);
          t.setValue(read);
          return p.set({ read });
        }); });
      });
      // In braces: a Setting has a `then` of its own, for chaining. Given back out of a promise, it is asked for its answer for ever and Obsidian stands still.
      void p.scans.tesseract().then((t) => { s.setDesc(t ? `Pages without text can be read on this Mac by Tesseract. It has ${t.languages.join(', ')}. Several with a plus, like eng+deu. More languages: brew install tesseract-lang` : 'Pages without text can be read on this Mac by Tesseract, which is not installed. In Terminal: brew install tesseract'); });
    }
    if (p.words) new Setting(el).setName('Meanings of words').setDesc('For one to three selected words. Which dictionaries are asked, and what is sent: Settings > Custom SRS > Languages.').addDropdown((d) => d.addOptions({ 'at once': 'As soon as I select them', asked: 'When I ask (W)', never: 'Never' }).setValue(now.lookUp).onChange((v) => void p.set({ lookUp: v as Settings['lookUp'] })));
    else new Setting(el).setName('Meanings of words').setDesc('Custom SRS looks words up and keeps them. With it installed and on, the pen says what a word means. Everything else here works without it.');
    new Setting(el).setName('References').setDesc('Applies to what you add from now on. What is there stays where it is.').setHeading();
    new Setting(el).setName('Find the reference of a new PDF').setDesc('Sends the DOI, ISBN or arXiv number printed in it to the catalogues as soon as you add it. Off: you are asked which work it is, and nothing is sent before you search. Never the file.').addToggle((t) => t.setValue(now.findRefs).onChange((findRefs) => void p.set({ findRefs })));
    const place = (name: string, desc: string, k: 'folder' | 'files' | 'books' | 'covers' | 'bibliography'): void => {
      new Setting(el).setName(name).setDesc(desc).addText((t) => {
        t.setValue(now[k]).setPlaceholder(DEFAULTS[k]);
        t.inputEl.addClass('pdfr-path');
        // On leaving the field, or every letter on the way would be a folder.
        t.inputEl.addEventListener('change', () => { void p.set({ [k]: t.getValue().trim().replace(/^\/+|\/+$/g, '') || (k === 'bibliography' || k === 'books' ? '' : DEFAULTS[k]) }); });
      });
    };
    place('Literature notes', 'Papers, and everything with a PDF.', 'folder');
    place('Books', 'Books without a PDF. Empty: with the literature notes.', 'books');
    place('PDFs', 'Each in a folder of its own.', 'files');
    place('Covers', '', 'covers');
    place('Bibliography', 'Kept up to date from your notes, for Reference List and pandoc. Empty: no file.', 'bibliography');
    new Setting(el).setName('A new note begins with').setDesc('Below its properties. Books without a PDF begin empty.').addTextArea((t) => { t.setValue(now.body); t.inputEl.rows = 7; t.inputEl.addClass('pdfr-path'); t.inputEl.addEventListener('change', () => { void p.set({ body: t.getValue() }); }); });
    this.kinds(el);
  }

  /** One row for each kind: name, folder, template. */
  private kinds(el: HTMLElement): void {
    const p = this.plugin, all = p.prefs().kinds;
    new Setting(el).setName('New notes').setDesc('Notes made while you read. Each kind has a name, a folder and a template. Its template may ask for today\'s date; with any other command, or without a template, a note gets title, type and created.').setHeading();
    const keep = (at: number, change: Partial<Kind>): void => { void p.set({ kinds: p.prefs().kinds.map((k, i) => (i === at ? { ...k, ...change } : k)) }); };
    const save = (kinds: Kind[]): void => { void p.set({ kinds }).then(() => this.display()); };
    const field = (s: Setting, label: string, value: string, hint: string, done?: (v: string, put: (v: string) => void) => void, on?: (v: string) => void): void => {
      s.addText((t) => {
        t.setValue(value).setPlaceholder(hint); t.inputEl.setAttr('aria-label', label);
        // On leaving the field, or every letter on the way would be a folder.
        if (done) t.inputEl.addEventListener('change', () => { done(t.getValue(), (v) => { t.setValue(v); }); });
        if (on) t.onChange(on);
      });
    };
    all.forEach((k, n) => {
      const s = new Setting(el).setName(`Key ${n + 1}`).setClass('pdfr-kind');
      field(s, `Name of kind ${n + 1}`, k.name, '', (v, put) => { const next = renameKind(p.prefs().kinds, n, v); if (next) save(next); else { new Notice('This name is empty or belongs to another kind.'); put(p.prefs().kinds[n].name); } });
      field(s, `Folder of ${k.name}`, k.folder, 'Top of the vault', (v, put) => { put(pathOf(v)); keep(n, { folder: pathOf(v) }); });
      field(s, `Template of ${k.name}`, k.template, 'No template', (v, put) => {
        const path = pathOf(v);
        put(path); keep(n, { template: path });
        if (path && !templateOf(this.app, path)) new Notice(`There is no note ${path}. Until there is, a new ${k.name} gets title, type and created.`);
      });
      if (!NEEDED.includes(k.id)) s.addExtraButton((b) => b.setIcon('x').setTooltip(`Remove ${k.name}`).onClick(() => { save(p.prefs().kinds.filter((x) => x.id !== k.id)); }));
    });
    const q = new Setting(el).setName('Quoted source').setDesc('The template for the note of a text that a book quotes (S). Text, chapter, verses and source go into it; without a template the note has just these.');
    field(q, 'Template of a quoted source', p.prefs().quoted, 'No template', (v, put) => { put(pathOf(v)); void p.set({ quoted: pathOf(v) }); });
    q.controlEl.querySelector('input')?.addClass('pdfr-path');
    if (all.length >= MOST_KINDS) return;
    const o = { name: '', folder: '', template: '' }, s = new Setting(el).setName('New').setClass('pdfr-kind');
    field(s, 'Name of the new kind', '', 'Name', undefined, (v) => { o.name = v; });
    field(s, 'Folder of the new kind', '', 'Folder', undefined, (v) => { o.folder = v; });
    field(s, 'Template of the new kind', '', 'Template', undefined, (v) => { o.template = v; });
    s.addButton((b) => b.setButtonText('Add a kind').onClick(() => { const next = addKind(p.prefs().kinds, o); if (next) save(next); else new Notice(o.name.trim() ? `${o.name.trim()} is the name of another kind.` : 'Give the kind a name first.'); }));
  }
}
