import { Notice, Platform, PluginSettingTab, type App, type Setting, type SettingDefinitionGroup, type SettingDefinitionItem, type SettingDefinitionRender } from 'obsidian';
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
  /** The page and the tags of a highlight stand above its words, or below them. */
  pageOnTop: boolean;
  /** The golden light around the letters of a PDF in the dark theme: 0 is none, 100 the most. */
  glow: number;
  /** Folders of literature notes, PDFs, notes of books, and covers and files of books; the bibliography; what a new note begins with. */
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
  dropRefs: true, noteSide: 'right', opens: 'reader', read: 'eng', head: true, passages: true, bottom: true, pageOnTop: true, glow: 0, lookUp: 'at once', findRefs: true,
  folder: 'References', files: 'References/PDFs', books: 'References/Books', covers: 'References/covers', bibliography: '', body: '', quoted: '', kinds: DEFAULT_KINDS,
};

/** The kinds the code looks up by their id. */
const NEEDED = ['tag', 'idea', 'concept', 'book', 'chapter'];

/** One row: what Obsidian's settings search reads, and how its field is drawn. */
const row = (name: string, desc: string, render: (s: Setting) => unknown, more: Partial<SettingDefinitionRender> = {}): SettingDefinitionRender => ({ name, desc, render: (s) => { render(s); }, ...more });
/** What a group is about, above its rows. Obsidian gives a group a heading and no more. */
const about = (desc: string): SettingDefinitionRender => row('', desc, () => {}, { id: 'about', searchable: false });
const group = (heading: string, items: SettingDefinitionRender[]): SettingDefinitionGroup => ({ type: 'group', heading, items });

/**
 * Obsidian draws the page from these rows and finds them in its own settings search. It asks for them when the plugin
 * starts, on every opening and on update(): so nothing is read from the disk before a row is drawn.
 */
export class ReaderSettings extends PluginSettingTab {
  private plugin: LiteratureReaderPlugin;
  constructor(app: App, plugin: LiteratureReaderPlugin) { super(app, plugin); this.plugin = plugin; this.icon = 'book-open-text'; }

  getSettingDefinitions(): SettingDefinitionItem[] { return [this.types(), this.reading(), this.references(), this.kinds()]; }

  private types(): SettingDefinitionGroup {
    const p = this.plugin, { colors } = p.prefs(), used = inUse(colors), last = used.length === 1;
    const save = (next: HlColor[]): void => { void p.set({ colors: next }).then(() => this.update()); };
    const rows = used.map((c, n) => {
      const at = colors.indexOf(c);
      return row(`Key ${n + 1}`, c.was ? `Highlights named ${c.was.join(', ')} have this colour too.` : '', (s) => s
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
        .addExtraButton((b) => b.setIcon('x').setTooltip(last ? 'The last type stays' : `Remove ${c.name}. Its highlights keep their colour.`).setDisabled(last).onClick(() => { const next = removeType(p.prefs().colors, c.id); if (next) save(next); })), { aliases: [c.name, 'Highlight type'] });
    });
    const adding = row('Add a type', 'The name of a removed one brings it back.', (s) => {
      let name = '', hex = '#8e7cc3';
      const add = (): void => { const next = addType(p.prefs().colors, name, hex); if (next) save(next); else new Notice(name.trim() ? `${name.trim()} is, or was, the name of another type.` : 'Give the type a name first.'); };
      s.addText((t) => { t.setPlaceholder('Question').onChange((v) => { name = v; }); t.inputEl.setAttr('aria-label', 'Name of the new type'); t.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } }); })
        .addColorPicker((k) => k.setValue(hex).onChange((v) => { hex = v; }))
        .addButton((b) => b.setButtonText('Add').onClick(add));
    });
    return group('Highlight types', [about('Each has a number key and a colour. The name goes into the callout and its link; highlights that are there keep the name they have.'), ...rows, ...(used.length < MOST ? [adding] : [])]);
  }

  private reading(): SettingDefinitionGroup {
    const p = this.plugin, now = p.prefs(), computer = !Platform.isMobile;
    return group('Reading', [
      row('Leave out reference numbers', 'Raised numbers after a word do not go into the quote. Numbers in brackets stay.', (s) => s.addToggle((t) => t.setValue(now.dropRefs).onChange((dropRefs) => void p.set({ dropRefs })))),
      row('Side of the note', 'For notes that open from now on.', (s) => s.addDropdown((d) => d.addOptions({ right: 'Right', left: 'Left' }).setValue(now.noteSide).onChange((v) => void p.set({ noteSide: v as Settings['noteSide'] }))), { visible: computer }),
      row('Title above the note', 'Literature notes begin with title, authors and where you stopped reading, and their properties show the citation as one row. It is only shown, not written into the note.', (s) => s.addToggle((t) => t.setValue(now.head).onChange((head) => void p.set({ head })))),
      row('Passages under an idea', 'Below a note, the highlights tagged with it and what you wrote about them. They are only shown, not written into the note.', (s) => s.addToggle((t) => t.setValue(now.passages).onChange((passages) => void p.set({ passages })))),
      row('One look for the bottom of a note', 'The highlights kept in a literature note, and Obsidian\'s linked mentions, look like those passages. Tags at the end of a highlight show as the colour of its line. Nothing in the note changes.', (s) => s.addToggle((t) => t.setValue(now.bottom).onChange((bottom) => void p.set({ bottom })))),
      row('Page and tags above a highlight', 'Off: they stand below its words. Nothing in the note changes.', (s) => s.addToggle((t) => t.setValue(now.pageOnTop).onChange((pageOnTop) => void p.set({ pageOnTop })))),
      row('Golden glow', 'In the dark theme, a golden light around the letters of a PDF. All the way left is none. Not in the original look.', (s) => s.addSlider((x) => {
        x.setLimits(0, 100, 5).setValue(now.glow);
        // You see it on the page while you drag; it is kept when you let go.
        x.sliderEl.addEventListener('input', () => p.paint(x.getValue()));
        x.sliderEl.addEventListener('change', () => void p.set({ glow: x.getValue() }));
      })),
      row('PDFs open in', 'Changes at once. PDFs inside notes and canvases, and PDFs with a password, always use Obsidian\'s viewer.', (s) => s.addDropdown((d) => d.addOptions({ reader: 'Literature Reader', obsidian: 'Obsidian\'s viewer' }).setValue(now.opens).onChange((v) => void p.set({ opens: v as Settings['opens'] }))), { visible: computer }),
      row('Languages of scans', 'Pages without text can be read on this Mac by Tesseract.', (s) => this.scans(s), { visible: computer, aliases: ['OCR', 'Text recognition'] }),
      p.words ? row('Meanings of words', 'For one to three selected words. Which dictionaries are asked, and what is sent: Settings > Custom SRS > Languages.', (s) => s.addDropdown((d) => d.addOptions({ 'at once': 'As soon as I select them', asked: 'When I ask (W)', never: 'Never' }).setValue(now.lookUp).onChange((v) => void p.set({ lookUp: v as Settings['lookUp'] }))))
        : row('Meanings of words', 'Custom SRS looks words up and keeps them. With it installed and on, the pen says what a word means. Everything else here works without it.', () => {}),
    ]);
  }

  private scans(s: Setting): void {
    const p = this.plugin;
    s.addText((t) => {
      t.setValue(p.prefs().read).setPlaceholder('eng'); t.inputEl.setAttr('aria-label', 'Languages of scans');
      t.inputEl.addEventListener('change', () => { void p.scans.tesseract().then((x) => {
        const read = languagesOf(t.getValue(), x?.languages ?? ['eng']);
        t.setValue(read);
        return p.set({ read });
      }); });
    });
    // In braces: a Setting has a `then` of its own, for chaining. Given back out of a promise, it is asked for its answer for ever and Obsidian stands still.
    void p.scans.tesseract().then((t) => { s.setDesc(t ? `Pages without text can be read on this Mac by Tesseract. It has ${t.languages.join(', ')}. Several with a plus, like eng+deu. More languages: brew install tesseract-lang` : 'Pages without text can be read on this Mac by Tesseract, which is not installed. In Terminal: brew install tesseract'); });
  }

  private references(): SettingDefinitionGroup {
    const p = this.plugin, now = p.prefs();
    const place = (name: string, desc: string, k: 'folder' | 'files' | 'books' | 'covers' | 'bibliography'): SettingDefinitionRender => row(name, desc, (s) => s.addText((t) => {
      t.setValue(now[k]).setPlaceholder(DEFAULTS[k]);
      t.inputEl.addClass('pdfr-path'); s.controlEl.addClass('pdfr-beside');
      // On leaving the field, or every letter on the way would be a folder.
      t.inputEl.addEventListener('change', () => { void p.set({ [k]: t.getValue().trim().replace(/^\/+|\/+$/g, '') || (k === 'bibliography' || k === 'books' ? '' : DEFAULTS[k]) }); });
    }), k === 'bibliography' ? {} : { aliases: [`Folder of ${name.toLowerCase()}`] });
    return group('References', [
      about('Applies to what you add from now on. What is there stays where it is.'),
      row('Find the reference of a new file', 'Sends the DOI, ISBN or arXiv number in it to the catalogues as soon as you add it. Off: nothing is sent before you search. Never the file.', (s) => s.addToggle((t) => t.setValue(now.findRefs).onChange((findRefs) => void p.set({ findRefs })))),
      place('Literature notes', 'Named by their key, like @moore1993.', 'folder'),
      place('Books', 'Named by their title; the key is an alias, so they are cited like papers. Empty: with the literature notes, by key.', 'books'),
      place('PDFs', 'Each in a folder of its own.', 'files'),
      place('Covers and book files', 'The cover of each book, and its PDF or EPUB in a folder of its own.', 'covers'),
      place('Bibliography', 'Kept up to date from your notes, for Reference List and pandoc. Empty: no file.', 'bibliography'),
      row('A new note begins with', 'Below its properties. Books begin empty.', (s) => s.addTextArea((t) => { t.setValue(now.body); t.inputEl.rows = 7; t.inputEl.addClass('pdfr-path'); t.inputEl.addEventListener('change', () => { void p.set({ body: t.getValue() }); }); })),
    ]);
  }

  /** One row for each kind: name, folder, template. */
  private kinds(): SettingDefinitionGroup {
    const p = this.plugin, all = p.prefs().kinds;
    const keep = (at: number, change: Partial<Kind>): void => { void p.set({ kinds: p.prefs().kinds.map((k, i) => (i === at ? { ...k, ...change } : k)) }); };
    const save = (kinds: Kind[]): void => { void p.set({ kinds }).then(() => this.update()); };
    const field = (s: Setting, label: string, value: string, hint: string, done?: (v: string, put: (v: string) => void) => void, on?: (v: string) => void): void => {
      s.addText((t) => {
        t.setValue(value).setPlaceholder(hint); t.inputEl.setAttr('aria-label', label);
        // On leaving the field, or every letter on the way would be a folder.
        if (done) t.inputEl.addEventListener('change', () => { done(t.getValue(), (v) => { t.setValue(v); }); });
        if (on) t.onChange(on);
      });
    };
    const rows = all.map((k, n) => row(`Key ${n + 1}`, '', (s) => {
      s.setClass('pdfr-kind');
      field(s, `Name of kind ${n + 1}`, k.name, '', (v, put) => { const next = renameKind(p.prefs().kinds, n, v); if (next) save(next); else { new Notice('This name is empty or belongs to another kind.'); put(p.prefs().kinds[n].name); } });
      field(s, `Folder of ${k.name}`, k.folder, 'Top of the vault', (v, put) => { put(pathOf(v)); keep(n, { folder: pathOf(v) }); });
      field(s, `Template of ${k.name}`, k.template, 'No template', (v, put) => {
        const path = pathOf(v);
        put(path); keep(n, { template: path });
        if (path && !templateOf(this.app, path)) new Notice(`There is no note ${path}. Until there is, a new ${k.name} gets title, type and created.`);
      });
      if (!NEEDED.includes(k.id)) s.addExtraButton((b) => b.setIcon('x').setTooltip(`Remove ${k.name}`).onClick(() => { save(p.prefs().kinds.filter((x) => x.id !== k.id)); }));
    }, { aliases: [k.name, 'Kind of note', 'Template', 'Folder'] }));
    const quoted = row('Quoted source', 'The template for the note of a text that a book quotes (S). Text, chapter, verses and source go into it; without a template the note has just these.', (s) => {
      field(s, 'Template of a quoted source', p.prefs().quoted, 'No template', (v, put) => { put(pathOf(v)); void p.set({ quoted: pathOf(v) }); });
      s.controlEl.querySelector('input')?.addClass('pdfr-path'); s.controlEl.addClass('pdfr-beside');
    });
    const adding = row('Add a kind', '', (s) => {
      const o = { name: '', folder: '', template: '' };
      s.setName('New').setClass('pdfr-kind');
      field(s, 'Name of the new kind', '', 'Name', undefined, (v) => { o.name = v; });
      field(s, 'Folder of the new kind', '', 'Folder', undefined, (v) => { o.folder = v; });
      field(s, 'Template of the new kind', '', 'Template', undefined, (v) => { o.template = v; });
      s.addButton((b) => b.setButtonText('Add a kind').onClick(() => { const next = addKind(p.prefs().kinds, o); if (next) save(next); else new Notice(o.name.trim() ? `${o.name.trim()} is the name of another kind.` : 'Give the kind a name first.'); }));
    });
    return group('New notes', [about('Notes made while you read. Each kind has a name, a folder and a template. Its template may ask for today\'s date; with any other command, or without a template, a note gets title, type and created.'), ...rows, quoted, ...(all.length < MOST_KINDS ? [adding] : [])]);
  }
}
