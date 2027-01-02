import { Notice, Platform, PluginSettingTab, TFolder, type App, type Setting, type SettingDefinitionGroup, type SettingDefinitionItem, type SettingDefinitionRender } from 'obsidian';
import { addType, inUse, MOST, removeType, rename, type HlColor } from '../core/pdf-colors.ts';
import { addKind, DEFAULT_KINDS, MOST_KINDS, pathOf, renameKind, type Kind } from '../core/note-make.ts';
import { templateOf } from './make.ts';
import { languagesOf } from './scans.ts';
import { lists } from './suggesting.ts';
import { limits, origin } from './tongues.ts';
import { nameOf } from '../core/tongues.ts';
import { modelName } from '../core/hear.ts';
import { files } from '../shared/node.ts';
import { onThis, howToGet, howToGetLanguages } from '../shared/programs.ts';
import { HELPER_LINE, HELPER_PAGE } from './tapes.ts';
import type LiteratureReaderPlugin from './main.ts';

declare const require: (n: 'electron') => { shell: { openPath(p: string): Promise<string> } };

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
  /** Recordings, and the notes of them; empty: beside the folder of the PDFs, and where the folder of literature notes is. */
  recordings: string; lectures: string;
  folder: string; files: string; books: string; covers: string; bibliography: string; body: string;
  /** When the meaning of a selected word is looked up. */
  lookUp: 'at once' | 'asked' | 'never';
  /** What writes down a recording: Apple's recogniser alone, or Whisper to choose beside it, which you set up yourself. */
  hears: 'apple' | 'whisper';
  /** While you correct a transcript, words are suggested in these languages (null: you have not chosen, so it goes by the recording), and from the lists of your own in this folder. */
  suggest: string[] | null; lists: string;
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
  dropRefs: true, noteSide: 'right', opens: 'reader', read: 'eng', hears: 'apple', suggest: null, lists: '', head: true, passages: true, bottom: true, pageOnTop: true, glow: 0, lookUp: 'at once', findRefs: true,
  recordings: '', lectures: '', folder: 'References', files: 'References/PDFs', books: 'References/Books', covers: 'References/covers', bibliography: '', body: '', quoted: '', kinds: DEFAULT_KINDS,
};

/** The kinds the code looks up by their id. */
const NEEDED = ['tag', 'idea', 'concept', 'book', 'chapter'];

/** What a note gets if its template cannot be used (`bare`). */
const least = (type: boolean): string => (type ? 'title, type and created' : 'title and created');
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

  getSettingDefinitions(): SettingDefinitionItem[] { return [this.types(), this.reading(), this.recordings(), this.references(), this.kinds()]; }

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
      row('Languages of scans', `Pages without text can be read ${onThis()} by Tesseract.`, (s) => this.scans(s), { visible: computer, aliases: ['OCR', 'Text recognition'] }),
      p.words ? row('Meanings of words', 'For one to three selected words. Which dictionaries are asked, and what is sent: Settings > Custom SRS > Languages.', (s) => s.addDropdown((d) => d.addOptions({ 'at once': 'As soon as I select them', asked: 'When I ask (W)', never: 'Never' }).setValue(now.lookUp).onChange((v) => void p.set({ lookUp: v as Settings['lookUp'] }))))
        : row('Meanings of words', 'Custom SRS looks words up and keeps them. With it installed and on, the pen says what a word means. Everything else here works without it.', () => {}),
    ]);
  }

  private recordings(): SettingDefinitionGroup {
    const p = this.plugin, now = p.prefs(), computer = !Platform.isMobile, mac = Platform.isMacOS || !computer;
    return group('Recordings', [
      row('Writing recordings down', 'Happens on this computer. Nothing is sent anywhere.', (s) => this.hearing(s), { visible: computer, aliases: ['Transcript', 'Transcribe', 'ffmpeg'] }),
      row('Offer Whisper', `${computer ? '' : 'On a Mac, '}Apple's recogniser writes recordings down, and is enough for most talks. Whisper is better with many names and foreign words, and slower. With this on, you can choose it for each recording you add.${computer ? '' : ' It has to be set up on your computer.'}`, (s) => s.addToggle((t) => t.setValue(now.hears === 'whisper').onChange((on) => void p.set({ hears: on ? 'whisper' : 'apple' }).then(() => this.update()))), { visible: mac }),
      row('Connect Whisper', 'A free program and its model, on this Mac only.', (s) => this.connect(s, false), { visible: computer && Platform.isMacOS && now.hears === 'whisper' }),
      ...this.languages(),
    ]);
  }
  /** The languages words are suggested from: one row for each you have chosen, and one to add another. */
  private languages(): SettingDefinitionRender[] {
    const p = this.plugin, now = p.prefs(), { tongues } = p, his = now.suggest, aliases = ['Auto-complete', 'Autocomplete', 'Suggestions', 'Transcript', 'Dictionary', 'Language'], failed = (e: unknown): void => { console.error('Literature Reader', e); }, found = lists(p.app, now.lists);
    return [
      row('Languages of suggestions', `While you correct a transcript. The words of the recording and the names in your notes are always suggested, in every language. ${his ? 'Beside them, the languages below.' : 'Beside them, as long as you choose nothing here: the language of the recording, or else the one Obsidian speaks.'} ${limits()}`, (s) => {
        // What is here is asked when the page is open, not when the settings are searched.
        s.addDropdown((d) => {
          d.addOption('', 'Add a language…'); d.selectEl.setAttr('aria-label', 'Add a language');
          void tongues.here(true).then((all) => { for (const t of all) if (!his?.includes(t.id)) d.addOption(t.id, t.name); }, failed);
          d.onChange((id) => { if (id) void tongues.chosen(his, '').then(({ on }) => p.set({ suggest: [...new Set([...(his ?? on.map((t) => t.id)), id])] })).then(() => this.update(), failed); });
        });
        if (his) s.addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip('Choose by the recording again').onClick(() => void p.set({ suggest: null }).then(() => this.update())));
      }, { aliases }),
      ...(his ?? []).map((id) => row(nameOf(id), 'Suggested while you correct a transcript.', (s) => {
        void tongues.chosen([id], '').then(({ on: [t] }) => { s.setDesc(t ? origin(t) : `This device has no words of it${found.length ? ', but for what is in your own lists' : ''}. To add some, see “Your own word lists”.`); }, failed);
        s.addExtraButton((b) => b.setIcon('x').setTooltip(`Without ${nameOf(id)}`).onClick(() => void p.set({ suggest: (p.prefs().suggest ?? []).filter((x) => x !== id) }).then(() => this.update())));
      }, { id: `language ${id}`, aliases })),
      row('Your own word lists', `For any other language, or the terms of a subject: a folder in your vault with notes or text files, one word a line, the commonest first. A dictionary of LibreOffice or Firefox works too (.dic with its .aff).${now.lists ? ` In the folder now: ${found.length ? found.map((f) => f.name).join(', ') : 'nothing'}.` : ''}`, (s) => s.addText((t) => {
        t.setValue(now.lists).setPlaceholder('word lists'); t.inputEl.addClass('pdfr-path'); s.controlEl.addClass('pdfr-beside');
        t.inputEl.addEventListener('change', () => { const own = t.getValue().trim().replace(/^\/+|\/+$/g, ''); if (own && !(p.app.vault.getAbstractFileByPath(own) instanceof TFolder)) new Notice(`There is no folder “${own}” in this vault yet.`); void p.set({ lists: own }).then(() => this.update()); });
      }), { aliases }),
    ];
  }
  /** Whether recordings can be written down here, and if not, what is missing. */
  private hearing(s: Setting): void {
    const why = this.plugin.tapes.missing();
    if (!why) s.setDesc(`Everything for it is here. ${Platform.isMacOS ? 'The Mac' : 'Your computer'} does the work itself, and nothing is sent anywhere.`);
    else if (this.plugin.tapes.fits()) this.helper(s);
    else this.connect(s, true);
  }
  /** The Mac's own program: you install it yourself, by one line. */
  private helper(s: Setting): void {
    s.setDesc('A small program does it, and it is not on this Mac yet. Open Terminal, paste this line and press Return. Then press Look again.');
    s.descEl.createEl('p', { cls: 'pdfr-terminal' }).createEl('code', { text: HELPER_LINE });
    s.descEl.createEl('a', { text: 'What it is, and its source', href: HELPER_PAGE, attr: { target: '_blank', rel: 'noopener' } });
    s.addButton((b) => b.setButtonText('Copy').onClick(() => navigator.clipboard.writeText(HELPER_LINE).then(() => { b.setButtonText('Copied'); }, () => { new Notice('It could not be copied. Select the line and copy it.'); })))
      .addButton((b) => b.setButtonText('Look again').onClick(() => this.update()));
  }
  /** What you have to get yourself, step by step, and whether it is there. `sound`: ffmpeg too, where the Mac's own program is not. */
  private connect(s: Setting, sound: boolean): void {
    const t = this.plugin.tapes.tools(), win = Platform.isWin, mac = Platform.isMacOS;
    if (t.whisper && t.model && (t.ffmpeg || !sound)) { s.setDesc(`Connected: ${modelName(t.model)}.`); return; }
    const list = s.descEl.createEl('ol', { cls: 'pdfr-steps' });
    const step = (done: boolean, name: string, say: string, link?: [string, string], line?: string): void => {
      const li = list.createEl('li', { cls: done ? 'is-done' : '' }); li.createEl('b', { text: name }); li.createSpan({ text: done ? ' is here.' : ` ${say}` });
      if (done) return;
      if (line) { li.createSpan({ text: ' ' }); li.createEl('code', { text: line }); }
      if (link) { li.createSpan({ text: ' ' }); li.createEl('a', { text: link[0], href: link[1], attr: { target: '_blank', rel: 'noopener' } }); }
    };
    if (sound) step(!!t.ffmpeg, 'ffmpeg', win || mac ? 'reads the sound. In Terminal:' : 'reads the sound. It comes with your system\'s package manager.', undefined, win ? 'winget install Gyan.FFmpeg' : mac ? 'brew install ffmpeg' : undefined);
    step(!!t.whisper, 'whisper.cpp', mac ? 'hears the words. In Terminal:' : `hears the words. Unpack ${win ? 'whisper-bin-x64.zip' : 'whisper-bin-ubuntu-x64.tar.gz'} into the folder. Not every release has it: take the newest that does.`, mac ? undefined : ['Releases', 'https://github.com/ggml-org/whisper.cpp/releases'], mac ? 'brew install whisper-cpp' : undefined);
    step(!!t.model, 'A model', 'goes into the folder too. Best is ggml-large-v3-turbo.bin (1.6 GB); on a computer without a graphics card ggml-small.en.bin (488 MB) is quicker.', ['Models', 'https://huggingface.co/ggerganov/whisper.cpp/tree/main']);
    s.addButton((b) => b.setButtonText('Open folder').onClick(() => { const at = this.plugin.tapes.folder(); files().mkdirSync(at, { recursive: true }); void require('electron').shell.openPath(at); }))
      .addButton((b) => b.setButtonText('Look again').onClick(() => this.update()));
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
    void p.scans.tesseract().then((t) => { s.setDesc(t ? `Pages without text can be read ${onThis()} by Tesseract. It has ${t.languages.join(', ')}. Several with a plus, like eng+deu. More languages: ${howToGetLanguages()}` : `Pages without text can be read ${onThis()} by Tesseract, which is not installed. ${howToGet('tesseract')}`); });
  }

  private references(): SettingDefinitionGroup {
    const p = this.plugin, now = p.prefs();
    const place = (name: string, desc: string, k: 'folder' | 'files' | 'books' | 'covers' | 'bibliography' | 'recordings' | 'lectures'): SettingDefinitionRender => row(name, desc, (s) => s.addText((t) => {
      t.setValue(now[k]).setPlaceholder(DEFAULTS[k]);
      t.inputEl.addClass('pdfr-path'); s.controlEl.addClass('pdfr-beside');
      // On leaving the field, or every letter on the way would be a folder.
      t.inputEl.addEventListener('change', () => { void p.set({ [k]: t.getValue().trim().replace(/^\/+|\/+$/g, '') || (k === 'bibliography' || k === 'books' || k === 'recordings' || k === 'lectures' ? '' : DEFAULTS[k]) }); });
    }), k === 'bibliography' ? {} : { aliases: [`Folder of ${name.toLowerCase()}`] });
    return group('References', [
      about('Applies to what you add from now on. What is there stays where it is.'),
      row('Find the reference of a new file', 'Sends the DOI, ISBN or arXiv number in it to the catalogues as soon as you add it. Words of its title are sent only when you press the search. Off: nothing is sent before you search. Never the file.', (s) => s.addToggle((t) => t.setValue(now.findRefs).onChange((findRefs) => void p.set({ findRefs })))),
      place('Literature notes', 'Named by their key, like @winter1993.', 'folder'),
      place('Books', 'Named by their title; the key is an alias, so they are cited like papers. Empty: with the literature notes, by key.', 'books'),
      place('PDFs', 'Each in a folder of its own.', 'files'),
      place('Covers and book files', 'The cover of each book, and its PDF or EPUB in a folder of its own.', 'covers'),
      place('Recordings', 'The sound of each recording and its transcript, in a folder of its own. Empty: a folder recordings beside that of the PDFs.', 'recordings'),
      place('Notes of recordings', 'Named by their title. Empty: the folder that holds the one of the literature notes, or that folder itself if it is at the top of the vault.', 'lectures'),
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
        if (path && !templateOf(this.app, path)) new Notice(`There is no note ${path}. Until there is, a new ${k.name} gets its ${least(!!k.type)} only.`);
      });
      if (!NEEDED.includes(k.id)) s.addExtraButton((b) => b.setIcon('x').setTooltip(`Remove ${k.name}`).onClick(() => { save(p.prefs().kinds.filter((x) => x.id !== k.id)); }));
    }, { aliases: [k.name, 'Kind of note', 'Template', 'Folder'] }));
    const quoted = row('Quoted source', 'The template for the note of a text that a book quotes (S). Its title, chapter, verses and source go into it, and the text below. Without a template, or with a command other than today\'s date in it, the note gets all that is known.', (s) => {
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
    return group('New notes', [about(`Notes made while you read. Each kind has a name, a folder and a template. Without a template, a note gets all that is known, such as its source, author and year. A template may ask for today's date. If it has any other command, or is not there, a note gets only its ${least(all.some((k) => !!k.type))}, and you are told.`), ...rows, quoted, ...(all.length < MOST_KINDS ? [adding] : [])]);
  }
}
