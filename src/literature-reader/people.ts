/** Names in the windows: those of your notes are offered while you type, and a guessed name that they write otherwise is said. */
import type { App } from 'obsidian';
import { meant, nameAt, peopleLike, unlinked, type Person } from '../core/people.ts';
import { called } from '../core/note-complete.ts';
import { menu } from './pen.ts';

/** DEFAULT: what a note about a person is called in its property `type`. */
const PERSON = /^(?:entit(?:y|ies)|persons?|people|authors?|figures?|researchers?)$/i, BY = /^(?:author\(s\)|authors?|speakers?)$/i;
const strings = (v: unknown): string[] => [v].flat().filter((x): x is string => typeof x === 'string' && !!x.trim());

/** Everybody who stands as an author by a link, or has a note as a person. */
export function peopleIn(app: App): Person[] {
  const all = new Map<string, Person>(), of = (name: string): Person => { const p = all.get(name) ?? { name, works: 0 }; all.set(name, p); return p; };
  for (const f of app.vault.getMarkdownFiles()) {
    const p = app.metadataCache.getFileCache(f)?.frontmatter as Record<string, unknown> | undefined;
    if (!p) continue;
    const by = new Set<string>();
    for (const [k, v] of Object.entries(p)) if (BY.test(k)) for (const a of strings(v)) if (a.trim().startsWith('[[')) by.add(called(a));
    for (const a of by) if (a) of(a).works++;
    if (strings(p.type).some((t) => PERSON.test(called(t)))) { const one = of(f.basename); one.note = true; one.also = strings(p.aliases); }
  }
  for (const p of all.values()) p.note ||= !!app.metadataCache.getFirstLinkpathDest(p.name, '');
  return [...all.values()];
}

/** Offers names under a field. `many`: one to a line. What it gives back takes the keys of the list, and says whether it did. */
export function offerPeople(field: HTMLInputElement | HTMLTextAreaElement, under: HTMLElement, people: () => Person[], many: boolean, took: () => void): (e: KeyboardEvent) => boolean {
  const list = menu(under, () => {});
  const here = (): [number, number] => nameAt(field.value, field.selectionStart ?? field.value.length, many);
  const offer = (): void => {
    const [from, to] = here(), typed = field.value.slice(from, to).trim(), found = peopleLike(typed, people());
    // Nothing to choose: it is this one already.
    list.show(found.length === 1 && found[0].name === typed ? [] : found.map((p) => ({ text: p.name, small: p.works ? `${p.works} ${p.works === 1 ? 'work' : 'works'}` : undefined, run: () => take(p.name) })));
  };
  const take = (name: string): void => {
    const [from, to] = here(), at = from + name.length;
    field.value = field.value.slice(0, from) + name + field.value.slice(to);
    list.show([]); field.focus(); field.setSelectionRange?.(at, at); list.show([]); took();
  };
  // A click in the list must not take the cursor out of the field.
  under.addEventListener('mousedown', (e) => e.preventDefault());
  field.addEventListener('input', offer); field.addEventListener('blur', () => list.show([]));
  return (e) => (list.step(e.key) || (e.key === 'Enter' && list.open() && list.take())) && (e.preventDefault(), true);
}

/** One line about a name, with what you can do about it. */
export function sayName(into: HTMLElement, text: string, button: string, run: () => void): void {
  const p = into.createEl('p', { cls: 'pdfr-same' });
  p.createSpan({ text }); p.createEl('button', { text: button, attr: { type: 'button' } }).addEventListener('click', run);
}
/** What your notes call each of these names, where it is not the same. */
export const otherwise = (names: string[], people: Person[]): { said: string; name: string; sure: boolean }[] =>
  names.map((n) => ({ said: unlinked(n).trim(), is: meant(n, people) })).filter((x) => x.is).map((x) => ({ said: x.said, ...x.is! }));
