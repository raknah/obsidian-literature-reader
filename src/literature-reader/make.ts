/** Makes a note from one of your templates, with what the literature note says (reading workflow, section 8). A note that is there is never made again or written over; one that is empty, as Obsidian makes it from a link, is filled. */
import { normalizePath, Notice, type App, type MarkdownView, type TFile } from 'obsidian';
import { ALWAYS, bare, plainNote, fileName, chapterProps, fill, known, originOf, sameName, type Kind, type Origin, type Part, type Props } from '../core/note-make.ts';
import { join, today } from './library.ts';
import type { Settings } from './settings.ts';

/** The note at a path that may leave out `.md`. */
export const templateOf = (app: App, path: string): TFile | null => app.vault.getFileByPath(normalizePath(path)) ?? app.vault.getFileByPath(normalizePath(`${path}.md`));
/** Asked for by its key, or as you wrote the property yourself. */
const list = (v: unknown): string[] => (typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v : []).filter((a): a is string => typeof a === 'string').map((a) => a.trim());

export function aliasesOf(app: App, f: TFile): string[] { const p = app.metadataCache.getFileCache(f)?.frontmatter; return [...list(p?.aliases), ...list(p?.alias)].filter(Boolean); }
/** Its title, if it has one. */
const titleOf = (app: App, f: TFile): string => { const t: unknown = app.metadataCache.getFileCache(f)?.frontmatter?.title; return typeof t === 'string' ? t.trim() : ''; };
/** A note as you know it: by its title, if the name of the file is only that title written with hyphens; the title of any other is one more name of it. */
export function namesOf(app: App, f: TFile): { name: string; also: string[] } {
  const title = titleOf(app, f), also = aliasesOf(app, f), slug = (s: string): string => fileName(s, 'hyphens');
  if (!title || title === f.basename) return { name: f.basename, also };
  return slug(title) === slug(f.basename) ? { name: title, also: [f.basename, ...also] } : { name: f.basename, also: [title, ...also] };
}

interface Named { file?: string; aliases?: string[]; /** Links to notes it has to do with. */ related?: string[]; /** Properties that go in even if the template does not ask for them. */ keep?: string[]; /** What is known of a chapter. */ part?: Part; /** Of a concept: the note of its chapter, as a link; the rest is still what `from` says. */ source?: string }
export class Maker {
  private app: App;
  private prefs: () => Pick<Settings, 'kinds'>;
  /** One after the other: the same name twice in a row is one note. */
  private last: Promise<unknown> = Promise.resolve();
  constructor(app: App, prefs: () => Pick<Settings, 'kinds'>) { this.app = app; this.prefs = prefs; }

  kinds(): Kind[] { return this.prefs().kinds; }
  origin(note: TFile): Origin { return originOf(`[[${this.app.metadataCache.fileToLinktext(note, '')}]]`, this.app.metadataCache.getFileCache(note)?.frontmatter); }

  /** The note of this name, wherever it is and however its accents and capitals are; or one that has exactly this as an alias. */
  exists(name: string): TFile | null {
    if (!name.trim()) return null;
    const notes = this.app.vault.getMarkdownFiles(), exact = name.trim().normalize('NFC'), same = notes.filter((f) => sameName(f.basename, name));
    return same.find((f) => f.basename.normalize('NFC') === exact) ?? same[0] ?? notes.find((f) => {
      return aliasesOf(this.app, f).some((a) => a.normalize('NFC') === exact);
    }) ?? null;
  }

  /** `from`: the literature note. `made` is false if there was such a note already. */
  make(kind: Kind, title: string, from: TFile | null, o: Named = {}): Promise<{ note: TFile; made: boolean }> {
    const run = this.last.then(() => this.now(kind, title, from, o));
    this.last = run.catch(() => {});
    return run;
  }
  private async now(kind: Kind, title: string, from: TFile | null, o: Named): Promise<{ note: TFile; made: boolean }> {
    const file = o.file?.trim() ? fileName(o.file, 'as typed') : fileName(title, kind.id === 'concept' ? 'hyphens' : 'as typed');
    const there = this.exists(title) ?? this.exists(file);
    if (there && !await this.empty(there)) return { note: there, made: false };
    const of = kind.id === 'chapter' ? chapterProps(from && this.app.metadataCache.getFileCache(from)?.frontmatter, o.part ?? {}) : null;
    const props = { ...known(kind, title, today(), from && { ...this.origin(from), ...(o.source ? { link: o.source } : {}) }, o.aliases, o.related), ...of?.props }, { text, why } = await this.filled(kind, props, [...ALWAYS, ...o.keep ?? []], of?.more);
    if (there) {
      let made = false;
      // Looked at again at the moment of writing: you may have begun to type.
      await this.app.vault.process(there, (t) => { made = !t.trim(); return made ? text : t; });
      if (made && why) new Notice(`${why} ${there.basename} has title, type and created only.`);
      return { note: there, made };
    }
    if (kind.folder && !await this.app.vault.adapter.exists(normalizePath(kind.folder))) await this.app.vault.createFolder(normalizePath(kind.folder));
    const note = await this.app.vault.create(normalizePath(join(kind.folder, `${file}.md`)), text);
    if (why) new Notice(`${why} ${note.basename} has ${o.keep ? 'title, type, created and its link' : 'title, type and created only'}.`);
    const lost = o.keep?.includes('related') ? o.related?.find((r) => !text.includes(`[[${r}]]`)) : undefined;
    if (lost) new Notice(`The template fills in related itself, so ${note.basename} has no link to ${lost}. Add [[${lost}]] to it.`);
    return { note, made: true };
  }
  /** Nothing in it, saved or not. */
  async empty(note: TFile): Promise<boolean> {
    if (note.extension !== 'md' || note.stat.size > 8) return false;
    const open = this.app.workspace.getLeavesOfType('markdown').map((l) => l.view as MarkdownView).find((v) => v.file === note && v.getMode?.() === 'source');
    return !(open ? open.editor.getValue() : await this.app.vault.cachedRead(note)).trim();
  }
  /** `why`: the template could not be used. `more`: goes in only where the template asks for it. */
  private async filled(kind: Kind, props: Props, always: string[], more: Props = {}): Promise<{ text: string; why?: string }> {
    if (!kind.template) return { text: plainNote(props) };
    const template = templateOf(this.app, kind.template);
    if (!template) return { text: bare(props, always), why: `There is no template ${kind.template}.` };
    const text = fill(await this.app.vault.cachedRead(template), today(), { ...more, ...props }, always);
    return text === null ? { text: bare(props, always), why: `The template ${template.basename} has a command other than today's date.` } : { text };
  }
}
