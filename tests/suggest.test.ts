/** Suggestions while a transcript is corrected: plain letters find signs, in every language you have chosen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { asked, fold, listed, LISTS, loose, namesOf, NOTES, SAID, signed, Suggester, wordsOf } from '../src/core/suggest.ts';
import { PACKED } from '../src/core/suggest-words.ts';
import { IAST, unpacked } from '../src/core/tongues.ts';

const EN = await unpacked(PACKED.en), DE = await unpacked(PACKED.de), SA = await unpacked(PACKED[IAST]);

const all = (...extra: [string[], number][]): Suggester => { const s = new Suggester(); for (const l of [EN, DE, SA]) s.add(l, LISTS, l === SA); for (const [w, t] of extra) s.add(w, t); return s; };
const find = (s: Suggester, text: string): string[] => s.find(text, text.length).map((x) => x.word);

test('plain letters find a word in IAST, in the ways people spell it', () => {
  const s = all();
  for (const [typed, word] of Object.entries({ sakti: 'śakti', shakti: 'śakti', kundalini: 'kuṇḍalinī', atman: 'ātman', cakra: 'cakra', chakra: 'cakra', prana: 'prāṇa', susumna: 'suṣumnā', sushumna: 'suṣumnā', krsna: 'Kṛṣṇa', krishna: 'Kṛṣṇa', visnu: 'Viṣṇu', vishnu: 'Viṣṇu', samskara: 'saṃskāra', sanskara: 'saṃskāra', svadhisthana: 'svādhiṣṭhāna', swadhisthana: 'svādhiṣṭhāna', muladhara: 'mūlādhāra', jnana: 'jñāna', puja: 'pūjā', pooja: 'pūjā', rgveda: 'Ṛgveda', rigveda: 'Ṛgveda', upanishad: 'Upaniṣad', moksha: 'mokṣa', hatha: 'haṭha', lakshmi: 'Lakṣmī', bhagavadgita: 'Bhagavadgītā' }))
    if (word === 'cakra' && typed === 'cakra') assert.ok(!find(s, typed).includes('cakra')); else assert.equal(find(s, typed)[0], word, `${typed}: ${find(s, typed)}`);
  // Long before the end of the word.
  assert.equal(find(s, 'the kund')[0], 'kuṇḍalinī'); assert.ok(find(s, 'shak').includes('śakti'));
});
test('plain letters find umlauts and ß; a noun keeps its capital', () => {
  const s = all();
  for (const [typed, word] of Object.entries({ uber: 'über', ueber: 'über', fur: 'für', fuer: 'für', strasse: 'Straße', gross: 'groß', schon: 'schön', schoen: 'schön', gotter: 'Götter', goetter: 'Götter', traume: 'Träume' })) assert.ok(find(s, typed).slice(0, 2).includes(word), `${typed}: ${find(s, typed)}`);
  assert.equal(find(s, 'bewusstsei')[0], 'Bewusstsein');
});
test('English beside them, and only the languages you have chosen', () => {
  assert.ok(find(all(), 'archet').includes('archetype'));
  const en = new Suggester(); en.add(EN, LISTS);
  assert.ok(!find(en, 'kundalini').length); assert.ok(!find(en, 'ueber').length);
});
test('a capital you type is kept, and one the word has too', () => {
  const s = all();
  assert.equal(find(s, 'Kundalini')[0], 'Kuṇḍalinī'); assert.ok(find(s, 'Archet').includes('Archetype')); assert.equal(find(s, 'visnu')[0], 'Viṣṇu');
});
test('what you wrote yourself comes first, then what is said here, then your notes, then the lists', () => {
  const s = all([['kulfi', 'kumbha'], SAID], [['Kunstmann'], NOTES]);
  s.mine(['kuru']);
  assert.deepEqual(find(s, 'ku').slice(0, 4), ['kuru', 'kulfi', 'kumbha', 'Kunstmann']);
  // The plain form is said in the recording: beside it stands the one with signs, before it.
  const t = all([['sakti', 'sake'], SAID]);
  assert.deepEqual(find(t, 'sak').slice(0, 2), ['śakti', 'sakti']);
  s.mine(['sakti']); assert.equal(find(s, 'sakt')[0], 'sakti');
});
test('a name of several words is found from its first word on, and by each of its words', () => {
  const s = all([namesOf(['Robert L. Halden', 'Active imagination', '2026-01-02', 'Anima (Jung)', 'Notes on “things”']), NOTES]);
  assert.ok(find(s, 'with Robert L').includes('Robert L. Halden')); assert.ok(find(s, 'Mr. Hald').includes('Halden'));
  const [x] = s.find('the active im', 13); assert.deepEqual(x, { from: 4, to: 13, word: 'Active imagination' });
  assert.deepEqual(namesOf(['2026-01-02', 'Anima (Jung)']), ['Anima']);
});
test('nothing is suggested for one letter, in the middle of a word, or what stands there already', () => {
  const s = all();
  assert.deepEqual(find(s, 's'), []); assert.deepEqual(s.find('saktix', 5), []); assert.deepEqual(find(s, 'the '), []); assert.deepEqual(find(s, ''), []);
  assert.ok(!find(s, 'śakti').includes('śakti')); assert.ok(find(s, 'śakt').every((w) => w.toLowerCase().startsWith('śakt')));
  assert.equal(s.find('the sakti.', 9)[0].word, 'śakti'); assert.equal(s.find('(sakti', 6)[0].from, 1);
});
test('the words of a recording, and lists of your own', () => {
  assert.deepEqual(wordsOf(['The', 'god.', 'The', 'Jung', 'of', 'the', 'god', 'the', '1950', 'A']).slice(0, 4), ['the', 'god', 'Jung', 'of']);
  assert.deepEqual(listed('\uFEFF# mine\r\nπνεύμα\tspirit\n\n νους \n'), ['πνεύμα', 'νους']);
  const s = new Suggester(); s.add(listed('πνεύμα\nψυχή'), LISTS); assert.deepEqual(find(s, 'πνευ'), ['πνεύμα']);
  assert.deepEqual(signed('The śakti-tattva of Śiva, and *prāṇa*; Käse'), ['śakti-tattva', 'Śiva', 'prāṇa', 'Käse']);
});
test('plain letters find a word in every language that is written with Latin letters', () => {
  const s = new Suggester(); s.add(['école', 'cœur', 'niño', 'coração', 'łódź', 'żółty', 'ışık', 'güneş', 'København', 'Århus', 'sjæl', 'þjóð', 'život', 'őszi', 'șarpe', 'đường', 'ģimene', 'ħobża', 'jalapeño', 'col·legi'], LISTS);
  for (const [typed, word] of Object.entries({ ecol: 'école', coeu: 'cœur', nino: 'niño', coraca: 'coração', lodz: 'łódź', zolt: 'żółty', isik: 'ışık', gunes: 'güneş', kobenh: 'København', koebenh: 'København', aarh: 'Århus', arhu: 'Århus', sjael: 'sjæl', thjod: 'þjóð', zivo: 'život', oszi: 'őszi', sarp: 'șarpe', duong: 'đường', gimen: 'ģimene', hobz: 'ħobża', jalapen: 'jalapeño' })) assert.ok(find(s, typed)[0]?.toLowerCase() === word.toLowerCase(), `${typed}: ${find(s, typed)}`);
  // A sign you type yourself is meant.
  assert.deepEqual(find(s, 'éco'), ['école']); assert.deepEqual(find(s, 'èco'), []);
});
test('words in other scripts are found as they are typed, with and without the accents of Greek and Russian', () => {
  const s = new Suggester(); s.add(['ψυχή', 'άνθρωπος', 'λόγος', 'душа', 'ёлка', 'йога', 'शक्ति', 'शाक्त', 'मन', 'कुण्डलिनी', '사랑', 'נפש', 'نفس', 'మనసు'], LISTS);
  for (const [typed, word] of Object.entries({ ψυχ: 'ψυχή', ανθρωπ: 'άνθρωπος', άνθρ: 'άνθρωπος', λογο: 'λόγος', λόγο: 'λόγος', душ: 'душа', елк: 'ёлка', йог: 'йога', 'शक्': 'शक्ति', 'कुण्ड': 'कुण्डलिनी', נפ: 'נפש', نف: 'نفس', 'మన': 'మనసు' })) assert.equal(find(s, typed)[0], word, `${typed}: ${find(s, typed)}`);
  // The vowel signs of Devanagari are the word, not an ornament.
  assert.ok(!find(s, 'शक्').includes('शाक्त')); assert.notEqual(fold('कि'), fold('की')); assert.equal(fold('सुख'), 'सुख');
});
test('what another source gives stands with the lists, behind your own words, and is not kept', () => {
  const s = new Suggester(); s.add(['psycho'], SAID); const of = (t: string, given: string[]): string[] => s.find(t, t.length, 5, given).map((x) => x.word);
  assert.deepEqual(of('psy', ['psychologue', 'psyché', 'psychologie']), ['psycho', 'psychologue', 'psyché', 'psychologie']); assert.deepEqual(of('psy', []), ['psycho']);
  assert.equal(of('ete', ['êtes-vous', 'éteins', 'été'])[0], 'été', 'the whole word first'); assert.deepEqual(of('Psyc', ['psyché']), ['Psycho', 'Psyché']);
  assert.deepEqual(s.find("l'am", 4, 5, ['amour', 'âme']).map((x) => [x.from, x.word]), [[2, 'amour'], [2, 'âme']]); assert.equal(asked("dell'anim", 9), 'anim'); assert.equal(asked('the ', 4), null); assert.equal(asked('a 19', 4), null);
});
test('titles of notes do not fill the list, and a title is no second way to write the word', () => {
  const s = new Suggester(); s.add(['psychology'], SAID); s.add(['Psychology', 'Psychology of crowds', 'Psychological distance', 'Psychological safety', 'Psyche'], NOTES); s.add(['psychologist', 'psychological'], LISTS);
  const l = find(s, 'psycholog'); assert.equal(l[0], 'psychology'); assert.ok(!l.includes('Psychology')); assert.ok(l.includes('psychologist') && l.includes('psychological')); assert.equal(l.filter((w) => w.includes(' ')).length, 1 + Number(l.length > 4));
  assert.equal(find(s, 'Psycholog')[0], 'Psychology');
});
test('folding keeps what was typed a beginning of what it finds', () => {
  for (const w of SA) { const plain = fold(w); for (let n = 3; n <= plain.length; n++) assert.ok(loose(w).startsWith(loose(plain.slice(0, n))) || /[srpbtdgkcjoe]$|(.)\1/.test(plain.slice(0, n)), `${w} ${plain.slice(0, n)}`); }
});
test('seven hours of speech and a list of 300,000 words: quick at every letter', () => {
  const s = all([wordsOf(Array.from({ length: 52000 }, (_, i) => `word${(i * 7919) % 6000}`)), SAID]), ends = 'abcdefghijklmnopqrstuvwxyz', big = Array.from({ length: 300000 }, (_, i) => `${ends[i % 26]}${ends[(i * 7) % 24]}${i.toString(36)}`);
  const a = performance.now(); for (let i = 0; i < big.length; i += 5000) s.some(big, i, i + 5000); const built = performance.now() - a;
  const times = ['ab', 'kund', 'sak', 'wo', 'word12', 'ueb', 'de'].map((q) => { const b = performance.now(); s.find(q, q.length); return performance.now() - b; });
  console.log(`  built in ${built.toFixed()} ms, a letter at most ${Math.max(...times).toFixed(1)} ms`);
  assert.ok(Math.max(...times) < 150);
});
