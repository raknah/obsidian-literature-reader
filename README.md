# Literature Reader

A reader for [Obsidian](https://obsidian.md) that puts a PDF beside its note: what you mark in the PDF is written into the note, in the same colour. When you write, your citations become a Word file or a PDF in the style you choose.

![A sentence in a PDF is marked, two sentences are written about it, and both appear in the note beside the page, followed by the page number](images/comment.gif)

## What a mark becomes

Select words and press the number of a highlight type. A callout goes under `# Highlights` at the end of the note, in the order of the book. With a tag and a few words of your own, the note reads like this:

```markdown
## Why we walk

A short walk seems to help me restart a stuck problem. [[doe2024walking.pdf#page=12&selection=4,0,6,31|p 12]]

# Highlights

> [!hl|idea] `p 12` [[attention]] [[doe2024walking.pdf#page=12&selection=4,0,6,31&color=idea|↗]]
> Attention returns sooner after a walk than after an hour spent forcing it.
```

The arrow goes back to the passage. Your words go into the note beside the PDF, or else into the literature note's index, never among the passages. Marks are kept only in notes: delete a callout and its mark goes.

![Two passages are marked. The second gets the tag loading. Both stand under Highlights in the note, each with its page](images/mark.gif)

The pen starts with three highlight types: *Idea*, *Important* and *Concept*. You can have up to nine.

## Four kinds of note

- **The literature note** keeps every passage you mark in one source. Above the passages stands your index.
- **A tag** is only a name. The bottom of its note shows every passage you gave it, from every source.
- **Your own notes** hold your words. A *concept* is what one author means, as you understand it. An *idea* is your own, started from the page of a tag.
- **A chapter note** is for a chapter that deserves more than a heading in the literature note.

![The page of the tag loading shows passages from two papers. A new idea is started from it and gets its first sentences](images/idea.gif)

For a chapter, turn its heading into a link, `## 3. [[immersion]]`, and click it. Choose *Chapter*, and the note opens with the author, year, source and tags of the book already filled in. The command *Chapter note* and a right-click on a chapter in the contents do the same.

![In the note of a book, the heading of a chapter is pressed. Its own note opens with author, year, source and tags filled in](images/chapter.gif)

## Keys

| Key | What it does |
| --- | --- |
| `1` to `9` | Mark the selection with that highlight type |
| `[` or `Tab` | Open the fields *Tags* and *My words* |
| `Enter` | In those fields: add the mark |
| `Cmd+Enter` | Add the mark, with a copy of the passage above your words |
| `Shift+Enter` | New line in your words |
| `L` | Put only a link to the passage at your cursor |
| `Q` | Correct which lines the author is quoting |
| `S` | Make a note for a text the author quotes |
| `W` | Keep the selected word (needs Custom SRS) |
| `N` | New concept note |
| `T` | Open or close contents and pages |
| `Z` | Fit the column under the pointer, and back |
| `+` `-` | Larger and smaller text |
| `Cmd+F` | Search the whole document |
| `Cmd+C` | Copy the clean text of the selection |
| `Cmd+Z` | Take back the last thing you did on the page |
| `?` | Show the keys that work now, and hide them |
| `Escape` | Close what is open |

The faint ⌘ in the title bar of the PDF shows the same list when you point at it. `Cmd+/` opens it also while you write. On Windows and Linux, `Ctrl` takes the place of `Cmd`.

Three clicks take a sentence. For a long passage, click its start, then `Shift`-click its end. `Option`-drag boxes a figure or formula, which goes into the note as a picture.

A text the author quotes can have a note too. Select the reference and press `S`: the title is looked up in the book's own list of abbreviations.

![A reference to a verse is selected, a window fills in title, chapter and verse, and a new note opens for the quoted text](images/source.gif)

## Reading

![The contents of a PDF open at the side, a chapter is chosen, and a word is searched for in the whole document](images/contents.gif)

The line at the right is the whole document with your marks on it. The page number is the one printed on the page. Links in the PDF work, with a way back, and the place you stopped at is remembered.

## References

![A DOI is pasted, the paper is found, and its note opens with title, authors, journal and date](images/add.gif)

Press the button with the book and the plus. Choose a PDF, or type a title, author, DOI or ISBN. The plugin fills in the properties of the note and fetches a book cover. *Edit the reference* corrects it.

- **The PDF at once**: type the DOI, press *Add its PDF too* and choose the file, or drop it on the window. It gets the name of the reference.
- **The PDF later**: open the literature note and press *Add PDF* under its title. If the first pages do not name the title, you are told.

New notes and files go to `References`, `References/PDFs` and `References/covers`; you can change this. If you name a bibliography file in the settings, it is kept up to date from your notes, for Reference List and pandoc.

## Exporting an article

![A note with links to two papers is exported. The window shows the text in one citation style and then another, and a Word file is made](images/export.gif)

Write in a note and cite with links to your literature notes. The command *Export article*, also in the menu of the note, makes a **Word file or a PDF** of it, with the citations and the list of references set. Your note is only read.

- **It needs [Pandoc](https://pandoc.org)**, a free program, on your computer (on a Mac: `brew install pandoc`). It is not part of this plugin, and without it the window says so.
- **The window shows a piece of your own text** in the style you are on. Press *Style* to search by journal, publisher or name. Styles on your computer come first; one marked *Downloads* is fetched from the public collection at zotero.org when you take it.
- **References** says how many are cited and which are not complete, and lets you mend them there. You can export without that.

```text
[[@doe2024walking]]                      the work
[[@doe2024walking|p15]]                  with a page
[[@doe2024walking|Doe and colleagues]]   your words, then the year
[[@doe2024walking]] [[@roe2021rest]]     one citation of two works
[@doe2024walking, p. 4]                  Pandoc's own form
```

Type `[@` and a name, a word of the title or the year, and `Enter` puts in the link. This stays off while the plugin Reference List suggests keys itself. The references stand under your heading *References*, or at the end. Links to other notes become plain words. Embedded notes and canvases are left out, and you are told which.

## Scans

![A scanned page is recognised, and a sentence on it can then be selected and marked](images/scan.gif)

A scan is a PDF whose pages are photographs. When at least a fifth of the pages has no text, the reader offers **Recognise text**. It needs [Tesseract](https://github.com/tesseract-ocr/tesseract) on your computer (on a Mac: `brew install tesseract`). English is the default; other languages are a setting, once Tesseract has them. What was read is kept beside the PDF in a `.text.json` file.

## On the phone

You can add books and papers, and *Start reading* opens the PDF in Obsidian's own viewer. **Marking works on the computer only.** This has not yet been tried on a real phone.

## Limits

- **Turn PDF++ off** while this plugin is on. Highlights you made with PDF++ keep working.
- **Tried only on a Mac, by one person.** Windows and Linux have not been tried. The plugin does not look for Tesseract or Pandoc where Windows installs them, so scans and *Export article* do not work there yet.
- **No handwriting recognition.** You can still box handwriting as a picture.
- **Quoted text is guessed** from the layout. It can be wrong in tables, forms and lists, and in scans it is not told apart. `Q` corrects it.
- **PDFs inside notes and canvases, and PDFs with a password**, open in Obsidian's own viewer.
- **Highlights look like cards** only with the Entropic theme. With other themes they have a coloured line and plain words.

## What goes online

Reading, marking and searching send nothing, except looking up a word (below). There is no account, no telemetry and no server of the author's. PDFs are never uploaded.

**References.** When you add a PDF that has no note yet, identifiers printed on its first twelve pages (DOI, ISBN, arXiv number) are sent **without a further press**. The setting *Find the reference of a new PDF* turns this off. When you search for a work, your search words are sent; at first these may come from the file's name, properties or first page. The services are doi.org and the registry it forwards to, PubMed, Crossref, Open Library (also for covers) and Wikipedia. A web link in a PDF opens in your browser when you click it.

**Citation styles.** When you press *Style* in *Export article*, the list of all styles is fetched from zotero.org. When you take one that is not on your computer, its name is sent, and the style is downloaded. *Find it*, beside a reference that is not complete, searches the services above with the author and year of its key, **as soon as you press it**. Your article is never sent.

**Words, only with Custom SRS.** Selecting one to three words looks them up **as soon as you select them**, unless you already have a note for them. The words, never the sentence, go to Wiktionary, and to Wikipedia if Wiktionary has no answer. If Custom SRS's dictionary helper is installed, the Mac's own dictionary is asked first. The setting *Meanings of words* changes this to only when you ask, or never, and Custom SRS has a switch for each source. *Other dictionaries* opens onelook.com with the words in your browser, only when you press it.

**Outside your vault.** A PDF you pick or drop is copied in. Tesseract and Pandoc, if installed, are run on your computer. Pandoc works on a copy of your article in a temporary folder, which is deleted afterwards. The file it makes goes where you say. Styles are looked for in Pandoc's folders and in `Zotero/styles` in your home folder. The clipboard is written to, never read.

## What it does to your files

- The text and pages of a PDF are never changed. A PDF you add is moved to a folder and name of its own, unless you keep it elsewhere in the vault or a canvas uses it.
- It writes highlights, your words and index lines into notes, and creates literature notes and the notes you ask for.
- *Find the reference* fills empty properties and may rename a note that was named by its title only.
- It saves covers, pictures of boxes, scanned text and, if you set one, the bibliography. A citation style you download goes into `.pandoc/` in your vault.
- It never writes inside a canvas.

## Install

Needs Obsidian 1.16.0 or later.

**By hand**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](../../releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/literature-reader/`.
3. Restart Obsidian and turn on **Literature Reader** in *Settings > Community plugins*.

**With [BRAT](https://github.com/TfTHacker/obsidian42-brat)**: *Add beta plugin*, then this repository's address. BRAT also installs updates.

## With Custom SRS

Literature Reader works on its own. With [Custom SRS](https://github.com/raknah/obsidian-custom-srs) 0.5.0 or later installed and on, double-click a word to see its meaning, and press `W` to keep it with its sentence and your reading of it. Custom SRS asks you for it from the same day.

![The word quiescent is selected in a PDF, its meaning appears above it, and one press keeps it to be learnt](images/word.gif)

## Related

- [Custom SRS](https://github.com/raknah/obsidian-custom-srs): brings canvases, facts and words back shortly before you forget them.
- [Canvas Tools](https://github.com/raknah/obsidian-canvas-tools): cards that fit their text, portals, a ruler and an eraser.
- [Entropic](https://github.com/raknah/obsidian-entropic): the theme in the pictures.

Two papers are shown in the pictures, both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with our marks and comments: [Collagen Supplementation on Tendon-Related Structural and Performance Outcomes](https://doi.org/10.3390/jfmk11010130) by Buchalski, Jeanfavre, Altorelli and Leff, 2026, and [Human tendon adaptation in response to mechanical loading](https://doi.org/10.1186/s40798-015-0009-9) by Bohm, Mersmann and Arampatzis, 2015. The other pages are from an essay written for the pictures. Its Sanskrit verses follow the electronic text of [GRETIL](https://gretil.sub.uni-goettingen.de). One passage is from *The Varieties of Religious Experience* by William James.

## Licence

[MIT](LICENSE). See [third-party software](THIRD-PARTY.md).
