// Literature Reader: adding a recording. Its note and its place are there at once, the transcript comes later. Every name here is made up.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, notices, obsidian } from './adapter.ts';
import { COLORS, reset, rest } from './literature-reader.ts';
import { vault } from './pdf-vault.ts';

const Reader = (adapter<any>('src/literature-reader/main.ts')).default;
beforeEach(async () => { await reset(); notices.length = 0; });
function start(there: Record<string, string> = {}, more: any = {}) {
  const app = vault(there), p = new Reader(app), asked: any[] = [];
  p.data = {}; p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', folder: 'archive/literature', files: 'files/papers', books: 'books', covers: 'files/books', bibliography: '', body: '## Notes', hears: 'apple', ...more }); p.wire(); p.taken = true;
  app.onPdf = async (v: any) => { v.setWaiting = () => {}; v.state = {}; };
  p.tapes.missing = () => null; p.tapes.start = async (f: any) => { asked.push(f.path); };
  return { app, p, asked, paths: () => [...app.all.keys()].sort() };
}
const SAYS = { title: 'Lamps and keepers', speaker: 'Ada Winter', year: '1998', terms: 'wick' };

test('a recording gets its note, its file with the order in it, and the two are a pair', async () => {
  const s = start(), f = await s.p.adding.addTape('/his/lamps-1.WAV', 'lamps-1.WAV', SAYS);
  await rest(20);
  const md = s.paths().find((x) => x.endsWith('.md'))!, t = s.app.text(md);
  assert.match(f.path, /^files\/recordings\/winter1998lamps\/winter1998lamps\.tape$/); assert.match(md, /^archive\/lamps-and-keepers\.md$/);
  assert.match(t, /\ntape: "\[\[winter1998lamps\.tape\]\]"\n/); assert.match(t, /\n# \[\[winter1998lamps\.tape\|Recording\]\]\n/); assert.match(t, /\[\[Ada Winter\]\]/); assert.match(t, /1998/); assert.match(t, /\[\[lectures\]\]/);
  assert.deepEqual(JSON.parse(s.app.text(f.path)).order, { path: '/his/lamps-1.WAV', language: 'en-US', terms: 'wick' });
  assert.equal(s.p.pairs.noteOf(f).path, md); assert.equal(s.p.pairs.pdfOf(s.app.file(md)).path, f.path); assert.deepEqual(s.asked, [f.path]);
  // It can be cited, though it lies among other notes; those are no references.
  assert.ok(s.p.library.holds(md)); assert.ok(!s.p.library.holds('archive/other.md'));
  // The next one begins with the same speaker and terms.
  assert.deepEqual([s.p.data.speaker, s.p.data.terms], ['Ada Winter', 'wick']);
});
test('two tapes of one speaker, year and title word have two files', async () => {
  const s = start(); await s.p.adding.addTape('/a/1.wav', '1.wav', SAYS); await s.p.adding.addTape('/a/2.wav', '2.wav', { ...SAYS, title: 'Lamps and wicks' });
  assert.equal(s.paths().filter((x) => x.endsWith('.tape')).length, 2); assert.equal(s.paths().filter((x) => x.endsWith('.md')).length, 2);
});
test('a recording for a note that is there: it gets the property, and what you wrote stays', async () => {
  const s = start({ 'n/Talk.md': '---\ntitle: Talk\n---\nhis own\n' }), f = await s.p.adding.addTape('/a/1.wav', '1.wav', { ...SAYS, title: '', speaker: '', year: '' }, s.app.file('n/Talk.md')), t = s.app.text('n/Talk.md');
  await rest(20);
  assert.match(t, /\ntape: "\[\[.*\.tape\]\]"\n/); assert.match(t, /his own\n$/); assert.equal(s.p.pairs.noteOf(f).path, 'n/Talk.md');
});


test('on a phone the recording itself goes beside its transcript, and the Mac is left to write it down', async (c) => {
  Object.assign(obsidian.Platform, { isMobile: true, isPhone: true }); c.after(() => Object.assign(obsidian.Platform, { isMobile: false, isPhone: false }));
  const s = start(), memo: any = new File(['his sound'], 'Memo 3.M4A');
  const f = await s.p.adding.addTape(memo, memo.name, { ...SAYS, terms: '' }); await rest(20);
  assert.deepEqual(s.paths().filter((x) => x.startsWith('files/')), ['files/recordings/winter1998lamps/winter1998lamps as recorded.m4a', 'files/recordings/winter1998lamps/winter1998lamps.tape']);
  assert.deepEqual(JSON.parse(s.app.text(f.path)).order, { path: 'winter1998lamps as recorded.m4a', language: 'en-US' }); assert.deepEqual(s.asked, []);
});

// ---- several files, and links

const ID = 'aB3_d-FgH1k', V = { id: ID, url: `https://www.youtube.com/watch?v=${ID}` };
const says = (status: number, json: any = {}): void => { (obsidian as any).requestUrl = async (o: any) => { asked.push(o.url); return { status, json }; }; }, asked: string[] = [];
beforeEach(() => { asked.length = 0; says(200, { title: 'Ada Winter - Lamps and Keepers (1989)', author_name: 'Old Lamp Tapes' }); });
const fields = (w: any): Record<string, any> => Object.fromEntries(w.contentEl.querySelectorAll('input').map((i: any) => [i.attrs['aria-label'], i]));

test('several files at once are one recording, by number, and the order can be changed', async () => {
  const s = start(); s.p.adding.whereIs = (f: any) => `/his/${f.name}`;
  await s.p.adding.addFiles(['lamps part 10.mp3', 'lamps part 2.mp3', 'lamps part 1.mp3'].map((name) => ({ name, size: 9 })));
  const w = s.p.adding.tape(['lamps part 10.mp3', 'lamps part 2.mp3', 'lamps part 1.mp3'].map((name) => ({ name, size: 9 }))), rows = (): string[] => w.contentEl.querySelectorAll('li span').map((e: any) => e.text);
  assert.deepEqual(rows(), ['lamps part 1.mp3', 'lamps part 2.mp3', 'lamps part 10.mp3']); assert.equal(fields(w).Title.value, 'Lamps');
  w.contentEl.querySelectorAll('li button').find((b: any) => b.attrs['aria-label'] === 'Play earlier: lamps part 10.mp3').fire('click'); assert.deepEqual(rows(), ['lamps part 1.mp3', 'lamps part 10.mp3', 'lamps part 2.mp3']);
  w.contentEl.button('Add').fire('click'); await rest(20);
  const t = JSON.parse(s.app.text(s.paths().find((x) => x.endsWith('.tape'))!)); assert.deepEqual([t.order.path, t.order.and, t.source], ['/his/lamps part 1.mp3', ['/his/lamps part 10.mp3', '/his/lamps part 2.mp3'], 'lamps part 1.mp3 and 2 more']);
  await s.p.adding.addFiles([{ name: 'a.pdf' }, { name: 'b.mp3' }]); assert.match(notices.join(), /one at a time/);
});
test('on a phone all files of a recording go into the vault', async (c) => {
  Object.assign(obsidian.Platform, { isMobile: true, isPhone: true }); c.after(() => Object.assign(obsidian.Platform, { isMobile: false, isPhone: false }));
  const s = start(), memo = (name: string): any => new File([name], name), f = await s.p.adding.addTape([memo('a.mp3'), memo('b.M4A')], ['a.mp3', 'b.M4A'], SAYS); await rest(20);
  assert.deepEqual(JSON.parse(s.app.text(f.path)).order, { path: 'winter1998lamps as recorded.mp3', and: ['winter1998lamps as recorded 2.m4a'], names: ['a.mp3', 'b.M4A'], language: 'en-US', terms: 'wick' }); assert.equal(s.paths().filter((x) => x.includes('as recorded')).length, 2);
});
test('a link becomes a lecture note you can cite, without a file; the same video again opens it', async () => {
  const s = start(), w = s.p.adding.video(V); await rest(5); const f = fields(w);
  assert.deepEqual([f.Title.value, f.Speaker.value, f.Year.value], ['Lamps and Keepers', 'Ada Winter', '1989']); assert.deepEqual(asked, [`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(V.url)}`]);
  w.contentEl.button('Add').fire('click'); await rest(20);
  const md = s.paths().find((x) => x.endsWith('.md'))!, t = s.app.text(md); assert.equal(md, 'archive/lamps-and-keepers.md');
  for (const x of [/\[\[Ada Winter\]\]/, /\[\[lectures\]\]/, /\nyear: 1989\n/, /\nsource: "\[\[Old Lamp Tapes\]\]"\n/, /\nid: winter1989lamps\n/]) assert.match(t, x);
  assert.ok(t.includes(V.url)); assert.ok(!/\ntape:/.test(t)); assert.ok(s.p.library.holds(md)); assert.equal(s.paths().length, 1);
  assert.equal(s.p.adding.video(V), null); assert.match(notices.join(), /already/); assert.equal(s.paths().length, 1);
  // Its file comes later, and both stay in one note.
  await s.p.adding.addTape('/his/1.mp3', '1.mp3', { ...SAYS, title: '', speaker: '', year: '' }, s.app.file(md)); await rest(20); assert.match(s.app.leaves.find((l: any) => l.view.file?.path === md)?.view.editor?.text ?? s.app.text(md), /\ntape: "\[\[winter1989lamps\.tape\]\]"/); assert.equal(s.paths().filter((x) => x.endsWith('.md')).length, 1);
});
test('a video nobody can see, and no network: it says so, and the note can still be made', async () => {
  for (const [set, why] of [[() => says(401), /private or gone/], [() => says(503), /cannot be reached/], [() => { (obsidian as any).requestUrl = async () => { throw new Error('offline'); }; }, /cannot be reached/]] as [() => void, RegExp][]) {
    set(); const s = start(), w = s.p.adding.video(V); await rest(5); assert.match(w.contentEl.textContent, why);
    w.contentEl.button('Add').fire('click'); await rest(5); assert.match(w.contentEl.textContent, /needs a title/); fields(w).Title.value = 'Lamps'; w.contentEl.button('Add').fire('click'); await rest(20); assert.ok(s.paths().includes('archive/lamps.md'));
  }
});
test('what you have typed is not written over by what YouTube says later', async () => {
  let go!: () => void; (obsidian as any).requestUrl = () => new Promise((r) => { go = () => r({ status: 200, json: { title: 'X by Bo Lind', author_name: 'x' } }); });
  const s = start(), w = s.p.adding.video(V), f = fields(w); f.Title.type('My own title'); go(); await rest(5); assert.deepEqual([f.Title.value, f.Speaker.value], ['My own title', 'Bo Lind']);
});
test('a shared note is filled in and keeps what you have in it', async () => {
  const s = start({ 'in/Lamps - YouTube.md': `---\ntitle: Lamps - YouTube\nauthor(s): Old Lamp Tapes\nsource: ${V.url}\nmood: calm\n---\n[Lamps](${V.url})\nhis own thought\n` }), n = s.app.file('in/Lamps - YouTube.md'), w = s.p.adding.video(V, n); await rest(5);
  assert.deepEqual([fields(w).Title.value, fields(w).Speaker.value], ['Lamps and Keepers', 'Ada Winter']); w.contentEl.button('Add').fire('click'); await rest(20);
  const t = s.app.text(n.path); assert.match(t, /his own thought\n$/); assert.match(t, /mood: "calm"/); assert.match(t, /title: "Lamps and Keepers"/); assert.match(t, /\[\[Ada Winter\]\]/); assert.ok(!/author\(s\).*Old Lamp/.test(t)); assert.match(t, /source: "https/); assert.ok(s.p.library.holds(n.path)); assert.equal(s.paths().length, 1);
});
test('an older note of yours with its speaker: that name stands, whoever shared the video', async () => {
  const s = start({ 'n/L.md': `---\ntitle: L\nauthor(s):\n  - "[[Cy Moss]]"\nyear: 1977\nurl: ${V.url}\ntype:\n  - "[[videos]]"\n---\n` }), w = s.p.adding.video(V, s.app.file('n/L.md')); await rest(5);
  assert.equal(fields(w).Speaker.value, 'Cy Moss'); w.contentEl.button('Add').fire('click'); await rest(20); const t = s.app.text('n/L.md'); assert.match(t, /\[\[Cy Moss\]\]/); assert.match(t, /\[\[videos\]\]/); assert.match(t, /id: "moss/);
});
test('a pasted link of a note you shared before makes that note whole', async () => {
  const s = start({ 'in/a.md': `---\nurl: ${V.url}\n---\n` }), w = s.p.adding.video(V); await rest(5); assert.ok(w); w.contentEl.button('Add').fire('click'); await rest(20);
  assert.equal(s.paths().length, 1); assert.match(s.app.leaves.find((l: any) => l.view.file?.path === 'in/a.md')?.view.editor?.text ?? s.app.text('in/a.md'), /\[\[lectures\]\]/);
});
test('a recording of hours goes in piece by piece, whole; closing the window stops it and leaves nothing', async (c) => {
  Object.assign(obsidian.Platform, { isMobile: true, isPhone: true }); c.after(() => Object.assign(obsidian.Platform, { isMobile: false, isPhone: false }));
  const s = start(), all = Uint8Array.from({ length: 20e6 + 7 }, (_, i) => (i * 31) % 251), big = new File([all], 'long.mp3'), parts: number[] = [], sizes: number[] = [];
  const slice = big.slice.bind(big); big.slice = (a?: number, b?: number) => { const x = slice(a, b); sizes.push(x.size); return x; }; big.arrayBuffer = async () => { throw new Error('the whole at once'); };
  await s.p.adding.addTape(big, big.name, SAYS, null, (p: number) => { parts.push(p); return true; }); await rest(20);
  const at = s.paths().find((x) => x.endsWith('as recorded.mp3'))!; assert.ok(Buffer.from(s.app.all.get(at)!.bytes!).equals(Buffer.from(all))); assert.ok(Math.max(...sizes) <= 8e6); assert.deepEqual(parts.map((p) => Math.round(p * 100)), [40, 80]);
  const t = start(), w = t.p.adding.tape(big); fields(w).Title.value = 'Long'; const add = t.app.vault.appendBinary; t.app.vault.appendBinary = async (...a: any[]) => { await add(...a); w.onClose(); };
  w.contentEl.button('Add').fire('click'); await rest(30); assert.deepEqual(t.paths(), []); assert.match(notices.join(), /long\.mp3 was not added/);
});
test('Whisper is offered where it is set up, unticked; names and terms are asked for only with it', async () => {
  const s = start(); s.p.adding.tapes.whisper = () => 'ask'; s.p.adding.whereIs = () => '/his/Lamps.mp3';
  const w = s.p.adding.tape(new File(['x'], 'Lamps.mp3')), box = w.contentEl.querySelector('.pdfr-whisper input'), terms = fields(w)['Names and terms'];
  assert.ok(!box.checked); assert.ok(terms.parentElement.hidden || terms.parentElement.style.display === 'none'); box.checked = true; box.fire('change'); assert.ok(!terms.parentElement.hidden && terms.parentElement.style.display !== 'none');
  terms.value = 'wick'; w.contentEl.button('Add').fire('click'); await rest(20);
  const at = s.paths().find((x: string) => x.endsWith('.tape'))!, { order } = JSON.parse(s.app.text(at)); assert.equal(order.engine, 'whisper'); assert.equal(order.terms, 'wick');
  const plain = start(); plain.p.adding.whereIs = () => '/his/Lamps.mp3'; const v = plain.p.adding.tape(new File(['x'], 'Lamps.mp3')); assert.equal(v.contentEl.querySelector('.pdfr-whisper'), null); assert.equal(fields(v)['Names and terms'], undefined);
});

test('a new recording never takes the name of a sound that lies there', async () => {
  const at = 'files/recordings/winter1998lamps/winter1998lamps', s = start({ [`${at}.m4a`]: 'his own' });
  const f = await s.p.adding.addTape('/x/1.wav', '1.wav', SAYS); await rest(20); assert.equal(f.path, `${at} 2.tape`); assert.equal(s.app.text(`${at}.m4a`), 'his own');
});
test('a note that has a recording already: on a phone nothing of the new one stays behind', async (c) => {
  Object.assign(obsidian.Platform, { isMobile: true, isPhone: true }); c.after(() => Object.assign(obsidian.Platform, { isMobile: false, isPhone: false }));
  const s = start({ 'n/Talk.md': '---\ntitle: Talk\ntape: later, on paper\n---\nhis own\n' }), memo: any = new File(['sound'], 'Memo.m4a'), before = s.paths(); s.app.fileManager.trashFile = (f: any) => s.app.vault.delete(f);
  await assert.rejects(s.p.adding.addTape(memo, memo.name, SAYS, s.app.file('n/Talk.md')), /is not empty/); assert.deepEqual(s.paths(), before);
});
test('whatever kind of sound comes from the phone, it is noticed', () => {
  const heard: Record<string, ((f: any) => void)[]> = {}, app = vault({}); const on = app.vault.on; app.vault.on = (t: string, f: any) => { (heard[t] ??= []).push(f); return on?.call(app.vault, t, f); };
  const p = new Reader(app); p.data = {}; p.wire(); app.workspace.layoutReady = true; let asked = 0; p.tapes.arrived = async () => { asked++; };
  const kinds = ['tape', 'm4a', 'mp3', 'aifc', 'oga', 'm4v', 'WAV']; for (const k of kinds) for (const f of heard.create) f({ path: `a/b as recorded.${k}` }); assert.equal(asked, kinds.length); for (const f of heard.create) f({ path: 'a/b.md' }); assert.equal(asked, kinds.length);
});
