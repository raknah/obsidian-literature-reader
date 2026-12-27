// Literature Reader, the parts that lean on what nobody documents: each is checked at start, and missing means Obsidian's own
// viewer stays. What they do inside Obsidian is not proved here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter } from './adapter.ts';

const { missing } = adapter<{ missing: (app: any) => string[] }>('src/literature-reader/engine.ts');

const app = (o: { registry?: object; on?: string[] } = {}) => ({
  viewRegistry: o.registry ?? { unregisterExtensions() {}, registerExtensions() {} },
  plugins: { enabledPlugins: new Set(o.on ?? []), plugins: {} },
});

test('everything there: nothing is missing', () => assert.deepEqual([...missing(app())], []));
test('a registry without a way to give PDFs up is named', () => assert.deepEqual([...missing(app({ registry: { registerExtensions() {} } }))], ['viewRegistry.unregisterExtensions']));
test('PDF++ on: the reader says so and does not take over', () => assert.deepEqual([...missing(app({ on: ['pdf-plus'] }))], ['PDF++ is on']));

test('tabs with a PDF open change over with the plugin, both ways', async () => {
  const Reader = adapter<{ default: new () => any }>('src/literature-reader/main.ts').default;
  const p = new Reader(), log: string[] = [];
  const leaf = (type: string) => ({ type, getViewState() { return { type: this.type, state: { file: 'a.pdf' } }; }, setViewState(s: any) { log.push(`${this.type}>${s.type}:${s.state.file}`); this.type = s.type; } });
  const leaves = [leaf('pdf'), leaf('markdown')];
  p.data = {}; p.app = { ...app(), workspace: { getLeavesOfType: (t: string) => leaves.filter((l) => l.type === t) } };
  p.takeOver(); p.giveBack();
  assert.equal(log.length, 1); // not before Obsidian has taken the view away
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(log, ['pdf>literature-reader:a.pdf', 'literature-reader>pdf:a.pdf']);
});
test('a tab left open under the old name, pdf-reader, shows its PDF again', async () => {
  const Reader = adapter<{ default: new () => any }>('src/literature-reader/main.ts').default;
  const p = new Reader(), leaf = { type: 'pdf-reader', getViewState() { return { type: this.type, state: { file: 'a.pdf' } }; }, setViewState(s: any) { this.type = s.type; } };
  p.data = {}; p.app = { ...app(), workspace: { getLeavesOfType: (t: string) => [leaf].filter((l) => l.type === t) } };
  p.takeOver(); await new Promise((r) => setTimeout(r, 5));
  assert.equal(leaf.type, 'literature-reader');
});
