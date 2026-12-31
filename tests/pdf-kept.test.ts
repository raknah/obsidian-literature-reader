// Literature Reader: the highlights kept at the end of a literature note look like the passages under a tag; only the look.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keptIn } from '../src/core/pdf-store.ts';
import { El, page } from './adapter.ts';
import { keptRendered } from '../src/literature-reader/kept.ts';

const HL = '> [!hl|idea] `p 3` [[a]] [[y.pdf#page=3&selection=1,0,1,9|↗]]\n> The verse. #spaced', NOTE = `---\na: b\n---\nMine.\n\n${HL}\n\n---\n\n# Highlights\n\n${HL}\n\n${HL}\n\n# Later\n\n${HL}\n`;

test('where the highlights are kept, and how many: from the rule above to the next heading', () => {
  const k = keptIn(NOTE)!; assert.equal(k.count, 2); assert.equal(NOTE.slice(k.head).split('\n')[0], '# Highlights'); assert.equal(NOTE.slice(k.rule!).split('\n')[0], '---'); assert.ok(NOTE.slice(k.head, k.end).endsWith('#spaced\n\n')); assert.equal(NOTE.slice(k.end).split('\n')[0], '# Later');
  assert.equal(keptIn(`# Highlights\n\n${HL}`)!.rule, null); assert.equal(keptIn('# Highlights\n\nWords.'), null, 'a heading of his own with other things below it'); assert.equal(keptIn(HL), null);
});

/** What Obsidian makes of one block of the note in reading view. */
const block = (make: (el: El) => void, line: number | null): El => { const el = page(); make(el); keptRendered(el as any, { getSectionInfo: () => (line === null ? null : { text: NOTE, lineStart: line, lineEnd: line }) } as any); return el; };
const line = (s: string, from = 0): number => NOTE.slice(0, NOTE.indexOf(s, from)).split('\n').length - 1;
const callout = (el: El): void => { const c = el.createDiv({ cls: 'callout' }); c.dataset.callout = 'hl'; c.setAttr('data-callout', 'hl'); };
test('in reading view the heading, the rule and the callouts of that section are marked, others are not', () => {
  const at = NOTE.indexOf('# Highlights'), h = block((e) => e.createEl('h1', { text: 'Highlights' }), line('# Highlights'));
  assert.ok(h.children[0].hasClass('pdfr-kept-top')); assert.equal(h.children[0].dataset.count, '2'); assert.ok(block((e) => e.createEl('hr'), line('---', 20)).children[0].hasClass('pdfr-kept-rule'));
  assert.ok(block(callout, line('> [!hl', at)).hasClass('pdfr-kept')); assert.ok(!block(callout, line('> [!hl')).hasClass('pdfr-kept')); assert.ok(!block(callout, line('> [!hl', NOTE.indexOf('# Later'))).hasClass('pdfr-kept')); assert.ok(!block(callout, null).hasClass('pdfr-kept'));
});
test('a highlight says by a class what gives it its colour: a link to a note, not to a file, and the tag of the cards', () => {
  const one = (hrefs: string[], tag = ''): El => {
    const el = block((e) => {
      const c = e.createDiv({ cls: 'callout' }); c.dataset.callout = 'hl'; c.setAttr('data-callout', 'hl');
      const t = c.createDiv({ cls: 'callout-title' });
      for (const h of hrefs) t.createEl('a', { cls: 'internal-link', attr: { 'data-href': h } });
      if (tag) c.createDiv({ cls: 'callout-content' }).createEl('p').createEl('a', { cls: 'tag', text: tag, attr: { href: tag } });
    }, null);
    return el.children[0];
  };
  const says = (c: El): string[] => ['pdfr-hl-tagged', 'pdfr-hl-spaced'].filter((x) => c.hasClass(x));
  assert.deepEqual(says(one(['a.pdf#page=3'])), []); assert.deepEqual(says(one(['a.epub#page=3'])), [], 'a book is a file too');
  assert.deepEqual(says(one(['a.pdf#page=3', 'Idea'])), ['pdfr-hl-tagged']);
  assert.deepEqual(says(one(['a.pdf#page=3'], '#spaced')), ['pdfr-hl-spaced']);
  assert.deepEqual(says(one(['a.pdf#page=3'], '#other')), []);
});
