/** The reader on a recording: the tape in the top quarter, and below it what is said, which goes along with the voice. */
import { Menu, Notice, Platform, type TFile, type WorkspaceLeaf } from 'obsidian';
import type { Keys, Row } from '../core/keys.ts';
import { bytes, clock, wordNow, type Stretch } from '../core/tape.ts';
import { bare, inOrder, type Again, type Fix, type Of, type Step } from '../core/tape-fixes.ts';
import { asked, Suggester, type Suggestion } from '../core/suggest.ts';
import { nameOf, type Tongue } from '../core/tongues.ts';
import { changed, soundOf, type Sound } from '../core/tape-sound.ts';
import type { Deep } from './epub-engine.ts';
import { EpubView } from './epub-view.ts';
import type { SectionEl } from './epub-section.ts';
import type { Highlight } from './marks.ts';
import { Drafts, type Base, type Draft, type Read } from './corrections.ts';
import { Deck } from './deck.ts';
import { chooseAgain, Mend, showDraft } from './mend.ts';
import type { Picked } from './pen.ts';
import { lists, suggesting } from './suggesting.ts';
import type { Tongues } from './tongues.ts';
import { TapeAudio } from './tape-audio.ts';
import { Recording } from './tape-engine.ts';
import { drawWork, type Tapes } from './tapes.ts';
import { TAPE, type Host } from './view.ts';

/** Seconds: an arrow goes so far; a mark made so soon after a passage has begun means the one before; you hear this much again when the tape goes on after you have typed. */
const STEP = 5, LATE = 2, AGAIN = 1.5;
/** Pixels: from here on the times have a column of their own. */
const SLIM = 520;
/** Milliseconds a finger rests on a word. */
const HOLD = 420;
/** Milliseconds a click waits, in case it is the first of a double one, which takes the word. */
const TWICE = 260;
/** The passage that is said stands here, in parts of the pane; it moves up once it is outside of these. */
const STAND = 0.2, HIGH = 0.06, LOW = 0.62;
const SAID = 'pdfr-said';

/** What a recording is known by, whatever its file is called and whoever wrote it down. */
/** What a finger can rest on to choose words: a passage, or a highlight that lies over it. */
const ON_WORDS = '.pdfr-pass, .pdfr-m';
const aboutOf = (r: Recording): Of => [r.tape.source, r.tape.seconds];

/** A long correction by its two ends: the line at the foot is one line or two. */
const brief = (t: string): string => (t.length > 70 ? `${t.slice(0, 40).trimEnd()} … ${t.slice(-25).trimStart()}` : t);

/** At the end of a sentence: its own full stop is enough. */
const quoted = (t: string, whole = false): string => `“${whole ? t : brief(t)}”${/[.?!…]$/.test(t) ? '' : '.'}`;

export interface TapeHost extends Host {
  tapes: Tapes;
  /** The words of the recording have changed: its marks are found again, and Cmd+Z can take it back. */
  corrected(view: TapeView, undo?: () => Promise<void>): void;
  /** What suggestions come from: languages, and a folder of lists of your own. */
  suggests(): { tongues: Tongues; languages: string[] | null; own: string };
}

export class TapeView extends EpubView {
  readonly noun: string = 'recording';
  /** Five minutes are no chapter: the talk goes on. */
  protected readonly gap: number = 0;
  /** The whole pane; `contentEl` is the part below the tape, so everything of the reader has its place there. */
  private readonly whole: HTMLElement;
  private head: HTMLElement | null = null;
  private deck: Deck | null = null;
  audio: TapeAudio | null = null;
  private url = '';
  /** The passage that is being said, and whether the page goes with it. */
  private now = -1;
  private follows = true;
  private pill: HTMLElement | null = null;
  /** The passages you are taking with H, from one to the other. */
  private taken: [number, number] | null = null;
  /** The tape waits because you are typing. */
  private waits = false;
  private moved = 0;
  /** Your corrections, of all devices; and those that could not be written. */
  private steps: Step[] = [];
  private unsaved: { step: Step; kept?: () => void }[] = [];
  /** Lines of them that cannot be read; devices whose file cannot be read; those of another recording under this name. */
  private broken = 0;
  private missing = '';
  private others: Read['others'] = null;
  /** The passage you are correcting; where the needle stood, and whether the tape goes on afterwards. */
  private mending: { box: Mend; pass: number; at: number; plays: boolean } | null = null;
  private known: Suggester | null = null;
  /** It plays only up to here: a part you want to hear while you correct. */
  private until: number | null = null;

  constructor(leaf: WorkspaceLeaf, host: TapeHost) {
    super(leaf, host);
    this.whole = this.contentEl;
    this.whole.addClass('pdfr-tape');
    this.contentEl = this.whole.createDiv({ cls: 'pdfr-under' });
    this.hear(' ', () => this.toggle());
    this.hear('ArrowLeft', () => this.nudge(-STEP));
    this.hear('ArrowRight', () => this.nudge(STEP));
    this.key('h', () => this.take());
    this.key('f', () => this.along());
    this.key(',', () => this.quicker(-0.1));
    this.key('.', () => this.quicker(0.1));
    this.key('c', () => this.deck?.openSound());
    this.key('e', () => { if (!this.press('e')) this.correct(); });
  }
  /** A control of the tape that you have gone to with the keyboard keeps its own keys; after a click on one, Space plays all the same. Obsidian asks only the first that has the key. */
  private hear(k: string, run: () => void): void {
    this.scope!.register([], k, (e) => {
      const at = e.target as HTMLElement | null;
      if (at?.closest?.('input, textarea, [contenteditable="true"]') || (this.deck?.has(at) && at!.matches(k === ' ' ? ':focus-visible' : '[role="slider"], :focus-visible'))) return;
      run(); return false;
    });
  }
  private get tapes(): Tapes { return (this.host as TapeHost).tapes; }
  getViewType(): string { return TAPE; }
  getIcon(): string { return 'audio-lines'; }
  canAcceptExtension(ext: string): boolean { return ext === 'tape'; }
  private get recording(): Recording { return this.doc as Recording; }
  protected async unpack(data: ArrayBuffer): Promise<Deep> {
    const r = await Recording.open(data), path = this.file?.path;
    this.steps = []; this.unsaved = []; this.broken = 0; this.missing = ''; this.others = null;
    if (path) try {
      const got = await this.tapes.corrections.read(path, aboutOf(r));
      this.broken = got.broken; this.others = got.others; this.misses(got.missing);
      if (got.steps.length) r.correct(this.steps = got.steps);
    } catch (e) { console.error('Literature Reader', e); new Notice('Your corrections of this transcript could not be read. It is shown as it was heard.', 10000); }
    return r;
  }

  /** A file that is there and cannot be read, which a cloud service may cause: whose it is, and that the others are shown. */
  private misses(who: string[]): void {
    const now = who.join(', '), was = this.missing;
    this.missing = now;
    if (now && now !== was) new Notice(`The corrections made on ${who.join(' and on ')} cannot be read now. All others are shown. They are tried again when you open this recording.`, 12000);
  }

  async onOpen(): Promise<void> {
    await super.onOpen();
    // While you write the tape waits, and then says the last words again.
    this.registerDomEvent(this.contentEl, 'focusin', (e) => { if (this.audio?.playing && (e.target as HTMLElement).closest?.('.pdfr-pen') && (e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) { this.waits = true; this.audio.pause(); } });
    // At the window, before what it closes is gone.
    let off = (): void => {};
    const listen = (): void => { off(); const win = this.contentEl.win, f = (e: PointerEvent): void => this.lowered(e); win.addEventListener('pointerdown', f, { capture: true }); off = () => win.removeEventListener('pointerdown', f, { capture: true }); };
    listen(); this.register(() => off());
    // The tab can be moved to a window of its own, and back.
    const stays = this.contentEl.onWindowMigrated?.(listen); if (stays) this.register(stays);
    this.registerDomEvent(this.contentEl, 'click', (e) => this.pressed(e));
    this.registerDomEvent(this.contentEl, 'contextmenu', (e) => this.menuOn(e));
    this.touches();
  }

  async onLoadFile(file: TFile): Promise<void> {
    this.clear();
    if (this.tapes.waiting(file, await this.app.vault.read(file))) { this.work(file); return; }
    this.whole.removeClass('is-waiting');
    await super.onLoadFile(file);
    if (this.file === file && this.doc) await this.thread(file);
  }
  /** It is being written down, or that was stopped: what is going on, in place of the page. */
  work(file = this.file): void {
    if (!file) return;
    this.whole.addClass('is-waiting');
    this.contentEl.empty(); this.contentEl.addClass('pdfr');
    drawWork(this.contentEl, this.tapes, file);
  }
  /** It has no transcript, or no sound, yet. */
  get wants(): boolean { return this.whole.hasClass('is-waiting') || this.mute; }
  private mute = false;
  /** Its transcript is there now. */
  async again(): Promise<void> { const f = this.file; if (f) { await this.onUnloadFile(); await this.onLoadFile(f); } }
  async onUnloadFile(): Promise<void> {
    // What you were typing is kept.
    this.mending?.box.leave();
    if (this.doc && this.audio) { this.audio.pause(); this.remember(); }
    this.clear();
    await super.onUnloadFile();
  }
  private clear(): void {
    this.owed = false;
    this.mending = null; this.known = null; this.until = null; this.asks = null; this.choosing?.();
    this.mute = false; this.down = null; this.toThere = null; this.contentEl.win.clearTimeout(this.soon);
    this.deck?.drop(); this.deck = null;
    this.audio?.drop(); this.audio = null;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = ''; this.head?.remove(); this.head = null; this.pill = null; this.now = -1; this.follows = true; this.taken = null; this.waits = false;
  }

  private async thread(file: TFile): Promise<void> {
    const doc = this.recording, t = doc.tape, gone = (): boolean => this.doc !== doc;
    const top = this.head = this.whole.createDiv({ cls: 'pdfr-top' });
    this.whole.prepend(top);
    // While you correct, a press on the tape leaves the keyboard in your field.
    this.registerDomEvent(top, 'mousedown', (e) => { if (this.mending && !(e.target as HTMLElement).closest?.('input')) e.preventDefault(); });
    for (const e of ['wheel', 'touchmove'] as const) this.registerDomEvent(this.scroll, e, (x) => { if (!(x as WheelEvent).ctrlKey && !(x as WheelEvent).metaKey) this.strays(); }, { passive: true });
    this.registerDomEvent(this.scroll, 'keydown', (e) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) this.strays(); });
    const sound = this.sound(), audio = this.audio = new TapeAudio(sound);
    audio.onTime = (at) => this.said(at);
    audio.onState = () => { this.whole.toggleClass('is-along', this.follows && audio.playing); if (audio.playing) { this.waits = false; this.goAlong(true); } this.remember(); };
    this.deck = new Deck({
      into: top, audio, title: this.getDisplayText(), seconds: t.seconds, rate: t.rate, raw: bytes(t.raw), clean: bytes(t.clean), cleaned: t.cleaned !== false, sound,
      words: (at) => doc.around(at), onSeek: (at) => this.seek(at), onSound: (s) => this.setSound(s), onMark: () => this.take(), onStretch: (a, b) => this.choose(doc.between(a, b)),
      curve: this.host.data.curve !== false, onCurve: (on) => { this.host.data.curve = on; this.host.later(); },
    });
    this.deck.setPassages(doc.all.map((p) => ({ from: p.from, to: p.to })));
    this.colours();
    this.onResize();
    this.owed = true; if (!this.askDraft()) this.more();
    if ((this.others?.n ?? 0) !== (this.state.others ?? 0)) { this.state.others = this.others?.n ?? 0; this.host.later(); if (this.others) new Notice(`${this.others.n} corrections beside this recording were made on another one, “${this.others.name}”. They are kept, and not shown here.`, 12000); }
    if (this.broken !== (this.state.broken ?? 0)) { this.state.broken = this.broken; this.host.later(); if (this.broken) new Notice(`${this.broken} of your corrections of this transcript cannot be read, as after a write that was cut off. All others are in place.`, 10000); }
    const was = this.state.at ?? 0;
    audio.seek(was); this.said(was, false);
    try {
      // A phone plays it from the vault as it goes; on a computer that address is another origin's, and its sound would be silent here.
      const got = Platform.isMobile ? await this.tapes.address(file) : await this.tapes.sound(file);
      if (gone()) return;
      if (typeof got !== 'string') { this.url = URL.createObjectURL(got); this.deck?.setFile(got); }
      await audio.load(typeof got === 'string' ? got : this.url);
      if (!gone()) { audio.seek(this.state.at ?? was); this.said(this.state.at ?? was, false); }
    } catch (e) { if (gone()) return; this.mute = true; console.error('Literature Reader', e); this.say(`The sound of this recording is not there: ${file.basename}.m4a belongs beside ${file.name}. Its words can still be read.`); }
  }

  // ---- how it sounds: each tape its own way, a new one like the last

  private sound(): Sound { return soundOf(this.state.sound ?? this.host.data.sound); }
  private setSound(s: Sound): void { this.state.sound = this.host.data.sound = changed(s); this.audio?.set(s); this.host.later(); }
  private quicker(by: number): void {
    const s = this.sound(), speed = Math.round(Math.min(2.5, Math.max(0.5, s.speed + by)) * 10) / 10;
    if (speed !== s.speed) { this.setSound({ ...s, speed }); this.deck?.setSound(this.sound()); }
  }

  // ---- hearing

  toggle(): void { const a = this.audio; this.until = null; if (!a) return; if (a.playing) a.pause(); else void a.play(); }
  nudge(by: number): void { if (this.audio) this.seek(this.audio.time + by); }
  /** To a moment; the page goes there too. */
  seek(at: number): void {
    if (!this.audio || !this.doc) return;
    this.until = null;
    this.audio.seek(Math.min(Math.max(0, at), this.recording.tape.seconds));
    this.follows = true; this.said(this.audio.time, true, true); this.offer();
  }
  /** Where the mouse went down on the words, if a click there can mean *go there*. The reader catches the pointer, so the click itself no longer knows what it was on. */
  private down: { x: number; y: number } | null = null;
  private soon = 0;
  private toThere: (() => void) | null = null;
  private lowered(e: PointerEvent): void {
    this.contentEl.win.clearTimeout(this.soon); this.toThere = null;
    this.ends = !!this.mending;
    const on = e.target as HTMLElement, plain = e.pointerType !== 'touch' && !e.button && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey;
    // A click that closes something, or opens a mark, has done what it was for.
    this.down = plain && on.closest?.('.pdfr-pass') && this.contentEl.contains(on) && !on.closest('.pdfr-time, [data-mark], button, a') && !this.whole.querySelector('.pdfr-pen, .pdfr-look, .pdfr-deck-speeds, .pdfr-mend, .pdfr-again') ? { x: e.clientX, y: e.clientY } : null;
  }
  /** A click on a line goes to where its sentence begins. What plays plays on from there; what stands still stays still. */
  private toLine(e: MouseEvent): void {
    const d = this.down; this.down = null;
    if (!d || e.detail !== 1 || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) return;
    const at = this.wordAt(d.x, d.y), doc = this.recording;
    if (!at) return;
    const to = doc.lineAt(at.s.page, { item: at.w.item, offset: at.w.from });
    this.toThere = () => { this.toThere = null; if (this.doc === doc && !this.whole.querySelector('.pdfr-pen')) this.seek(to); };
    this.soon = this.contentEl.win.setTimeout(() => this.toThere?.(), TWICE);
  }
  /** The time beside a passage is a button; with Cmd any word is. */
  private pressed(e: MouseEvent): void {
    // A click that ends a correction has done what it was for, and one in its field is the field's.
    if (this.mending || (this.ends && (e.target as HTMLElement).closest?.('.pdfr-scroll'))) { this.ends = false; return; }
    const time = (e.target as HTMLElement).closest?.<HTMLElement>('.pdfr-time'), p = time ?? (e.metaKey || e.ctrlKey ? this.pageAt(e.clientY) : null);
    if (!p || !this.doc) { if (this.touched) this.tapped(e); else if (this.doc) this.toLine(e); return; }
    if (time) { this.seek(Number(time.dataset.at)); if (!this.audio?.playing) this.toggle(); return; }
    const s = p as SectionEl, r = s.sheet.getBoundingClientRect(), w = s.words()[s.near((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)];
    if (w) this.seek(this.recording.time(s.page, { item: w.item, offset: w.from }));
  }

  // ---- by touch: a finger moves the page, so it marks only after it has rested on a word, or with a handle

  private touched = false;
  get byTouch(): boolean { return this.touched; }
  /** Of a passage taken by touch, only this sentence. */
  private narrow = false;
  /** With the keyboard up a phone has room for one of them, and the tape waits while you write. */
  private forKeyboard(on: boolean): void { if (Platform.isPhone && on !== this.whole.hasClass('is-writing')) { this.whole.toggleClass('is-writing', on); this.replace(); } }
  private touches(): void {
    const el = this.contentEl, field = 'input, textarea, [contenteditable="true"]';
    this.registerDomEvent(el, 'focusin', (e) => { const on = e.target as HTMLElement; if (on.closest?.('.pdfr-pen, .pdfr-mend') && on.closest(field)) this.forKeyboard(true); });
    // From the tags to the comment you still write.
    this.registerDomEvent(el, 'focusout', (e) => { const to = e.relatedTarget as HTMLElement | null; if (!to?.closest?.('.pdfr-pen, .pdfr-mend')) this.forKeyboard(false); });
    // The keyboard takes half of the pane a moment after the pen has found its place: once more, or the comment is hidden behind it.
    if (Platform.isPhone) { const room = new (el.win as Window & { ResizeObserver: typeof ResizeObserver }).ResizeObserver(() => { if (this.pen && this.whole.hasClass('is-writing')) this.replace(); }); room.observe(el); this.register(() => room.disconnect()); }
    let timer = 0, x = 0, y = 0, was = false, by = 0, win = el.win;
    const over = (): void => { win.clearTimeout(timer); timer = 0; };
    this.registerDomEvent(el, 'pointerdown', (e) => {
      // A second finger: you scroll or pinche with two, or it has slipped onto the page while the first one selects.
      if (e.pointerType === 'touch' && e.isPrimary === false) { over(); return; }
      this.touched = e.pointerType === 'touch'; was = false; over();
      if (!this.touched || !this.doc || !(e.target as HTMLElement).closest?.(ON_WORDS) || (e.target as HTMLElement).closest('.pdfr-time')) return;
      x = e.clientX; y = e.clientY; by = e.pointerId; win = el.win;
      timer = win.setTimeout(() => { timer = 0; was = this.selecting?.hold(x, y, by) ?? false; if (was) this.taken = null; }, HOLD);
    }, { capture: true });
    this.registerDomEvent(el, 'pointermove', (e) => { if (timer && e.pointerId === by && Math.hypot(e.clientX - x, e.clientY - y) > 8) over(); }, { capture: true });
    for (const t of ['pointerup', 'pointercancel'] as const) this.registerDomEvent(el, t, over, { capture: true });
    // The click that ends a long press, and a double one, mean nothing more.
    this.registerDomEvent(el, 'click', (e) => { if (was) { was = false; e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true });
    this.registerDomEvent(el, 'dblclick', (e) => { if (this.touched) e.stopPropagation(); }, { capture: true });
    this.registerDomEvent(el, 'contextmenu', (e) => { if (this.touched && (e.target as HTMLElement).closest?.(ON_WORDS) && !(e.target as HTMLElement).closest('.pdfr-mend')) e.preventDefault(); }, { capture: true });
  }
  private wordAt(x: number, y: number): { s: SectionEl; w: { item: number; from: number; to: number } } | null {
    const s = this.pageAt(y) as SectionEl | null, r = s?.sheet.getBoundingClientRect(), w = s && r ? s.words()[s.near((x - r.left) / r.width, (y - r.top) / r.height)] : undefined;
    return s && w ? { s, w } : null;
  }
  /** The passage under the pointer; null if it is on none. A highlight lies over the words, beside their passage in the page and not in it. */
  private passOf(e: MouseEvent): number | null {
    const on = e.target as HTMLElement, pass = on.closest?.<HTMLElement>('.pdfr-pass');
    if (pass) return Number(pass.dataset.pass);
    const at = on.closest?.('.pdfr-m') ? this.wordAt(e.clientX, e.clientY) : null, i = at ? this.recording.all.findIndex((p) => p.page === at.s.page && p.item === at.w.item) : -1;
    return i < 0 ? null : i;
  }
  /** A tap on a highlight opens it, whatever else is chosen. Elsewhere it takes the passage; one on another takes all between; one more inside leaves the sentence, and then nothing. While a highlight is open, or words you chose yourself, a tap beside them only lets go. */
  private tapped(e: MouseEvent): void {
    const on = e.target as HTMLElement;
    if (on.closest('.pdfr-pen, button, .pdfr-field, .pdfr-look') || this.held()) return;
    const mark = on.closest<HTMLElement>('.pdfr-m')?.dataset.mark;
    if (mark) { this.unpick(); this.edit(mark); return; }
    const i = this.passOf(e);
    if (i === null) { if (on.closest('.pdfr-scroll')) { this.taken = null; this.unpick(); } return; }
    const t = this.busy() ? this.taken : null;
    if (!t && this.pen) { this.unpick(); return; }
    if (t && i >= t[0] && i <= t[1]) {
      const at = t[0] === t[1] && !this.narrow ? this.wordAt(e.clientX, e.clientY) : null, s = at && this.recording.sentenceAt(this.recording.time(at.s.page, { item: at.w.item, offset: at.w.from }) + 0.01, i), p = this.recording.all[i];
      if (!s) { this.taken = null; this.unpick(); return; }
      this.choose([{ page: p.page, range: { from: { item: p.item, offset: s.from }, to: { item: p.item, offset: s.to } } }], true);
      this.taken = [i, i]; this.narrow = true;
      return;
    }
    const all: [number, number] = t ? [Math.min(t[0], i), Math.max(t[1], i)] : [i, i];
    this.choose(this.recording.these(...all), true);
    this.taken = all;
  }

  /** The needle stands here. */
  private said(at: number, kept = true, move = false): void {
    const doc = this.recording, i = doc.passageAt(at + 0.05), other = i !== this.now;
    this.now = i;
    if (this.until !== null && at >= this.until) { this.until = null; this.audio?.pause(); }
    // What you hear while you correct is not where you are.
    if (kept && !this.mending) this.remember(at);
    this.whole.toggleClass('is-along', this.follows && !!this.audio?.playing);
    if (other && this.deck) this.deck.now = i < 0 ? null : i;
    this.show(at, other);
    if ((other || move) && this.follows) this.bring();
    if (!this.follows) this.offer();
  }
  private remember(at = this.audio?.time ?? 0): void {
    this.state.at = Math.round(at * 10) / 10;
    // On the disk now and then, not with every word.
    if (Math.abs(at - this.moved) > 5 || !this.audio?.playing) { this.moved = at; this.tell(); this.host.later(); }
  }
  /** Where you are in a talk is where its needle stands. */
  protected tell(): void { super.tell(); if (this.state.at !== undefined) this.state.label = clock(this.state.at); }
  /** The passage stands out whole, and in it the sentence that is being said. */
  private show(at: number, other: boolean): void {
    const e = this.passageEl(this.now), doc = this.recording;
    if (other || (e && !e.hasClass('is-now'))) { for (const x of Array.from(this.inner.querySelectorAll('.pdfr-pass.is-now'))) x.removeClass('is-now'); e?.addClass('is-now'); }
    const p = doc.all[this.now], marks = (this.contentEl.win as unknown as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights, New = (this.contentEl.win as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (p && e) e.style.setProperty('--pdfr-part', String(Math.round(Math.min(1, Math.max(0, (at - p.from) / Math.max(0.1, p.to - p.from))) * 200) / 200));
    if (!marks || !New) return;
    const s = p && e && at <= p.to + 0.6 ? doc.sentenceAt(at, this.now) : null, key = s ? `${this.now} ${s.from}` : '';
    if (key === this.sentence && !other) return;
    this.sentence = key;
    const r = s && (this.shown(p.page) as SectionEl | null)?.range(p.item, s.from, s.to);
    if (r) marks.set(SAID, new New(r)); else marks.delete(SAID);
  }
  private sentence = '';
  private passageEl(i: number): HTMLElement | null { const p = this.recording.all[i]; return p ? (this.shown(p.page)?.sheet.querySelector<HTMLElement>(`.pdfr-pass[data-pass="${i}"]`) ?? null) : null; }
  protected inked(): void { super.inked(); this.adrift(); if (this.audio) { this.sentence = ''; this.show(this.audio.time, true); } }

  // ---- the page goes along, until you scroll

  private goAlong(on: boolean): void { if (on && this.selecting?.gone) this.unpick(); if (on === this.follows && on) { this.offer(); return; } this.follows = on; if (on) this.bring(); this.offer(); }
  along(): void { if (this.doc && this.audio) { this.goAlong(true); this.bring(true); } }
  /** So that you see where it is said. */
  private bring(asked = false): void {
    if (!this.doc || (!asked && this.busy()) || this.now < 0) return;
    const e = this.passageEl(this.now), h = this.scroll.clientHeight - (parseFloat(this.scroll.win.getComputedStyle(this.scroll).scrollPaddingBottom) || 0);
    if (!e) { const s = this.recording.spot(this.recording.all[this.now].from); void super.go(s.page, s.y); return; }
    const r = e.getBoundingClientRect(), top = r.top - this.scroll.getBoundingClientRect().top;
    if (top >= h * HIGH && Math.min(top + r.height, top + h * 0.5) <= h * LOW) return;
    const to = this.scroll.scrollTop + top - h * STAND;
    this.scroll.scrollTo({ top: Math.max(0, to), behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || Math.abs(top) > h * 2 ? 'auto' : 'smooth' });
  }
  /** You move the page yourself. */
  private strays(): void { if (this.follows && this.audio) { this.follows = false; this.whole.removeClass('is-along'); this.offer(); } }
  /** One button, while the voice is somewhere else than the page. */
  private offer(): void {
    const e = this.follows ? null : this.passageEl(Math.max(0, this.now)), pane = this.follows ? null : this.scroll.getBoundingClientRect(), r = e?.getBoundingClientRect(), seen = !!r && !!pane && r.bottom > pane.top + 20 && r.top < pane.bottom - 20;
    if (this.follows || seen || !this.audio) { this.pill?.remove(); this.pill = null; return; }
    const text = `Back to the voice, ${clock(this.audio.time)}`;
    if (!this.pill) { this.pill = this.contentEl.createEl('button', { cls: 'pdfr-return pdfr-voice', attr: { 'aria-keyshortcuts': 'f' } }); this.pill.addEventListener('click', () => { this.along(); this.scroll.focus({ preventScroll: true }); }); }
    if (this.pill.textContent !== text) this.pill.setText(text);
  }
  /** You go somewhere yourself. While the tape is still, its needle goes too: Space then plays what you see. */
  async jump(page: number, y?: number): Promise<void> {
    const playing = !!this.audio?.playing, at = this.recording.time(page, this.spotAt(page, y ?? 0));
    if (playing) this.follows = false; else if (this.audio) { this.audio.seek(at); this.said(at, true); }
    await super.jump(page, y);
    this.offer();
  }

  // ---- marking

  /** The passage that is said, or the one just said; once more, and the one before it too. */
  take(): void {
    if (!this.doc || !this.audio) return;
    const all = this.recording.all;
    if (this.taken && this.busy()) { if (this.held() || !this.taken[0]) return; this.taken[0]--; } else {
      const i = this.now, late = i > 0 && this.audio.time - all[i].from < LATE ? i - 1 : Math.max(0, i);
      if (!all.length) return;
      this.taken = [late, late];
    }
    const mine = this.taken;
    this.choose(this.recording.these(...mine));
    this.taken = mine;
  }
  /** `there`: you have your finger on it, so the page stays where it is. */
  private choose(parts: Stretch[], there = false): void {
    if (!parts.length || this.held()) return;
    this.taken = null; this.narrow = false;
    const first = parts[0], show = (): void => { const t = this.taken; this.unpick(); this.taken = t; this.selecting?.take({ kind: 'text', parts }); };
    const e = this.shown(first.page) as SectionEl | null, r = e?.scale ? e.rows(first.range)[0] : undefined, box = r && e!.sheet.getBoundingClientRect(), pane = this.scroll.getBoundingClientRect(), y = box ? box.top + r.y0 * box.height : -1;
    if (there || (r && y > pane.top && y < pane.bottom - 60)) { show(); return; }
    const to = this.recording.spot(this.recording.time(first.page, first.range.from) + 0.01);
    void super.go(to.page, to.y).then(show);
  }
  /** The pen leaves the handles free, above and below. */
  protected where(p: Picked): { right: number; top: number; bottom: number } | null { const at = super.where(p); return at && this.touched ? { ...at, top: at.top - 14, bottom: at.bottom + 14 } : at; }
  protected penShut(): void {
    this.forKeyboard(false);
    this.taken = null;
    if (!this.waits || !this.audio) return;
    this.waits = false;
    this.audio.seek(Math.max(0, this.audio.time - AGAIN)); void this.audio.play();
  }
  setHighlights(list: (Highlight & { hex: string })[]): void { super.setHighlights(list); this.colours(); }
  /** Your marks, over the sound. */
  private colours(): void {
    const doc = this.recording;
    if (doc) this.deck?.setMarks(this.highlights.flatMap((h) => (h.range && !h.lost ? [{ from: doc.time(h.page, h.range.from), to: doc.till(h.page, h.range.to), hex: h.hex }] : [])));
  }

  // ---- correcting what the recogniser heard

  /** The last press ended a correction. */
  private ends = false;
  protected writes(): boolean { return !!this.mending; }
  busy(): boolean { return super.busy() || !!this.mending; }
  held(): boolean { return super.held() || !!this.mending; }
  protected scrolled(): void { super.scrolled(); this.adrift(); }
  /** Your passage has left the screen, and its section the page with it: what you typed is kept. */
  private adrift(): void { if (this.mending && !this.mending.box.el.isConnected) this.mending.box.leave(); }

  protected corrects(p: Picked): (() => void) | undefined {
    const at = p.kind === 'text' ? p.parts[0] : null, i = at?.range ? this.recording.all.findIndex((x) => x.page === at.page && x.item === at.range.from.item) : -1;
    if (i < 0) return undefined;
    const { from, to } = at!.range, end = to.item === from.item ? to.offset : this.recording.all[i].text.length;
    // A few words stay marked, and what you type takes their place; of a sentence or a passage only the beginning, or one letter would wipe it out.
    return () => void this.mend(i, { from: from.offset, to: this.recording.all[i].text.slice(from.offset, end).trim().split(/\s+/).length > FEW ? from.offset : end });
  }
  /** The passage that is being said, if you see it; else the one you are reading. */
  correct(): void {
    const doc = this.recording;
    if (!this.doc || !doc.all.length) return;
    // You clicked a line just now: that one.
    this.contentEl.win.clearTimeout(this.soon); this.toThere?.();
    const now = this.passageEl(Math.max(0, this.now)), pane = this.scroll.getBoundingClientRect(), r = now?.getBoundingClientRect();
    if (r && r.bottom > pane.top + 20 && r.top < pane.bottom - 20) {
      const i = Math.max(0, this.now), p = doc.all[i], w = p.first < p.last ? p.starts[wordNow(doc.said, p, this.audio?.time ?? p.from) - p.first] : 0;
      void this.mend(i, { from: w, to: w });
      return;
    }
    const at = this.place(this.scroll.clientHeight * 0.35), spot = this.spotAt(at.page, at.y), i = doc.all.findIndex((p) => p.page === at.page && p.item === spot.item);
    if (i >= 0) void this.mend(i, { from: 0, to: 0 });
  }
  /** A right-click on the words. */
  private menuOn(e: MouseEvent): void {
    if (!this.doc || this.touched || (e.target as HTMLElement).closest?.('.pdfr-mend') || this.held()) return;
    const i = this.passOf(e);
    if (i === null) return;
    const at = this.wordAt(e.clientX, e.clientY), here = at && at.w.item === this.recording.all[i].item ? { from: at.w.from, to: at.w.to } : { from: 0, to: 0 };
    e.preventDefault();
    new Menu().addItem((m) => m.setTitle('Correct the words').setIcon('pencil').onClick(() => void this.mend(i, here))).showAtMouseEvent(e);
  }

  private async mend(pass: number, at: { from: number; to: number }): Promise<void> {
    const doc = this.recording, audio = this.audio;
    if (this.held() || this.opening) return;
    const plays = !!audio?.playing || this.waits;
    // Until the field is there, and while it is, nothing else is asked: what you chose in a line would stand under what you type.
    this.opening = true; this.waits = false; this.choosing?.(); this.ask(null);
    this.unfind(); this.unpick(); this.card.close();
    audio?.pause();
    let e = this.passageEl(pass);
    try {
      if (!e) { const s = doc.spot(doc.all[pass].from); await super.go(s.page, s.y); for (let n = 0; n < 60 && !(e = this.passageEl(pass)); n++) await new Promise((next) => { this.contentEl.win.requestAnimationFrame(next); }); }
    } finally { this.opening = false; }
    if (!e || this.doc !== doc) { if (this.doc === doc) this.more(); return; }
    const { text, from: begins } = doc.all[pass], { script } = doc, known = this.words(), of = aboutOf(doc), { drafts } = this.tapes, mine = Drafts.key(of, begins), base: Base = { of, from: begins, was: text, on: script.print };
    // What you typed here and did not end, if the passage still says what it said then.
    const typed = drafts.here(of).find((d) => d.from === begins && this.fits(d))?.text;
    if (typed !== undefined) at = { from: typed.length, to: typed.length };
    // A selection ends at whole words, with the comma behind them: that stays when you type over the word.
    const on = text.slice(at.from, at.to), core = /[\p{L}\p{N}](?:.*[\p{L}\p{M}\p{N}])?/su.exec(on);
    if (core) at = { from: at.from + core.index, to: at.from + core.index + core[0].length };
    const over = (left: boolean): void => {
      const m = this.mending!;
      // Only what you heard for the correction stops; a tape you started yourself plays on.
      if (this.until !== null) audio?.pause();
      this.mending = null; this.until = null; this.forKeyboard(false); drafts.open.delete(mine);
      if (!left) this.scroll.focus({ preventScroll: true });
      if (audio && !audio.playing) { if (m.plays) { audio.seek(Math.max(0, m.at - AGAIN)); void audio.play(); } else if (Math.abs(audio.time - m.at) > 0.05) audio.seek(m.at); }
      if (this.later) { this.later = false; void this.reread(); }
    };
    drafts.open.add(mine);
    this.mending = {
      pass, at: audio?.time ?? 0, plays, box: new Mend({
        pass: e, pane: this.contentEl, language: doc.about.language, text, heard: script.told[pass].text, at, typed,
        // Kept as you type: an iPhone may end Obsidian at any moment.
        types: (t) => { if (t !== text) drafts.keep(base, t); else if (typed !== undefined) drafts.keep(base, typed); else drafts.drop(base); },
        words: (t, caret) => this.offers(known, t, caret), hear: (w) => this.hearWord(pass, w),
        done: (t, left) => {
          const fixes = script.changes(pass, t);
          over(left);
          // What you typed is let go once it is on the disk, not before.
          if (fixes.length) { this.change(fixes, () => drafts.drop(base, t)); this.offerAgain(fixes); } else drafts.drop(base);
          if (!this.asks && (typed === undefined || !this.askDraft())) this.more();
        },
        // What you typed just now you take back; what was there before goes only with *Discard*.
        cancel: (left) => { if (typed === undefined) drafts.drop(base); else drafts.keep(base, typed); over(left); if (typed === undefined || !this.askDraft()) this.more(); },
      }),
    };
    this.forKeyboard(true);
  }
  /** From a little before a word of your field to the end of the passage; once more, and it stops. */
  private hearWord(pass: number, word: number): void {
    const p = this.recording.all[pass], t = this.recording.script.times(pass, this.mending?.box.text ?? p.text)[word] ?? p.from;
    if (this.audio?.playing) { this.audio.pause(); this.until = null; return; }
    this.stretch(Math.max(p.from, t - 1), p.to + 0.3);
  }
  private stretch(from: number, to: number): void { if (!this.audio) return; this.audio.seek(from); this.until = to; void this.audio.play(); }
  /** What is suggested: gathered when you first correct something. */
  private words(): Suggester {
    const from = (this.host as TapeHost).suggests(), set = JSON.stringify([from.languages, from.own]);
    // You have chosen other languages since.
    if (this.known && this.chose === set) return this.known;
    this.chose = set;
    const s = this.known = new Suggester(), doc = this.recording;
    for (const x of this.steps) if ('fixes' in x) this.learn(x.fixes);
    const { tongues, languages, own } = from, on = async (): Promise<Tongue[]> => {
      const all = await tongues.chosen(languages, doc.about.language);
      if (this.known !== s) return [];
      this.on = all.on;
      // Loaded now, so that the first letter need not wait for it.
      void tongues.ask('a', all.on);
      if (!lists(this.app, own).length) this.without(all.missing, all.on);
      return all.on;
    };
    this.on = [];
    suggesting(s, this.app, tongues, { said: doc.said.map((w) => w[2]), on, own, gone: () => this.known !== s }).catch((e: unknown) => { console.error('Literature Reader', e); });
    return s;
  }
  /** The languages that are suggested. */
  private on: Tongue[] = [];
  private chose = '';
  private offers(known: Suggester, text: string, caret: number): { now: Suggestion[]; later: Promise<Suggestion[]> | null } {
    const typed = asked(text, caret), more = typed && (this.host as TapeHost).suggests().tongues.ask(typed, this.on);
    return { now: known.find(text, caret), later: more ? more.then((given) => known.find(text, caret, undefined, given)) : null };
  }
  /** A language without words here is said, once on each device. */
  private without(missing: string[], on: Tongue[]): void {
    const KEY = 'literature-reader-no-words', told = this.app.loadLocalStorage(KEY) as unknown, was = Array.isArray(told) ? told as string[] : [], now = missing.filter((m) => !was.includes(m));
    if (!now.length) return;
    this.app.saveLocalStorage(KEY, [...was, ...now]);
    new Notice(`This device has no words of ${now.map(nameOf).join(', ')}.${on.length ? '' : ' Suggested are the words of this recording and the names in your notes.'} Settings > Literature Reader > Recordings shows which languages there are, and how to add one.`, 12000);
  }
  private learn(fixes: Fix[]): void { for (const [, , was, now] of fixes) { const old = new Set(was.split(' ').map(bare)); this.known?.mine(now.split(' ').filter((w) => !old.has(bare(w))).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ''))); } }

  /** A step of yours: on the page at once, and on the disk, and then `kept` is called. Gives back how to undo it. */
  private change(what: Fix[] | { undo: string }, kept?: () => void): (() => Promise<void>) | undefined {
    const { file } = this, { corrections } = this.tapes;
    if (!file) return undefined;
    // Later than all you see: the clock of your other device may be ahead.
    const of = aboutOf(this.recording), latest = this.steps.reduce((n, s) => Math.max(n, s.at), 0), step = Array.isArray(what) ? corrections.step({ fixes: what }, { of, on: this.recording.script.print }, latest) : corrections.step(what, { of }, latest);
    this.steps.push(step);
    this.retell();
    if (Array.isArray(what)) this.learn(what);
    const undo = Array.isArray(what) ? async (): Promise<void> => { if (this.file === file) { this.ask(null); this.change({ undo: step.id }); } else await corrections.add(file, corrections.step({ undo: step.id }, { of }, step.at)); } : undefined;
    (this.host as TapeHost).corrected(this, undo);
    this.store(file, step, kept);
    return undo;
  }
  private store(file: TFile, step: Step, kept?: () => void): void {
    this.tapes.corrections.add(file, step).then(() => { this.unsaved = this.unsaved.filter((s) => s.step !== step); kept?.(); }, (e: unknown) => {
      console.error('Literature Reader', e);
      if (!this.unsaved.some((s) => s.step === step)) this.unsaved.push({ step, kept });
      if (this.file === file) this.ask(`A correction could not be written: ${(e as Error).message}`, { name: 'Try again', act: () => { for (const s of [...this.unsaved]) this.store(file, s.step, s.kept); } });
      else new Notice(`A correction of ${file.basename} could not be written: ${(e as Error).message}`, 0);
    });
  }
  /** The page, its list of contents and its map say what stands there now. */
  private retell(): void {
    const doc = this.recording, other = doc.correct(this.steps);
    if (!other.length) return;
    const pages = new Set(other.map((i) => doc.all[i].page));
    this.sizes = this.sizes.map((s, i) => (pages.has(i + 1) ? { ...s, h: doc.tall(i + 1) } : s));
    this.anchored(() => { for (const p of pages) (this.shown(p) as SectionEl | null)?.retell(doc.text(p)); this.layout(); });
    this.panel?.retell(); this.drawMap();
    if (this.audio) { this.sentence = ''; this.show(this.audio.time, true); }
  }
  private later = false;
  /** The files of corrections are others now: another device has written one. */
  async reread(): Promise<void> {
    const { file, doc } = this;
    if (!file || !doc) return;
    if (this.mending) { this.later = true; return; }
    const { steps, missing } = await this.tapes.corrections.read(file.path, aboutOf(this.recording));
    if (this.file !== file || this.doc !== doc) return;
    this.misses(missing);
    if (this.mending) { this.later = true; return; }
    // Steps are only ever added. What you did a moment ago may not be on the disk yet: it stays.
    const all = inOrder([...steps, ...this.steps]);
    if (all.length === this.steps.length) return;
    this.steps = all;
    this.retell();
    (this.host as TapeHost).corrected(this);
    // Two have corrected the same words, and one of it has no place now: said at once, or after what is being asked.
    this.owed = true; this.more();
  }

  // ---- one line at the foot: the same mistake elsewhere, and corrections that lost their place

  private asks: string | null = null;
  private choosing: (() => void) | null = null;
  private ask(text: string | null, ...acts: { name: string; act(): void }[]): void {
    if (text === null) { if (this.asks) { this.asks = null; this.say(null); } return; }
    this.asks = text;
    this.say(text, ...acts.map((a) => ({ name: a.name, act: () => { this.ask(null); a.act(); } })), { name: 'Close', act: () => { this.ask(null); this.more(); } });
  }
  /** You are still to be asked about corrections without a place, once nothing else is. */
  private owed = false;
  /** A field is about to open. */
  private opening = false;
  private more(): void { if (!this.owed || this.asks || this.choosing || this.mending || this.opening) return; this.owed = false; this.askLoose(); }
  /** What you have just corrected stands elsewhere too: you are told how often, and decides. One after the other, if it was several. */
  private offerAgain(fixes: Fix[]): void {
    const seen = new Set<string>(), all = fixes.filter((f) => { const k = `${f[2].split(' ').map(bare).join(' ')} ${f[3]}`; return !seen.has(k) && !!seen.add(k); });
    const next = (): void => {
      const f = all.shift();
      if (!f) return;
      const found = this.recording.script.again(f), n = found.length, { said } = found[0] ?? {};
      if (!n) { next(); return; }
      const correct = (some: Again[]): void => {
        // The button takes back this, and not what you have marked since.
        const undo = this.change(some.map((a) => a.fix));
        if (all.length) { next(); this.more(); } else this.ask(`Corrected in ${some.length} more ${some.length === 1 ? 'place' : 'places'}.`, { name: 'Undo', act: () => { this.host.undoMark(this, undo); this.more(); } });
      };
      this.ask(`“${strip(said)}” stands ${n === 1 ? 'once' : `${n} times`} more in this recording.`, { name: n === 1 ? 'Correct it too' : `Correct all ${n}`, act: () => correct(found) }, { name: n === 1 ? 'Look' : 'Choose', act: () => this.pickAgain(found, correct) }, ...(all.length ? [{ name: 'Next', act: () => { next(); this.more(); } }] : []));
    };
    next();
  }
  private pickAgain(found: Again[], correct: (some: Again[]) => void): void {
    this.choosing = chooseAgain(this.contentEl, found, { at: (a) => a.fix[0] / 100, hear: (a) => { if (this.audio?.playing && this.until !== null) { this.audio.pause(); this.until = null; } else this.stretch(Math.max(0, a.fix[0] / 100 - 1.5), a.fix[1] / 100 + 1.5); }, correct, closed: () => { this.choosing = null; this.scroll?.focus({ preventScroll: true }); } });
  }
  /** Whether the passage still says what it said when you began, in the same transcript: only then may what you typed take its place. */
  private fits(d: Draft): boolean { const doc = this.recording; return d.on === doc.script.print && doc.all.some((p) => p.from === d.from && p.text === d.was); }
  /** What you were typing when Obsidian ended: yours to go on with, or to discard. Nothing is corrected by itself, and nothing is lost if you only close the line. */
  private askDraft(): boolean {
    const doc = this.recording, { drafts } = this.tapes;
    for (const d of drafts.here(aboutOf(doc))) {
      // The passage that begins then; in a transcript made anew the one that is said then.
      const pass = Math.max(0, doc.passageAt(d.from)), discard = { name: 'Discard', act: () => { drafts.drop(d); if (!this.askDraft()) this.more(); } };
      // It was kept after all.
      if (doc.all[pass]?.text === d.text.trim().split(/\s+/).join(' ')) { drafts.drop(d); continue; }
      const began = `You were correcting the passage at ${clock(d.from)} when Obsidian closed.`;
      if (this.fits(d)) this.ask(began, { name: 'Go on', act: () => { if (this.fits(d)) void this.mend(pass, { from: 0, to: 0 }); else if (!this.askDraft()) this.more(); } }, discard);
      else this.ask(`${began} It reads otherwise now.`, { name: 'Show what I typed', act: () => this.showTyped(d, pass) }, discard);
      return true;
    }
    return false;
  }
  private showTyped(d: Draft, pass: number): void {
    const { drafts } = this.tapes, p = this.recording.all[pass];
    if (p) void this.jump(p.page, this.recording.spot(d.from).y);
    let next = false;
    this.choosing = showDraft(this.contentEl, { at: clock(d.from), text: d.text }, {
      copy: () => this.contentEl.win.navigator.clipboard.writeText(d.text), discard: () => { drafts.drop(d); next = true; },
      closed: () => { this.choosing = null; this.scroll?.focus({ preventScroll: true }); if (!next || !this.askDraft()) this.more(); },
    });
  }
  /** Corrections whose place nobody can be sure of, in a transcript made anew or where two devices have corrected the same words: they are not laid on, and you are asked about each once. */
  private askLoose(): void {
    const { script } = this.recording, name = (f: Fix): string => `${f[0]} ${f[2]} > ${f[3]}`, seen = new Set(Array.isArray(this.state.loose) ? this.state.loose : []), now = (): Fix[] => script.loose.flatMap((l) => (l.found === 'ask' ? [l.fix] : [])), loose = now().filter((f) => !seen.has(name(f))), n = loose.length;
    if (!n) return;
    let i = 0;
    // Only those that are still open need to be remembered.
    const settle = (f: Fix): void => { seen.add(name(f)); this.state.loose = now().map(name).filter((x) => seen.has(x)); this.host.later(); }, look = (): void => {
      const fix = loose[i], [from, to, was, text] = fix, p = this.recording.all[Math.max(0, this.recording.passageAt((from + to) / 200))], here = script.offer(fix);
      if (p) void this.jump(p.page, this.recording.spot(from / 100).y);
      i++;
      const next = i < n ? [{ name: 'Next', act: look }] : [];
      this.ask(`${i} of ${n}, ${clock(from / 100)}: ${!was ? `you added ${quoted(text)}` : text ? `you wrote “${brief(text)}” for ${quoted(was)}` : `you took out ${quoted(was)}`} ${here ? `Here it says ${quoted([here.before, brief(here.said), here.after].filter(Boolean).join(' '), true)}` : 'No words stand here now.'}`, ...(here ? [{ name: here.now ? (here.now.length > 30 ? 'Write yours' : `Write “${here.now}”`) : here.said.length > 30 ? 'Take it out' : `Take out “${here.said}”`, act: () => { this.change([here.fix]); settle(fix); if (i < n) look(); } }] : []), ...next);
      settle(fix);
    };
    this.ask(`${n === 1 ? 'One correction has' : `${n} corrections have`} no sure place in this transcript, and ${n === 1 ? 'is' : 'are'} not shown.`, { name: n === 1 ? 'Look' : 'Look at them', act: look });
  }

  setCalled(name: string): void { super.setCalled(name); this.deck?.setTitle(this.getDisplayText()); }
  /** A narrow pane, or a phone, has the times above the passages and no map: the tape itself is one. */
  protected map(width: number): number { const slim = width < SLIM; this.whole.toggleClass('is-slim', slim); return slim ? 0 : super.map(width); }
  onResize(): void { super.onResize(); if (this.whole.clientWidth) this.deck?.resize(); this.mending?.box.el.scrollIntoView({ block: 'nearest' }); }
  protected escape(): boolean {
    if (this.mending) { this.mending.box.cancel(); return true; }
    if (this.choosing) { this.choosing(); return true; }
    if (this.deck?.closeSound() || super.escape()) return true;
    if (!this.asks) return false;
    this.ask(null); return true;
  }
  /** What its own keys do, before those of every reader. */
  protected keys(): Keys {
    if (this.mending) return this.mending.box.keys();
    if (this.choosing) return [[['Close the list', 'Escape']]];
    const all = super.keys();
    if (!this.audio || !all.length || this.busy()) return this.taken ? [[['The passage before it too', 'h']], ...all] : all;
    const rows: Row[] = [[this.audio.playing ? 'Pause' : 'Play', ' '], ['Back, on', 'ArrowLeft', 'ArrowRight'], ['Slower, faster', ',', '.'], ['Mark what was just said', 'h'], ['Correct the words', 'e'], ...(this.follows ? [] : [['Back to the voice', 'f']] as Row[]), ['Clean the sound', 'c'], ...(Platform.isMobile ? [] : [['Go to a line', '~click'], ['Go to a word', '~Mod+click']] as Row[])];
    return [rows, ...all];
  }
}
/** So many marked words are replaced by what you type. */
const FEW = 6;
/** A word without the signs around it. */
const strip = (s: string): string => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
