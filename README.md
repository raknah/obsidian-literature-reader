# Literature Reader

A reader for [Obsidian](https://obsidian.md) that puts a paper, a book or a recorded lecture beside its note: what you mark is written into the note, in the same colour. When you write, your citations become a Word file or a PDF in the style you choose.

**[See it in use](https://raknah.github.io/entropic/literature-reader.html)**: films of the whole way from a marked passage to an idea of your own, with two books. The [documentation](https://raknah.github.io/entropic/docs/reader-start.html) explains every part.

![A sentence in a book by William James is marked and two sentences are written about it. The passage and the reply appear in the note beside the book, with a link back to the chapter](images/comment.gif)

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

At the bottom of a note, the page and the tags of a passage stand above its words. The setting *Page and tags above a highlight* turns this off. Some pictures further down were made before this setting existed and show the old layout.

![Two passages in a book are marked. The first gets the tag analogy. Both stand under Highlights in the note of the book, each with its chapter](images/mark.gif)

The pen starts with three highlight types: *Idea*, *Important* and *Concept*. You can have up to nine.

## Four kinds of note

- **The literature note** keeps every passage you mark in one source. Above the passages stands your index.
- **A tag** is only a name. The bottom of its note shows every passage you gave it, from every source.
- **Your own notes** hold your words. A *concept* is what one author means, as you understand it. An *idea* is your own, started from the page of a tag.
- **A chapter note** is for a chapter that deserves more than a heading in the literature note.

![The page of the tag analogy shows passages from a book on psychology and a book on biology. A new idea is started from it and gets its first sentences](images/idea.gif)

For a chapter, turn its heading into a link, `## 3. [[immersion]]`, and click it. Choose *Chapter*, and the note opens with the author, year, source and tags of the book already filled in. The command *Chapter note* and a right-click on a chapter in the contents do the same.

Once a chapter has a note, the concept notes under its heading come from it: their `source` is the chapter note, and the chapter note names them under `related`. *Link concept notes to their chapters* does this for notes you made earlier. It lists every change and writes nothing before you press the button. A concept note whose `source` is empty or leads elsewhere is left alone.

![In the note of a book, the heading of a chapter is pressed. Its own note opens with author, year and source filled in, and gets a first sentence with a link to the passage](images/chapter.gif)

## Keys

Your words are written in Obsidian's own editor, in live preview as in a note, with your own commands and hotkeys. On a phone a plain field takes its place.

| Key | What it does |
| --- | --- |
| `1` to `9` | Mark the selection with that highlight type |
| `[` or `Tab` | Open the fields for tags and your words |
| `Enter` | In those fields: add the mark |
| `Cmd+Enter` | Add the mark, with a copy of the passage above your words |
| `Shift+Enter` | New line in your words |
| `[[` | In your words: a link to a note |
| `Cmd+B` `Cmd+I` `Cmd+K` | In your words: bold, italic, a web link |
| `L` | Put only a link to the passage at your cursor |
| `Q` | Correct which lines the author is quoting |
| `S` | Make a note for a text the author quotes |
| `W` | Keep the selected word (needs Custom SRS) |
| `N` | New concept note |
| `T` | Open or close contents and pages |
| `Z` | Fit the column under the pointer, and back (PDF only) |
| `A` | Reading options |
| `+` `-` `0` | Larger and smaller text, and the usual size |
| `Cmd+F` | Search the whole document |
| `Cmd+C` | Copy the clean text of the selection |
| `Cmd+Z` | Take back the last thing you did on the page |
| `?` | Show the keys that work now, and hide them |
| `Escape` | Close what is open |

[Recordings](#recordings) have a few keys of their own. The faint ⌘ in the title bar of the page shows the same list when you point at it. `Cmd+/` opens it also while you write. On Windows and Linux, `Ctrl` takes the place of `Cmd`.

Three clicks take a sentence. For a long passage, click its start, then `Shift`-click its end. `Option`-drag boxes a figure or formula, which goes into the note as a picture.

A text the author quotes can have a note too. Select the reference and press `S`: the title is looked up in the book's own list of abbreviations.

![A reference to a verse is selected, a window fills in title, chapter and verse, and a new note opens for the quoted text](images/source.gif)

## Reading

![The contents of a PDF open at the side, a chapter is chosen, and a word is searched for in the whole document](images/contents.gif)

The line at the right is the whole document with your marks on it. The page number is the one printed on the page. Links in the text work, with a way back, and the place you stopped at is remembered.

An **EPUB** runs on from chapter to chapter in the font of the app. A passage from it says the printed page, `p 39`, if the book marks its pages, and otherwise the chapter, `ch 3`. Some books carry a list of the printed page numbers in their text, often after the contents; it is not shown. In a dark theme its drawings, charts and equations turn light on dark, and photographs are only a little darker.

**Reading options** open with `A` or the button with two letters at the top of the page. Every change shows at once, and your marks stay on their words.

- **An EPUB**: size, font, weight, line spacing, column width and paper. *More spacing* has paragraphs, letters, words, a straight or ragged right edge, and dividing words. *Font* lists some that your computer has, and any other can be typed by its name. The book's own fonts are not used. Your choice holds for every EPUB.
- **A PDF**: size, paper, its original look, and *Fit*: text as large as in your notes, the full width, or a whole page. Pinch on a trackpad, or turn the wheel with `Cmd`, to zoom. *Fit* and zooming are remembered for that PDF.
- **Paper** is your theme's, white, sepia or night.

## References

![A DOI is pasted, the paper is found, and its note opens with title, authors, journal and date](images/add.gif)

Press the button with the book and the plus. Choose a PDF or an EPUB, or type a title, author, DOI or ISBN. Names of people you have notes on are offered while you type. The plugin fills in the properties of the note and adds a book's cover. *Edit the reference* corrects it.

![An EPUB is dropped on the window. Its note opens with title, author, year and cover beside the book, and a sentence marked in the book appears in the note with its page](images/book.gif)

- **A book**: an EPUB brings its own title, author and cover, so there is usually nothing to fill in. If the book does not say which picture is its cover, a picture that fills its first page is taken. If a cover is wrong, right-click the right page of a PDF and choose *Use page N as the cover*, or right-click the cover above the note and paste a picture. The note of a book has the title as its name and is cited like a paper.
- **A book you have a note for**: add its file, and that note gets it. What you wrote stays.
- **The file at once**: type the DOI, press *Add its file too* and choose it, or drop it on the window. It gets the name of the reference.
- **The file later**: open the literature note and press *Add PDF or EPUB* under its title. If the first pages do not name the title, you are told.

New notes go to `References` and `References/Books`, files to `References/PDFs` and `References/covers`; you can change this. If you leave the folder for books empty, they are named by their key and stay with the papers. After an update from 0.4 it is empty until you name one. If you name a bibliography file in the settings, it is kept up to date from your notes, for Reference List and pandoc.

## Exporting an article

![A note with links to two papers is exported. The window shows the text in one citation style and then another, and a Word file is made](images/export.gif)

Write in a note and cite with links to your literature notes. The command *Export article*, also in the menu of the note, makes a **Word file or a PDF** of it, with the citations and the list of references set. Your note is only read.

- **It needs [Pandoc](https://pandoc.org)**, a free program, on your computer (on a Mac: `brew install pandoc`, on Windows: `winget install JohnMacFarlane.Pandoc`, on Linux: the package `pandoc`). It is not part of this plugin, and without it the window says so.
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

A scan is a PDF whose pages are photographs. When at least a fifth of the pages has no text, the reader offers **Recognise text**. It needs [Tesseract](https://github.com/tesseract-ocr/tesseract) on your computer (on a Mac: `brew install tesseract`, on Windows: `winget install tesseract-ocr.tesseract`, on Linux: the package `tesseract-ocr` or `tesseract`). English is the default; other languages are a setting, once Tesseract has them. What was read is kept beside the PDF in a `.text.json` file.

## Recordings

Add a sound file as you add a book. Your computer writes down what is said, and the words stand under the player. You mark them like a passage in a book. In the note, the passage has its time, `41:07`, and the arrow goes back to that second.

- **Listen**: `Space` plays and pauses, `←` and `→` go five seconds, `,` and `.` change the speed. A click on a line goes to the beginning of its sentence.
- **Mark what you just heard** with `H`, then the number of a highlight type.
- **Correct a word** with `E`. Suggestions come from your notes, from the recording and from the languages you choose in the settings. The same mistake can be corrected everywhere at once. The transcript itself stays as it was made.
- **Noise**: a second version of the sound has the voice apart from the noise, and a slider goes from one to the other.
- **A lecture on YouTube**: paste its link, and you get a note with title, speaker and link. The video is not downloaded.

What writes it down depends on your computer:

- **A Mac with Apple silicon and macOS 26**: a small program that uses the speech recognition of macOS. Paste this into Terminal. Its code is at [literature-reader-recordings](https://github.com/raknah/literature-reader-recordings).

  ```bash
  curl -fsSL https://raw.githubusercontent.com/raknah/literature-reader-recordings/main/install.sh | sh
  ```

- **Any other computer**: [ffmpeg](https://ffmpeg.org), [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and a model for it. The steps are in the [documentation](https://raknah.github.io/entropic/docs/reader-recordings.html#needs). This has not been tried on Windows, on Linux or on an older Mac.

More about recordings is there too, and under [Correcting a transcript](https://raknah.github.io/entropic/docs/reader-transcript.html).

## On the phone

You can add books and papers. *Start reading* opens a PDF in Obsidian's own viewer, and an EPUB in the reader. **Papers and books are marked on the computer only.** Recordings can be played and marked on the phone too. One you add there is written down when Obsidian is next open on your computer. It is used on one iPhone.

<img src="images/phone.webp" width="300" alt="A chapter of a book on an iPhone, with a sentence that was marked on the computer">

The picture comes from an iPhone simulator, where the buttons at the top and bottom of Obsidian are redrawn after the real ones.

## Limits

- **Turn PDF++ off** while this plugin is on. Highlights you made with PDF++ keep working.
- **Tried only on one Mac and one iPhone, by one person.** Windows, Linux and Android have not been tried. The plugin looks for Tesseract, Pandoc and whisper.cpp where Windows and Linux put them. Pictures may be missing from an article exported on Windows.
- **Recordings are written down in English only.** Names and rare words are often wrong.
- **With Obsidian Sync**, turn on *Sync all other types*, or transcripts do not reach your other devices.
- **No handwriting recognition.** You can still box handwriting as a picture.
- **Quoted text is guessed** from the layout. It can be wrong in tables, forms and lists, and in scans it is not told apart. `Q` corrects it.
- **PDFs inside notes and canvases, and PDFs with a password**, open in Obsidian's own viewer. An EPUB inside a note or canvas shows only its name.
- **A book that a shop has locked** cannot be opened, and you are told.
- **Without this plugin**, a link into an EPUB opens nothing. The words of the passage stay in the note.
- **A figure in an EPUB that mixes photographs and charts** may look like a negative in a dark theme.
- **Highlights look like cards** only with the Entropic theme. With other themes they have a coloured line and plain words.

## What goes online

Reading, listening, marking and searching send nothing, except looking up a word (below). There is no account, no telemetry and no server of the author's. PDFs, EPUBs and recordings are never uploaded, and an EPUB loads nothing from the web. Recordings are written down on your computer.

**References.** When you add a PDF that has no note yet, or an EPUB, identifiers from its first twelve pages (DOI, ISBN, arXiv number), and the ISBN an EPUB carries, are sent **without a further press**. The setting *Find the reference of a new file* turns this off. If none of them leads to the work, words of its title and author, from the file's name, properties or first page, stand in a field. They are sent to Open Library and Crossref when you press *Search for these words*. When you search for a work, the words you type are sent; when you run *Find the reference*, the identifiers and, if they lead nowhere, those words. The services are doi.org and the registry it forwards to, PubMed, Crossref, Open Library (also for covers) and Wikipedia. A web link in a PDF or EPUB opens in your browser when you click it.

**YouTube.** When you paste the link of a video, its address is sent to youtube.com, which answers with the title and the channel. The video opens in your browser only when you press the button.

**Citation styles.** When you press *Style* in *Export article*, the list of all styles is fetched from zotero.org. When you take one that is not on your computer, its name is sent, and the style is downloaded. *Find it*, beside a reference that is not complete, searches the services above with the author and year of its key, **as soon as you press it**. Your article is never sent.

**Words, only with Custom SRS.** Selecting one to three words looks them up **as soon as you select them**, unless you already have a note for them. The words, never the sentence, go to Wiktionary, and to Wikipedia if Wiktionary has no answer. On a Mac, Custom SRS asks the Mac's own dictionary first. The setting *Meanings of words* changes this to only when you ask, or never, and Custom SRS has a switch for each source. *Other dictionaries* opens onelook.com with the words in your browser, only when you press it.

**Outside your vault.** A file you pick or drop is copied in. The plugin starts other programs on your computer, and installs none: `tesseract` for scans, `pandoc` for articles, and for recordings `reader-tape` (the small program above) or `ffmpeg` and `whisper-cli`. They are looked for where your system installs programs. Those for recordings, and the model, are also looked for in the folder `Literature Reader` in `~/Library/Application Support`, `%LOCALAPPDATA%` or, on Linux, `~/.local/share/literature-reader`. A recording is read where it lies and worked on in a temporary folder, which is deleted afterwards. For suggestions while you correct a transcript, the spelling of macOS is asked through `osascript`, which is part of macOS, and the dictionaries of LibreOffice and Hunspell are read. Pandoc works on a copy of your article in a temporary folder, which is deleted afterwards. The file it makes goes where you say. Styles are looked for in Pandoc's folders and in `Zotero/styles` in your home folder. The clipboard is written to when you copy, and when something you marked could not be put in a note. It is read only when you choose *Paste picture as cover*.

## What it does to your files

- The text and pages of a PDF or EPUB are never changed. A file you add is moved to a folder and name of its own, unless you keep it elsewhere in the vault or a canvas uses it. A sound file you add from your computer stays where it is.
- It writes highlights, your words and index lines into notes, and creates literature notes and the notes you ask for.
- It writes `source` in a concept note and `related` in the note of its chapter, when you make either of them or press the button of *Link concept notes to their chapters*.
- *Find the reference* fills empty properties and may rename a note that was named by its title only.
- It saves the sound and the transcript of a recording in `References/recordings`, and your corrections in a file beside them, one for each device.
- It saves covers, pictures of boxes, scanned text and, if you set one, the bibliography. A citation style you download goes into `.pandoc/` in your vault.
- It never writes inside a canvas.

## Install

Needs Obsidian 1.16.0 or later.

1. In Obsidian, open *Settings > Community plugins*. In a new vault, press *Exit Restricted mode* there (in older versions, *Turn on community plugins*).
2. Press *Browse* and search for **Literature Reader**.
3. Press *Install*, then *Enable*.

**By hand**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](../../releases/latest) and put them in `<your vault>/.obsidian/plugins/literature-reader/`. The folder `.obsidian` may be hidden; in Finder on a Mac, press `Cmd+Shift+.` to see it. Restart Obsidian and turn on **Literature Reader** in *Settings > Community plugins*.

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
