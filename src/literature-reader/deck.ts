/**
 * The tape above its transcript. The voice is ink, the noise a pale edge around it: taking noise away is seen as the edge
 * growing thin. Above the whole tape, below it the time around the needle, then the buttons. The card *Sound* hangs from
 * its button over the transcript, so that the ink stays in sight while you listen and turn.
 *
 * It decides nothing: where you want to go and what you want changed it tells its owner, who moves the tape and keeps the sound.
 */
import { setIcon } from 'obsidian';
import { clock } from '../core/tape.ts';
import { changed, faster, Loudness, PRESETS, presetOf, says, type Sound, SOUND, stepAt, STEPS, UNTOUCHED, withPreset } from '../core/tape-sound.ts';
import { Curve } from './curve.ts';
import type { TapeAudio } from './tape-audio.ts';

export interface DeckOptions {
  into: HTMLElement; audio: TapeAudio; title: string;
  /** Length of the tape; loudness of both channels, `rate` bytes a second. */
  seconds: number; rate: number; raw: Uint8Array; clean: Uint8Array;
  /** False when this tape has no cleaned channel: then there is no noise to slide away. */
  cleaned: boolean;
  sound: Sound;
  /** What is said there. */
  words(at: number): string;
  onSeek(at: number): void;
  onSound(s: Sound): void;
  onMark(): void;
  onStretch(from: number, to: number): void;
  /** Whether you want to see what the controls do to the pitches; it is offered once `setFile` has given the sound. */
  curve: boolean;
  onCurve(on: boolean): void;
}
interface Mark { from: number; to: number; hex: string }
interface Passage { from: number; to: number }
type Slider = Exclude<keyof Sound, 'hum' | 'speed'>;

/** Seconds: a press of the buttons; an arrow on the whole tape, and with Shift. */
const JUMP = 15, ARROW = 5, FAR = 60;
/** Where the needle stands, in parts of the width. Past the middle: what you mark is what you have just heard. */
const NEEDLE = 0.6;
/** From one stroke to the next, and the widest a stroke of ink gets. Pixels. */
const PITCH = 4, PEN = 2.2;
/** How strong the edge of noise is against the ink; and a stroke is a mean of a third of a second, lower than the loudest in it: raised again by so much. */
const PALE = 0.17, RISE = 1.3;
/** A press becomes a drag after so many pixels. */
const DRAG = 4;
/** Milliseconds: the way to another place; between two places while you drag over the tape; how far behind the slider the edge of noise is. */
const GLIDE = 240, SCRUB = 90, FOLLOW = 60;
/** Under this width of the pane, as on a phone, the card *Sound* is a sheet over its lower part. */
const SHEET = 480;
const SPEEDS = [0.8, 1, 1.25, 1.5, 2];
const DIALS: readonly { key: Slider; name: string; about: string }[] = [
  { key: 'noise', name: 'Noise', about: 'Takes away hiss, hum and the room, and leaves the voice' },
  { key: 'rumble', name: 'Rumble', about: 'Cuts the lows: steps, wind, the motor of the recorder' },
  { key: 'hiss', name: 'Hiss', about: 'Cuts the highs. The voice gets darker too' },
  { key: 'clarity', name: 'Clarity', about: 'Lifts the consonants' },
  { key: 'warmth', name: 'Warmth', about: 'More or less of the chest in the voice' },
  { key: 'even', name: 'Evenness', about: 'Brings quiet and loud speech together' },
  { key: 'volume', name: 'Volume', about: 'Up to three times as loud as recorded' },
];

export class Deck {
  private readonly o: DeckOptions;
  private readonly el: HTMLElement;
  private readonly tape: HTMLCanvasElement; private readonly minute: HTMLCanvasElement;
  private readonly tip: HTMLElement;
  private readonly play: HTMLButtonElement; private readonly time: HTMLElement; private readonly title: HTMLElement;
  private readonly speed: HTMLButtonElement; private readonly tune: HTMLButtonElement;
  private card: HTMLElement | null = null; private speeds: HTMLElement | null = null;
  private readonly loud: Loudness;
  private sound: Sound;
  private marks: Mark[] = []; private passages: Passage[] = []; private current: number | null = null;

  /** Width and height of both lanes, and the pixels of the screen in one of theirs. The minute runs from edge to edge of the pane, the tape does not. */
  private size = { tape: { w: 0, h: 0 }, minute: { w: 0, h: 0 }, dots: 1 };
  private colour = { ink: '#000', red: '#f00', font: '' };
  /** What the controls do to the pitches, while the card is open and you want to see it; the file it is read from; the control you are at. */
  private curve: Curve | null = null; private file: Blob | null = null; private wants: boolean;
  /** Whether the controls below *Noise* stand open. */
  private more = false;
  private nearTo: keyof Sound | null = null;
  /** The whole tape in strokes, for one width: [voice, all of it] each. */
  private strokes: { w: number; of: Float32Array } | null = null;
  private stale = { tape: true, minute: true };
  private frame = 0;
  /** The last time told, and the time under the needle: behind it while it glides, and standing while you drag. */
  private at = 0; private view = 0;
  private glide: { off: number; since: number } | null = null;
  private held = false;
  /** The time you have pulled under the needle with a finger. */
  private pull: number | null = null;
  /** How much of the noise is drawn as gone: goes after the slider. */
  private gone: number;
  private painted = 0;
  /** Where you point, and the stretch you are choosing. Seconds. */
  private point: { on: 'tape' | 'minute'; at: number } | null = null;
  private stretch: [number, number] | null = null;
  private readonly ends: (() => void)[] = [];

  constructor(o: DeckOptions) {
    this.o = o; this.wants = o.curve; this.sound = { ...o.sound }; this.gone = o.sound.noise;
    this.loud = new Loudness(o.raw, o.clean, o.rate);
    const el = this.el = o.into.createDiv({ cls: 'pdfr-deck', attr: { role: 'group', 'aria-label': o.title } });
    // Obsidian would open its sidebars by a finger that draws a slider along.
    el.dataset.ignoreSwipe = 'true';
    this.tape = el.createEl('canvas', { cls: 'pdfr-deck-tape', attr: { role: 'slider', tabindex: '0', 'aria-label': 'The whole tape', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(o.seconds)) } });
    this.minute = el.createEl('canvas', { cls: 'pdfr-deck-minute', attr: { role: 'img', 'aria-label': 'The sound around the needle' } });
    this.tip = el.createDiv({ cls: 'pdfr-deck-tip', attr: { 'aria-hidden': 'true' } });

    const row = el.createDiv({ cls: 'pdfr-deck-row' }), move = row.createDiv({ cls: 'pdfr-deck-move' });
    this.jump(move, -JUMP);
    this.play = move.createEl('button', { cls: 'pdfr-deck-play', attr: { type: 'button' } });
    this.play.addEventListener('click', () => o.audio.toggle());
    this.jump(move, JUMP);
    const time = row.createDiv({ cls: 'pdfr-deck-time' });
    this.time = time.createEl('b', { text: clock(0) });
    time.createSpan({ text: clock(o.seconds) });
    this.title = row.createDiv({ cls: 'pdfr-deck-title', text: o.title });
    const tools = row.createDiv({ cls: 'pdfr-deck-tools' });
    this.speed = tools.createEl('button', { cls: 'pdfr-deck-speed', attr: { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' } });
    this.speed.addEventListener('click', () => { if (this.speeds) this.closeSpeed(); else this.openSpeed(); });
    const mark = tools.createEl('button', { cls: 'pdfr-deck-mark', attr: { type: 'button', 'aria-label': 'Mark what was just said' } });
    mark.createEl('i'); mark.createSpan({ text: 'Mark' });
    mark.addEventListener('click', () => o.onMark());
    this.tune = tools.createEl('button', { cls: 'pdfr-deck-tune', attr: { type: 'button', 'aria-label': 'Clean the sound', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' } });
    setIcon(this.tune.createSpan({ cls: 'pdfr-deck-icon' }), 'sliders-horizontal'); this.tune.createSpan({ text: 'Sound' });
    this.tune.addEventListener('click', () => { if (!this.closeSound()) this.openSound(); });

    o.audio.setTitle(o.title);
    this.lanes();
    el.addEventListener('keydown', (e) => this.key(e));
    this.ends.push(o.audio.listen({ time: (at) => this.told(at), state: (on) => this.state(on) }));
    // Another width, a pane that comes back, other colours: drawn anew, whoever has changed them.
    const win = el.win as Window & typeof globalThis;
    const sized = new win.ResizeObserver(() => this.resize()); sized.observe(this.tape); sized.observe(this.minute);
    const dressed = new win.MutationObserver(() => this.resize()); dressed.observe(el.doc.body, { attributes: true, attributeFilter: ['class', 'style'] });
    this.ends.push(() => sized.disconnect(), () => dressed.disconnect());
    this.state(o.audio.playing); this.told(o.audio.time); this.shown(); this.resize();
  }

  // ---- for its owner ----------------------------------------------------------------------------------

  setTitle(title: string): void { this.o.audio.setTitle(title); this.title.setText(title); this.el.setAttr('aria-label', title); }
  setMarks(list: Mark[]): void { this.marks = list; this.draw(); }
  setPassages(list: Passage[]): void { this.passages = list; this.draw('minute'); }
  /** The passage that is being said. */
  set now(i: number | null) { if (i !== this.current) { this.current = i; this.draw('minute'); } }
  get now(): number | null { return this.current; }
  /** It was changed elsewhere, by a key. */
  setSound(s: Sound): void { this.sound = { ...s }; this.shown(); this.draw(); this.show(); }
  /** The sound itself: from now on what is done to it can be shown. */
  setFile(file: Blob): void { this.file = file; this.see(); }
  has(target: EventTarget | null): boolean { return !!target && this.el.contains(target as Node); }
  /** Its size or its colours may be others now. */
  resize(): void {
    const s = this.el.win.getComputedStyle(this.minute), of = (c: HTMLElement): { w: number; h: number } => { const p = this.el.win.getComputedStyle(c); return { w: c.clientWidth, h: Math.max(0, c.clientHeight - parseFloat(p.paddingTop) - parseFloat(p.paddingBottom)) }; };
    // The colours are said in the styles, where the theme can be asked: ink as the text, the needle as the cursor of a text.
    this.colour = { ink: s.color, red: s.caretColor, font: `${s.fontSize} ${s.fontFamily}` };
    this.size = { tape: of(this.tape), minute: of(this.minute), dots: this.el.win.devicePixelRatio || 1 };
    if (this.card) this.room();
    this.draw();
  }
  drop(): void { for (const f of this.ends) f(); this.shut?.(); this.shut = null; this.curve?.drop(); this.curve = null; this.o.audio.compare(false); this.el.win.cancelAnimationFrame(this.frame); this.el.remove(); this.card = this.speeds = null; this.size.minute.w = 0; }

  // ---- what the tape tells ------------------------------------------------------------------------------

  private state(on: boolean): void { if (this.pull !== null) return; this.play.empty(); setIcon(this.play, on ? 'pause' : 'play'); this.play.toggleClass('is-playing', on); this.play.setAttr('aria-label', on ? 'Pause' : 'Play'); if (!on) this.tell(); }
  private told(at: number): void {
    const leap = Math.abs(at - this.at) > 0.6 * Math.max(1, this.sound.speed);
    if (at === this.at && !this.stale.minute && at > 0) return;
    this.at = at;
    if (leap && !this.held && this.pull === null) {
      // A way you can follow is shown; to the other end of the tape there is none.
      this.glide = Math.abs(this.view - at) < 90 && !this.still ? { off: this.view - at, since: performance.now() } : null;
      this.tell();
    }
    if (!this.held && !this.glide) this.view = at;
    if (this.curve) this.show();
    const text = clock(this.pull ?? at);
    if (this.time.textContent !== text) this.time.setText(text);
    this.draw();
  }
  /** For those who hear the page: only when it stands or has jumped, not with every second. */
  private tell(): void { this.tape.setAttrs({ 'aria-valuenow': String(Math.round(this.at)), 'aria-valuetext': `${clock(this.at)} of ${clock(this.o.seconds)}` }); }
  private get still(): boolean { return this.el.win.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  // ---- drawing ----------------------------------------------------------------------------------------

  private draw(only?: 'tape' | 'minute'): void {
    if (only !== 'minute') this.stale.tape = true;
    if (only !== 'tape') this.stale.minute = true;
    if (!this.frame && this.size.minute.w) this.frame = this.el.win.requestAnimationFrame(() => { this.frame = 0; this.paint(); });
  }
  private paint(): void {
    if (!this.size.minute.w) return;
    const to = this.o.audio.comparing ? 0 : this.sound.noise, way = to - this.gone;
    if (way) { this.gone = this.still || Math.abs(way) < 0.01 ? to : this.gone + way * (1 - Math.exp((this.painted - performance.now()) / FOLLOW)); this.stale.tape = this.stale.minute = true; }
    this.painted = performance.now();
    if (this.pull !== null) this.view = this.pull;
    else if (!this.held) {
      const t = this.glide ? (performance.now() - this.glide.since) / GLIDE : 1;
      if (t >= 1) this.glide = null;
      this.view = this.at + (this.glide ? this.glide.off * (1 - t) ** 3 : 0);
    }
    if (this.stale.tape) this.paintTape();
    if (this.stale.minute) this.paintMinute();
    this.stale.tape = this.stale.minute = false;
    if (this.glide) this.draw('minute');
    if (this.gone !== to) this.draw();
  }
  private sheet(c: HTMLCanvasElement, { w, h }: { w: number; h: number }): CanvasRenderingContext2D | null {
    const { dots } = this.size, x = Math.round(w * dots), y = Math.round(h * dots), g = c.getContext('2d');
    if (!g || !h) return null;
    if (c.width !== x || c.height !== y) { c.width = x; c.height = y; }
    g.setTransform(dots, 0, 0, dots, 0, 0); g.clearRect(0, 0, w, h);
    return g;
  }
  private fill(g: CanvasRenderingContext2D, p: Path2D, colour: string, alpha: number): void { g.fillStyle = colour; g.globalAlpha = alpha; g.fill(p); g.globalAlpha = 1; }

  private paintTape(): void {
    const { w, h } = this.size.tape, g = this.sheet(this.tape, this.size.tape), all = this.o.seconds;
    if (!g) return;
    const n = Math.max(1, Math.floor(w / PITCH)), each = all / n, top = 3, deep = h - top - 6;
    if (this.strokes?.w !== w) {
      const of = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { of[i * 2] = this.loud.voice(i * each, (i + 1) * each); of[i * 2 + 1] = this.loud.heard(i * each, (i + 1) * each, 0); }
      // A stroke here is the mean of half a minute, and those are all much alike: bent, so that what differs is seen.
      const high = Array.from(of).sort((a, b) => a - b)[Math.floor(of.length * 0.98)] || 1;
      this.strokes = { w, of: of.map((v) => Math.min(1, v / high) ** 1.6) };
    }
    const edge = new Path2D(), said = new Path2D(), to = new Path2D(), here = ((this.pull ?? this.at) / all) * w;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * (w / n), v = this.strokes.of[i * 2], r = v + (this.strokes.of[i * 2 + 1] - v) * (1 - this.gone);
      this.stroke(edge, x, top, r * deep, PEN + 1.4 * (1 - this.gone));
      this.stroke(x <= here ? said : to, x, top, v * deep, 1.6);
    }
    this.fill(g, edge, this.colour.ink, PALE); this.fill(g, to, this.colour.ink, 0.42); this.fill(g, said, this.colour.ink, 0.95);
    for (const m of this.marks) { const p = new Path2D(), x = (m.from / all) * w; p.roundRect(Math.min(w - 4, x), h - 4, Math.max(4, ((m.to - m.from) / all) * w), 3.5, 1.75); this.fill(g, p, m.hex, 1); }
    if (this.point?.on === 'tape') this.line(g, (this.point.at / all) * w, 0, h, this.colour.ink, 0.35, 1);
    this.line(g, Math.min(w - 1, Math.max(1, here)), 0, h, this.colour.red, 1, 2);
  }
  private stroke(p: Path2D, x: number, y: number, h: number, w: number): void { p.roundRect(x - w / 2, y, w, Math.max(w, h), w / 2); }
  private line(g: CanvasRenderingContext2D, x: number, y0: number, y1: number, colour: string, alpha: number, w: number): void { const p = new Path2D(); p.roundRect(x - w / 2, y0, w, y1 - y0, w / 2); this.fill(g, p, colour, alpha); }

  /** Pixels for a second: about a minute is seen, somewhat less in a narrow pane so that a sentence stays wide enough to be taken. */
  private get wide(): number { const { w } = this.size.minute; return w / Math.min(75, Math.max(45, w / 12)); }
  private x(at: number): number { return this.size.minute.w * NEEDLE + (at - this.view) * this.wide; }
  private when(x: number): number { return Math.min(this.o.seconds, Math.max(0, this.view + (x - this.size.minute.w * NEEDLE) / this.wide)); }
  private paintMinute(): void {
    const { w, h } = this.size.minute, g = this.sheet(this.minute, this.size.minute), { ink, red } = this.colour;
    if (!g) return;
    const top = 17, deep = h - top - 4, first = this.view - (w * NEEDLE) / this.wide, last = first + w / this.wide;
    const band = (from: number, to: number, colour: string, alpha: number): void => { const p = new Path2D(); p.roundRect(this.x(from), top - 3, Math.max(3, (to - from) * this.wide), h - top + 3, 4); this.fill(g, p, colour, alpha); };
    for (const m of this.marks) if (m.to > first && m.from < last) band(m.from, m.to, m.hex, 0.2);
    if (this.stretch) band(...this.stretch, ink, 0.1);

    // Where a passage begins stands its time, the same as beside it in the transcript.
    g.font = this.colour.font; g.textBaseline = 'alphabetic'; g.fillStyle = ink;
    for (let i = this.passageAt(first); i < this.passages.length && this.passages[i].from < last; i++) {
      const p = this.passages[i], x = Math.round(this.x(p.from)), text = clock(p.from), is = i === this.current;
      this.line(g, x, top - 14, top - 3, ink, is ? 0.5 : 0.18, 1);
      g.globalAlpha = is ? 0.9 : 0.5;
      if (((this.passages[i + 1]?.from ?? this.o.seconds) - p.from) * this.wide > g.measureText(text).width + 9) g.fillText(text, x + 5, top - 6);
    }
    g.globalAlpha = 1;

    const each = PITCH / this.wide, edge = new Path2D(), said = new Path2D(), head = new Path2D();
    let open = -1, quiet = 0;
    for (let i = Math.max(0, Math.floor(first / each) - 1); i * each < Math.min(last + each, this.o.seconds); i++) {
      const from = i * each, x = this.x(from + each / 2), v = Math.min(1, RISE * this.loud.voice(from, from + each)), r = Math.min(1, RISE * this.loud.heard(from, from + each, this.gone));
      this.stroke(edge, x, top, r * deep, PEN + 1.8 * (1 - this.gone));
      if (v > 0.02) this.stroke(said, x, top, v * deep, 1.4 + (PEN - 1.4) * Math.min(1, v * 2));
      if (v > 0.06) { if (open < 0) open = x; quiet = 0; } else if (open >= 0 && ++quiet * each > 0.35) { head.roundRect(open - 2, top - 1, x - quiet * PITCH - open + 4, 1.8, 0.9); open = -1; }
    }
    if (open >= 0) head.roundRect(open - 2, top - 1, w - open + 4, 1.8, 0.9);
    this.fill(g, edge, ink, PALE); this.fill(g, said, ink, 0.95); this.fill(g, head, ink, 0.95);

    if (this.point?.on === 'minute' && !this.stretch && this.pull === null) this.line(g, this.x(this.point.at), top - 3, h, ink, 0.35, 1);
    const x = this.x(this.pull ?? this.at);
    this.line(g, x, 2, h, red, 1, 2);
    const dot = new Path2D(); dot.arc(x, 4, 4, 0, 7); this.fill(g, dot, red, 1);
  }
  /** The last one that begins before a time, or the first. */
  private passageAt(at: number): number { let a = 0, b = this.passages.length; while (a < b) { const m = (a + b) >> 1; if (this.passages[m].from <= at) a = m + 1; else b = m; } return Math.max(0, a - 1); }

  // ---- the hand on the lanes --------------------------------------------------------------------------

  /** A mouse goes where it is pressed, and along the minute it chooses a stretch. A finger pulls the tape itself under the needle; it does nothing before it is clear that it is not scrolling the page. */
  private lanes(): void {
    let down: { x: number; id: number; drag: boolean; view: number; plays: boolean } | null = null, last = 0;
    const on = (c: HTMLCanvasElement, name: 'tape' | 'minute'): void => {
      const px = (e: PointerEvent): number => Math.min(this.size[name].w, Math.max(0, e.clientX - c.getBoundingClientRect().left));
      const at = (e: PointerEvent): number => (name === 'tape' ? (px(e) / this.size.tape.w) * this.o.seconds : this.when(px(e)));
      const leave = (): void => { this.point = null; this.tip.removeClass('is-on'); this.draw(name); };
      const go = (e: PointerEvent, to: number): void => { if (e.timeStamp - last > SCRUB) { last = e.timeStamp; this.o.onSeek(to); } };
      const move = (e: PointerEvent): void => {
        const d = down!, finger = e.pointerType !== 'mouse';
        if (name === 'tape') { go(e, at(e)); return; }
        if (!finger) { const a = this.when(d.x), b = at(e); this.stretch = [Math.min(a, b), Math.max(a, b)]; return; }
        if (this.pull === null) { d.plays = this.o.audio.playing; this.pull = d.view; if (d.plays) this.o.audio.pause(); }
        // Not by `px`: you may pull on past the edge of the pane.
        this.pull = Math.min(this.o.seconds, Math.max(0, d.view - (e.clientX - c.getBoundingClientRect().left - d.x) / this.wide));
        this.time.setText(clock(this.pull));
        go(e, this.pull);
      };
      const end = (e: PointerEvent, done: boolean): void => {
        if (!down || e.pointerId !== down.id) return;
        const { drag, plays } = down, s = this.stretch, pulled = this.pull; down = null;
        if (pulled !== null) { this.o.onSeek(pulled); this.pull = null; this.held = false; this.view = this.at; this.tell(); if (plays) void this.o.audio.play().then(() => this.state(this.o.audio.playing)); } else if (name === 'tape') { if (done) this.o.onSeek(at(e)); } else {
          if (done && !drag) this.o.onSeek(at(e));
          if (this.held) { this.held = false; this.glide = this.still ? null : { off: this.view - this.at, since: performance.now() }; }
          this.stretch = null;
          if (done && drag && s && s[1] - s[0] > 0.2) this.o.onStretch(...s);
        }
        this.el.removeClass('is-dragging');
        if (e.pointerType === 'mouse') this.hint(name, at(e)); else leave();
      };
      c.addEventListener('pointerdown', (e) => {
        if (e.button || down) return;
        down = { x: px(e), id: e.pointerId, drag: false, view: this.view, plays: false };
        c.setPointerCapture(e.pointerId);
        // What you take hold of stands still, also while the voice goes on.
        if (name === 'minute') { this.held = true; this.glide = null; }
        if (e.pointerType !== 'mouse') return;
        if (name === 'tape') { this.o.onSeek(at(e)); last = e.timeStamp; }
        this.hint(name, at(e));
      });
      c.addEventListener('pointermove', (e) => {
        if (down ? e.pointerId !== down.id : e.pointerType === 'touch') return;
        if (down && !down.drag && Math.abs(px(e) - down.x) > DRAG) { down.drag = true; this.el.addClass('is-dragging'); }
        if (down?.drag) move(e); else if (down && e.pointerType !== 'mouse') return;
        this.hint(name, this.pull ?? at(e));
      });
      c.addEventListener('pointerup', (e) => end(e, true));
      c.addEventListener('pointercancel', (e) => end(e, false));
      c.addEventListener('pointerleave', () => { if (!down) leave(); });
    };
    on(this.tape, 'tape'); on(this.minute, 'minute');
  }
  /** The time there and the words said there; of a stretch its two ends and how long it is. */
  private hint(on: 'tape' | 'minute', at: number): void {
    this.point = { on, at };
    const s = this.stretch, t = this.tip;
    t.empty();
    t.createEl('b', { text: s ? `${clock(s[0])} to ${clock(s[1])}` : clock(at) });
    const words = s ? `${Math.round(s[1] - s[0])} seconds` : this.o.words(at);
    if (words) t.createSpan({ text: words });
    t.toggleClass('is-over', on === 'minute'); t.addClass('is-on');
    const x = s ? this.x((s[0] + s[1]) / 2) : on === 'tape' ? (at / this.o.seconds) * this.size.tape.w : this.x(at), half = t.offsetWidth / 2, edge = this.tape.offsetLeft;
    t.style.left = `${Math.round(Math.min(edge + this.size.tape.w - half, Math.max(edge + half, this[on].offsetLeft + x)) - half)}px`;
    this.draw(on);
  }
  private key(e: KeyboardEvent): void {
    const on = e.target as HTMLElement;
    if (e.key === 'Escape') { if (this.closeSpeed() || this.closeSound()) { e.preventDefault(); e.stopPropagation(); } return; }
    // A slider keeps its keys: with them the reader would also turn the page.
    if (on.tagName === 'INPUT' && /^(?:Arrow|Page|Home|End)/.test(e.key)) { e.stopPropagation(); return; }
    if (on.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) { e.stopPropagation(); return; }
    if (on !== this.tape || e.metaKey || e.ctrlKey || e.altKey) return;
    const by = e.shiftKey ? FAR : ARROW, to = ({ ArrowLeft: this.at - by, ArrowDown: this.at - by, ArrowRight: this.at + by, ArrowUp: this.at + by, PageDown: this.at - FAR, PageUp: this.at + FAR, Home: 0, End: this.o.seconds } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation();
    this.o.onSeek(Math.min(this.o.seconds, Math.max(0, to)));
  }

  // ---- the buttons ------------------------------------------------------------------------------------

  private jump(into: HTMLElement, by: number): void {
    const b = into.createEl('button', { cls: 'pdfr-deck-jump', attr: { type: 'button', 'aria-label': by < 0 ? `Back ${-by} seconds` : `On ${by} seconds` } });
    setIcon(b, by < 0 ? 'rotate-ccw' : 'rotate-cw');
    b.createSpan({ text: String(Math.abs(by)) });
    b.addEventListener('click', () => this.o.onSeek(Math.min(this.o.seconds, Math.max(0, this.o.audio.time + by))));
  }
  private change(s: Partial<Sound>): void {
    this.sound = { ...this.sound, ...s };
    this.o.onSound({ ...this.sound });
    this.shown(); this.draw(); this.show();
  }
  private press(into: HTMLElement, act: () => void, o: { text?: string; cls?: string; icon?: string; label?: string } = {}): HTMLButtonElement {
    const b = into.createEl('button', { text: o.text, cls: o.cls, attr: { type: 'button', ...(o.label ? { 'aria-label': o.label } : {}) } });
    if (o.icon) setIcon(b, o.icon);
    b.addEventListener('click', act);
    return b;
  }

  private openSpeed(): void {
    this.closeSound();
    const c = this.speeds = this.el.createDiv({ cls: 'pdfr-deck-speeds', attr: { role: 'dialog', 'aria-label': 'Speed' } }), by = (dir: 1 | -1) => (): void => this.change({ speed: faster(this.sound.speed, dir) });
    this.press(c, by(-1), { icon: 'minus', label: 'Slower' });
    for (const v of SPEEDS) this.press(c, () => this.change({ speed: v }), { text: says('speed', v) }).dataset.v = String(v);
    this.press(c, by(1), { icon: 'plus', label: 'Faster' });
    this.speed.setAttr('aria-expanded', 'true');
    const away = (e: Event): void => { if (!c.contains(e.target as Node) && !this.speed.contains(e.target as Node)) this.closeSpeed(); }, d = this.el.doc;
    d.addEventListener('pointerdown', away, true); this.shut = () => d.removeEventListener('pointerdown', away, true);
    this.shown();
    c.querySelector<HTMLElement>('.is-on, button')?.focus({ preventScroll: true });
  }
  private shut: (() => void) | null = null;
  private closeSpeed(): boolean {
    if (!this.speeds) return false;
    const held = this.speeds.contains(this.el.doc.activeElement);
    this.shut?.(); this.shut = null; this.speeds.remove(); this.speeds = null; this.speed.setAttr('aria-expanded', 'false');
    if (held) this.speed.focus({ preventScroll: true });
    return true;
  }

  // ---- the card Sound ---------------------------------------------------------------------------------

  openSound(): void {
    this.closeSpeed();
    if (this.card) { this.card.querySelector('input')?.focus({ preventScroll: true }); return; }
    const c = this.card = this.el.createDiv({ cls: 'pdfr-sound', attr: { role: 'dialog', 'aria-label': 'Sound', tabindex: '-1' } });
    if (this.o.cleaned) this.dial(c, DIALS[0]);
    this.sight = c.createDiv({ cls: 'pdfr-sound-view' });
    const fold = this.press(c, () => { this.more = !this.more; draw(); this.room(); }, { text: 'More controls', cls: 'pdfr-sound-fold' }), rest = c.createDiv({ cls: 'pdfr-sound-more' });
    setIcon(fold.createSpan({ cls: 'pdfr-chevron' }), 'chevron-down');
    const draw = (): void => { fold.setAttr('aria-expanded', String(this.more)); rest.toggle(this.more); };
    draw();
    const pre = rest.createDiv({ cls: 'pdfr-sound-presets', attr: { role: 'group', 'aria-label': 'Ready-made' } });
    for (const p of PRESETS) this.press(pre, () => this.change(withPreset(this.sound, p)), { text: p.name }).dataset.preset = p.id;
    for (const d of DIALS) if (d.key !== 'noise') {
      if (d.key === 'clarity') this.hum(rest);
      this.dial(rest, d);
    }
    const foot = c.createDiv({ cls: 'pdfr-sound-foot' });
    this.original(this.press(foot, () => undefined, { text: 'Hold to hear the original', cls: 'pdfr-sound-original' }));
    this.press(foot, () => this.change({ ...SOUND, speed: this.sound.speed }), { text: 'Reset', cls: 'pdfr-sound-reset' });
    // The control you are at, by the mouse or by the keyboard: where it works stands in the curve.
    const at = (e: Event): void => { const k = ((e.target as HTMLElement).closest<HTMLElement>('.pdfr-sound-row')?.dataset.key ?? null) as keyof Sound | null; if (k !== this.nearTo) { this.nearTo = k; this.show(); } };
    c.addEventListener('pointerover', at); c.addEventListener('focusin', at);
    c.addEventListener('pointerleave', () => { this.nearTo = null; this.show(); });
    this.see();
    this.tune.setAttr('aria-expanded', 'true'); this.tune.addClass('is-on');
    this.shown(); this.room();
    // Under a finger no slider is the chosen one.
    (this.el.closest('.is-mobile') ? c : c.querySelector('input'))?.focus({ preventScroll: true });
  }
  private sight: HTMLElement | null = null;
  /** The curve and what takes it away, where there is a sound to read. */
  private see(): void {
    const s = this.sight;
    if (!s) return;
    const held = s.contains(this.el.doc.activeElement);
    this.curve?.drop(); this.curve = null; s.empty();
    if (!this.file) return;
    if (this.wants) { this.curve = new Curve(s, this.file, this.sound); this.show(); }
    const b = this.press(s, () => { this.wants = !this.wants; this.o.onCurve(this.wants); this.see(); this.room(); }, { text: this.wants ? 'Hide curve' : 'Show curve', cls: 'pdfr-sound-eye' });
    b.setAttr('aria-pressed', String(this.wants));
    if (held) b.focus({ preventScroll: true });
  }
  /** The curve as it should be now. */
  private show(): void { this.curve?.set(this.o.audio.comparing ? { ...UNTOUCHED } : this.sound, this.at, this.nearTo); }
  closeSound(): boolean {
    if (!this.card) return false;
    const held = this.card.contains(this.el.doc.activeElement);
    this.o.audio.compare(false); this.curve?.drop(); this.curve = null; this.card.remove(); this.card = this.sight = null; this.nearTo = null; this.noSheet(); this.draw();
    this.tune.setAttr('aria-expanded', 'false'); this.tune.removeClass('is-on');
    if (held) this.tune.focus({ preventScroll: true });
    return true;
  }
  /** As high as the pane below the tape allows; in a narrow pane a sheet over all of its lower part. */
  private room(): void {
    const box = this.el.getBoundingClientRect(), low = box.bottom, c = this.card!, win = this.el.win;
    let p = this.el.parentElement;
    while (p?.parentElement && p.getBoundingClientRect().bottom < low + 100) p = p.parentElement;
    const end = Math.min(win.innerHeight, p?.getBoundingClientRect().bottom ?? 0), sheet = !!this.el.closest('.is-phone') || box.width < SHEET;
    c.toggleClass('is-sheet', sheet);
    // The room from the tape to the end of the pane, and from there to the end of the screen.
    c.style.setProperty('--pdfr-below', `${Math.max(160, Math.round(end - low))}px`);
    c.style.setProperty('--pdfr-beyond', `${Math.max(0, Math.round(win.innerHeight - end))}px`);
    if (sheet && !this.away) {
      // A press beside the sheet closes it, and does nothing else.
      this.away = this.el.createDiv({ cls: 'pdfr-sound-away' });
      this.away.addEventListener('click', () => this.closeSound());
      c.before(this.away);
    } else if (!sheet) this.noSheet();
    this.away?.style.setProperty('--pdfr-below', c.style.getPropertyValue('--pdfr-below'));
  }
  private away: HTMLElement | null = null;
  private noSheet(): void { this.away?.remove(); this.away = null; }
  private dial(into: HTMLElement, { key, name, about }: (typeof DIALS)[number]): void {
    const l = into.createEl('label', { cls: `pdfr-sound-row is-${key}` }), all = STEPS[key];
    l.createSpan({ text: name, attr: { 'aria-label': about } });
    const track = l.createDiv({ cls: 'pdfr-sound-track' }), i = track.createEl('input', { type: 'range', attr: { min: '0', max: String(all.length - 1), step: '1', 'aria-label': name } });
    i.dataset.key = l.dataset.key = key;
    // Where nothing is done: the track is filled from there.
    track.style.setProperty('--zero', String(stepAt(key, UNTOUCHED[key]) / (all.length - 1)));
    l.createEl('output');
    i.addEventListener('input', () => this.change({ [key]: all[Number(i.value)] }));
    l.addEventListener('dblclick', (e) => { e.preventDefault(); this.change({ [key]: SOUND[key] }); });
  }
  private hum(into: HTMLElement): void {
    const r = into.createDiv({ cls: 'pdfr-sound-row is-hum' }); r.dataset.key = 'hum';
    r.createSpan({ text: 'Hum', attr: { 'aria-label': 'The hum of the mains: 50 Hz in Europe and India, 60 in America' } });
    const g = r.createDiv({ cls: 'pdfr-sound-pick', attr: { role: 'group', 'aria-label': 'Hum' } });
    for (const v of [0, 50, 60] as const) this.press(g, () => this.change({ hum: v }), { text: v ? says('hum', v) : 'Off' }).dataset.hum = String(v);
  }
  /** Held down by finger, mouse or key. A tape that stands still plays meanwhile: otherwise there would be nothing to hear. */
  private original(b: HTMLButtonElement): void {
    const a = this.o.audio;
    let held = false, woke = false;
    const go = (on: boolean): void => {
      if (on === held) return;
      held = on; b.toggleClass('is-on', on); b.setText(on ? 'The original' : 'Hold to hear the original');
      a.compare(on); this.show();
      if (on && !a.playing) { woke = true; void a.play().then((ok) => { if (!ok && held) b.setText('Play the tape first'); }); } else if (!on && woke) { woke = false; a.pause(); }
      this.draw();
    };
    b.addEventListener('pointerdown', (e) => { if (!e.button) { b.setPointerCapture(e.pointerId); go(true); } });
    for (const t of ['pointerup', 'pointercancel', 'blur'] as const) b.addEventListener(t, () => go(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    // Else iOS takes a long press for selecting text, and Obsidian for a menu.
    b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); go(true); } });
    b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); go(false); } });
  }

  /** Every control says what is now. Nothing is made anew, so what you hold stays in your hand. */
  private shown(): void {
    const s = this.sound, c = this.card, on = (b: HTMLElement, is: boolean): void => { b.toggleClass('is-on', is); b.setAttr('aria-pressed', String(is)); };
    this.speed.setText(says('speed', s.speed)); this.speed.setAttr('aria-label', `Speed ${says('speed', s.speed)}`);
    if (this.speeds) for (const b of Array.from(this.speeds.querySelectorAll<HTMLElement>('[data-v]'))) on(b, Number(b.dataset.v) === s.speed);
    for (const i of Array.from(this.el.querySelectorAll('input'))) {
      const k = i.dataset.key as Slider, at = stepAt(k, s[k]), text = says(k, s[k]);
      if (Number(i.value) !== at) i.value = String(at);
      i.setAttr('aria-valuetext', text); i.parentElement!.style.setProperty('--at', String(at / (STEPS[k].length - 1)));
      i.parentElement!.nextElementSibling!.setText(text);
    }
    if (!c) return;
    const is = presetOf(s)?.id;
    for (const b of Array.from(c.querySelectorAll<HTMLElement>('[data-preset]'))) on(b, b.dataset.preset === is);
    for (const b of Array.from(c.querySelectorAll<HTMLElement>('[data-hum]'))) on(b, Number(b.dataset.hum) === s.hum);
    c.querySelector('.pdfr-sound-reset')!.toggleClass('is-idle', !Object.keys(changed({ ...s, speed: SOUND.speed })).length);
  }
}
