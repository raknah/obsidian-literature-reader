/**
 * Plays a tape. Its file has two channels that are not stereo: left the recording as it is, right the same with only the
 * voice left. Here they become one voice for both ears, mixed and shaped as `Sound` says (core/tape-sound.ts).
 */
import { CLARITY, HARMONICS, nodesOf, notch, type Nodes, type Sound, SOUND, STEEP, WARMTH } from '../core/tape-sound.ts';

/** Seconds in which a change is two thirds of the way: short enough to be heard at once, long enough not to click. */
const GLIDE = 0.03;
/** The limiter: from here on, in dB, it holds back; its lift is taken back again, so that a quiet voice stays as it is. */
const LIMIT = { threshold: -2, knee: 0, ratio: 20, attack: 0.001, release: 0.12 }, LIFT = 10 ** ((0.6 * LIMIT.threshold * (1 - 1 / LIMIT.ratio)) / 20);
/** For *Evenness*. The node looks ahead by so many seconds, and what goes past it must wait as long. */
const PRESS = { threshold: -38, knee: 12, ratio: 5, attack: 0.005, release: 0.2 }, AHEAD = 0.006;
/** What slips past the limiter is bent, never cut: up to here nothing changes, and nothing gets louder than the top. */
const STRAIGHT = 0.8, TOP = 0.97, ROOM = 4;
const bend = (): Float32Array<ArrayBuffer> => Float32Array.from({ length: 16385 }, (_, i) => { const x = (i / 8192 - 1) * ROOM, a = Math.abs(x); return a <= STRAIGHT ? x : Math.sign(x) * (STRAIGHT + (TOP - STRAIGHT) * Math.tanh((a - STRAIGHT) / (TOP - STRAIGHT))); });

type Level = Exclude<keyof Nodes, 'rumble' | 'hiss' | 'hum50' | 'hum60'>;

/** The player whose name stands on the lock screen: the last one that was started. */
let holder: TapeAudio | null = null;
/** Seconds: the buttons of the lock screen and of headphones, where the system does not say how far. */
const JUMP = 15;

/** All there is between the file and the ears. Works in any audio context, so that it can be measured without being heard. */
export class Chain {
  readonly out: AudioNode;
  /** The recording, and what became of it, both before *Volume*: for telling how loud they are. */
  readonly was: AudioNode;
  readonly is: AudioNode;
  private readonly c: BaseAudioContext;
  private readonly level: Record<Level, AudioParam>;
  private readonly rumble: AudioParam[];
  private readonly hiss: AudioParam[];
  private readonly hum: Record<50 | 60, AudioParam[]>;
  private readonly shaped: GainNode;
  private readonly plain: GainNode;

  constructor(c: BaseAudioContext, source: AudioNode, sound: Sound) {
    this.c = c;
    // A file with a single channel is heard as well: it is then the same in both.
    const two = new GainNode(c, { channelCount: 2, channelCountMode: 'explicit' }), split = new ChannelSplitterNode(c, { numberOfOutputs: 2 });
    const raw = new GainNode(c), clean = new GainNode(c), mono = new GainNode(c, { channelCount: 1, channelCountMode: 'explicit' });
    two.connect(split);
    split.connect(raw, 0); split.connect(clean, 1); raw.connect(mono); clean.connect(mono);

    let at: AudioNode = mono;
    const filter = (type: BiquadFilterType, frequency: number, Q: number): BiquadFilterNode => { const f = new BiquadFilterNode(c, { type, frequency, Q }); at.connect(f); at = f; return f; };
    this.rumble = STEEP.map((q) => filter('highpass', 2, q).frequency);
    const cuts = (hum: 50 | 60): AudioParam[] => HARMONICS.map((n) => { const { hz, q } = notch(hum, n); return filter('peaking', hz, q).gain; });
    this.hum = { 50: cuts(50), 60: cuts(60) };
    const warmth = filter('lowshelf', WARMTH, 0), clarity = filter('peaking', CLARITY.hz, CLARITY.q);
    this.hiss = STEEP.map((q) => filter('lowpass', c.sampleRate * 0.45, q).frequency);
    // *Evenness* mixes: a compressor whose settings are turned while it works clicks (measured), and one that stands still does not.
    const press = new DynamicsCompressorNode(c, PRESS), wait = new DelayNode(c, { maxDelayTime: 0.1, delayTime: AHEAD }), free = new GainNode(c), pressed = new GainNode(c), even = new GainNode(c);
    at.connect(wait); wait.connect(free); free.connect(even);
    at.connect(press); press.connect(pressed); pressed.connect(even);

    // Two doors before the volume, of which one is open: what the sliders make, and the recording as it is.
    this.shaped = new GainNode(c); this.plain = new GainNode(c, { gain: 0 });
    const volume = new GainNode(c), limit = new DynamicsCompressorNode(c, LIMIT), fit = new GainNode(c, { gain: LIFT / ROOM }), last = new WaveShaperNode(c, { curve: bend() });
    even.connect(this.shaped); split.connect(this.plain, 0);
    this.shaped.connect(volume); this.plain.connect(volume);
    volume.connect(limit); limit.connect(fit); fit.connect(last);

    this.was = split; this.is = even; this.out = last;
    this.level = { raw: raw.gain, clean: clean.gain, clarity: clarity.gain, warmth: warmth.gain, free: free.gain, pressed: pressed.gain, volume: volume.gain };
    this.set(sound, true);
    source.connect(two);
  }

  private to(p: AudioParam, v: number, now = false): void { if (now) p.value = v; else p.setTargetAtTime(v, this.c.currentTime, GLIDE); }
  /** Everything glides to where it belongs. `now`: it stands there from the first moment. */
  set(s: Sound, now = false): void {
    const n = nodesOf(s), top = this.c.sampleRate * 0.45;
    for (const k of Object.keys(this.level) as Level[]) this.to(this.level[k], n[k], now);
    for (const p of this.rumble) this.to(p, n.rumble, now);
    for (const p of this.hiss) this.to(p, Math.min(top, n.hiss), now);
    for (const p of this.hum[50]) this.to(p, n.hum50, now);
    for (const p of this.hum[60]) this.to(p, n.hum60, now);
  }
  /** The recording as it is, `gain` times as loud; null: what the sliders make. */
  original(gain: number | null): void { this.to(this.plain.gain, gain ?? 0); this.to(this.shaped.gain, gain === null ? 1 : 0); }
}

export interface Heard { time?(at: number): void; state?(playing: boolean): void }
/** Milliseconds between two looks at how loud it is, and how much of what was heard before still counts. */
const LOOK = 200, KEEP = 0.94;

export class TapeAudio {
  /** The player itself, never shown. */
  readonly el: HTMLAudioElement;
  private sound: Sound;
  private ctx: AudioContext | null = null;
  private chain: Chain | null = null;
  private ears: { was: AnalyserNode; is: AnalyserNode } | null = null;
  /** The energy of both over the last seconds. The loud parts weigh most, and those are the voice. */
  private heard = { was: 0, is: 0 };
  private looked = 0;
  private original = false;
  private frame = 0;
  /** When the last picture came. */
  private drawn = 0;
  private rest = 0;
  /** Where you want to be, while the file is not yet known. */
  private wanted: number | null = null;
  private gone = false;
  private title = '';
  private readonly more = new Set<Heard>();
  /** For its owner: the time, with every picture while it plays and after each jump; whether it plays, when that changes; the end of the tape. */
  onTime: ((at: number) => void) | null = null;
  onState: ((playing: boolean) => void) | null = null;
  onEnd: (() => void) | null = null;

  constructor(sound: Sound = SOUND, doc: Document = document) {
    this.sound = { ...sound };
    const el = this.el = doc.createElement('audio');
    el.preload = 'auto';
    this.pace();
    el.addEventListener('play', () => { window.clearTimeout(this.rest); this.claim(); this.say(); this.run(); });
    el.addEventListener('pause', () => { this.say(); this.tell(); this.doze(); this.place(); });
    el.addEventListener('ended', () => { this.say(); this.tell(); this.onEnd?.(); });
    el.addEventListener('seeked', () => { this.tell(); this.place(); });
    // No pictures are drawn in a window that is hidden or covered; the file still tells how far it is. Not where the pictures have told it.
    el.addEventListener('timeupdate', () => { if (this.playing && performance.now() - this.drawn > 200) this.tell(); });
    el.addEventListener('ratechange', () => this.place());
    // The browser sets the speed back when it loads a file.
    el.addEventListener('loadedmetadata', () => { this.pace(); if (this.wanted !== null) { el.currentTime = this.wanted; this.wanted = null; } this.tell(); this.place(); });
    doc.addEventListener('visibilitychange', this.wake);
  }

  /** The tape itself: a blob: address, which stays its owner's, or one of the page's own origin, from which a phone takes only as much as it needs. */
  load(url: string): Promise<void> {
    const el = this.el;
    return new Promise((done, failed) => {
      const end = (f: () => void) => (): void => { window.clearTimeout(late); el.removeEventListener('loadedmetadata', good); el.removeEventListener('error', bad); f(); };
      const good = end(done), bad = end(() => { if (this.gone) done(); else failed(new Error(el.error?.message || 'This sound cannot be played.')); });
      el.addEventListener('loadedmetadata', good); el.addEventListener('error', bad);
      // A phone may look into the file only at the first press: that is no reason to wait.
      const late = window.setTimeout(good, 4000);
      el.src = url; el.load();
    });
  }

  // ---- what happens -----------------------------------------------------------------------------------

  /** The same for others than its owner: the deck. Gives back how to stop it. */
  listen(h: Heard): () => void { this.more.add(h); return () => { this.more.delete(h); }; }
  private tell(): void { if (this.gone) return; const at = this.time; this.onTime?.(at); for (const h of this.more) h.time?.(at); }
  private say(): void { if (this.gone) return; const on = this.playing; this.onState?.(on); for (const h of this.more) h.state?.(on); }
  private get win(): Window { return this.el.ownerDocument.defaultView ?? window; }
  private run(): void { this.win.cancelAnimationFrame(this.frame); this.frame = this.win.requestAnimationFrame(() => this.tick()); }
  private tick(): void { if (!this.playing) return; this.drawn = performance.now(); this.tell(); this.measure(); this.run(); }

  // ---- the player -------------------------------------------------------------------------------------

  get time(): number { return this.wanted ?? this.el.currentTime; }
  get length(): number { return Number.isFinite(this.el.duration) ? this.el.duration : 0; }
  get playing(): boolean { return !this.el.paused && !this.el.ended; }
  /** Whether it plays now. The first press also opens the way to the loudspeaker, which no browser allows before one. */
  async play(): Promise<boolean> {
    if (this.gone || !this.el.src) return false;
    this.open();
    if (this.ctx?.state !== 'running') void this.ctx?.resume().catch(() => undefined);
    // A pause before it has begun breaks it off: nothing has gone wrong then.
    try { await this.el.play(); } catch { return false; }
    return this.playing;
  }
  pause(): void { this.el.pause(); }
  toggle(): void { if (this.playing) this.pause(); else void this.play(); }
  seek(at: number): void {
    const to = Math.min(this.length || Infinity, Math.max(0, at));
    if (this.el.readyState > 0) this.el.currentTime = to; else this.wanted = to;
    this.tell();
  }
  nudge(by: number): void { this.seek(this.time + by); }

  // ---- the lock screen, headphones and the keys of the keyboard -----------------------------------------

  /** What is played, as the system shows it. */
  setTitle(title: string): void { this.title = title; if (holder === this) this.name(); }
  private get media(): MediaSession | null { return this.win.navigator.mediaSession ?? null; }
  private name(): void {
    const m = this.media, Data = (this.win as Window & { MediaMetadata?: typeof MediaMetadata }).MediaMetadata;
    if (m && Data) m.metadata = new Data({ title: this.title });
  }
  /** The system's buttons are this tape's from now on, and so is the loudspeaker: nobody can hear two at once. */
  private claim(): void {
    if (holder === this) { this.place(); return; }
    holder?.pause(); holder = this;
    this.name();
    this.buttons({
      play: () => void this.play(), pause: () => this.pause(),
      seekbackward: (d) => this.nudge(-(d.seekOffset || JUMP)), seekforward: (d) => this.nudge(d.seekOffset || JUMP),
      seekto: (d) => { if (typeof d.seekTime === 'number') this.seek(d.seekTime); },
    });
    this.place();
  }
  private buttons(all: Partial<Record<MediaSessionAction, MediaSessionActionHandler | null>>): void {
    // Each alone: a system that does not know one of them throws.
    for (const [k, f] of Object.entries(all)) try { this.media?.setActionHandler(k as MediaSessionAction, f); } catch { /* it has no such button */ }
  }
  /** Where you are, told when it changes by more than time going by: the system counts on by itself. */
  private place(): void {
    const m = this.media;
    if (!m || holder !== this || this.gone) return;
    m.playbackState = this.playing ? 'playing' : 'paused';
    if (this.length) try { m.setPositionState?.({ duration: this.length, position: Math.min(this.length, this.time), playbackRate: this.sound.speed }); } catch { /* an older system */ }
  }
  private yield(): void {
    if (holder !== this) return;
    holder = null;
    this.buttons({ play: null, pause: null, seekbackward: null, seekforward: null, seekto: null });
    const m = this.media;
    if (m) { m.metadata = null; m.playbackState = 'none'; try { m.setPositionState?.(); } catch { /* an older system */ } }
  }

  // ---- its sound --------------------------------------------------------------------------------------

  set(s: Sound): void { this.sound = { ...s }; this.chain?.set(s); this.pace(); }
  private pace(): void {
    const el = this.el as HTMLAudioElement & { webkitPreservesPitch?: boolean };
    // The pitch stays yours: a voice at double speed is fast, not small.
    el.preservesPitch = true; el.webkitPreservesPitch = true;
    el.defaultPlaybackRate = el.playbackRate = this.sound.speed;
    if (!this.chain) el.volume = Math.min(1, this.sound.volume);
  }
  /** While you hold the key: the recording as it is, as loud as what you were hearing. Then back. */
  compare(on: boolean): void {
    if (on === this.original) return;
    this.original = on;
    const { was, is } = this.heard;
    this.chain?.original(on ? (was > 0 && is > 0 ? Math.min(3, Math.max(0.3, Math.sqrt(is / was))) : 1) : null);
  }
  get comparing(): boolean { return this.original; }

  /** The element can be tied to a context once and for all: so the source comes last, when all that could fail has not. */
  private open(): void {
    // An iPhone plays Web Audio as it plays the sounds of a game: silent when its switch is. A tape is meant to be heard.
    const session = (this.win.navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) try { session.type = 'playback'; } catch { /* as it was */ }
    if (this.ctx || this.chain || !this.near()) return;
    let c: AudioContext | null = null;
    try {
      c = new (this.win as Window & typeof globalThis).AudioContext({ latencyHint: 'playback' });
      const gate = new GainNode(c), chain = new Chain(c, gate, this.sound), ear = (): AnalyserNode => new AnalyserNode(c!, { fftSize: 8192 }), ears = { was: ear(), is: ear() };
      chain.was.connect(ears.was, 0); chain.is.connect(ears.is);
      c.createMediaElementSource(this.el).connect(gate);
      chain.out.connect(c.destination);
      this.ctx = c; this.chain = chain; this.ears = ears;
      c.addEventListener('statechange', this.wake);
      this.el.volume = 1;
      if (this.original) chain.original(1);
    } catch (e) {
      // Without it the file still plays: the recording in one ear, the voice in the other.
      console.warn('Literature Reader: the sound of this tape cannot be shaped here.', e);
      void c?.close().catch(() => undefined);
    }
  }
  /** The sound of another origin goes through the filters as silence: such a file is better played as it is. */
  private near(): boolean {
    const u = new URL(this.el.src, this.win.location.href), here = this.win.location;
    return u.protocol === 'blob:' || u.protocol === 'data:' || (u.protocol === here.protocol && u.host === here.host);
  }
  /** A call, another app or a locked screen can take the loudspeaker away: back with it, while the tape runs. */
  private readonly wake = (): void => { if (this.playing && this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => undefined); };
  /** A tape that stands still costs nothing: the way to the loudspeaker sleeps until the next press. */
  private doze(): void { window.clearTimeout(this.rest); this.rest = window.setTimeout(() => { if (!this.playing && this.ctx?.state === 'running') void this.ctx.suspend().catch(() => undefined); }, 2000); }
  private measure(): void {
    const now = performance.now();
    if (!this.ears || now - this.looked < LOOK) return;
    this.looked = now;
    for (const k of ['was', 'is'] as const) {
      const a = new Float32Array(this.ears[k].fftSize);
      this.ears[k].getFloatTimeDomainData(a);
      let sum = 0;
      for (const v of a) sum += v * v;
      this.heard[k] = this.heard[k] * KEEP + sum;
    }
  }

  drop(): void {
    if (this.gone) return;
    this.yield();
    this.gone = true;
    this.el.ownerDocument.removeEventListener('visibilitychange', this.wake); this.ctx?.removeEventListener('statechange', this.wake);
    this.onTime = this.onState = this.onEnd = null; this.more.clear();
    this.win.cancelAnimationFrame(this.frame);
    this.el.pause(); window.clearTimeout(this.rest);
    this.el.removeAttribute('src'); this.el.load();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null; this.ears = null;
  }
}
