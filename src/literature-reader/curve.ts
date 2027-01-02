/** What the controls do to the pitches, as one line like that of an equaliser: below the middle is taken away, above it lifted. */
import { cutsOf, type Cuts } from '../core/m4a.ts';
import { bands, type Bands, heightOf, pitchAt, taken } from '../core/spectrum.ts';
import { HARMONICS, nodesOf, notch, reach, shaped, type Sound } from '../core/tape-sound.ts';

/** Seconds of the tape from which the work of *Noise* is read, and how many of these stretches are kept. */
const PIECE = 8, KEPT = 12;
/** The first piece a decoder gives out is half a one: so many more are cut, and left out. */
const SPARE = 3;
/** Decibels at the upper and the lower edge; how long the line takes to go after the hand, in milliseconds. */
const HIGH = 12, LOW = -36, FOLLOW = 50;
const NAMED: readonly [number, string][] = [[100, '100 Hz'], [500, '500'], [2000, '2 kHz'], [6000, '6 kHz']];
const ALL = 11000;

export class Curve {
  readonly el: HTMLCanvasElement;
  private cuts: Cuts | null = null;
  private file: Blob;
  private there = new Map<number, Bands | null>();
  private sound: Sound; private at = 0; private near: keyof Sound | null = null;
  /** The line as it is drawn: behind what it should be while it moves. */
  private line: Float32Array | null = null;
  private frame = 0; private then = 0; private busy = false; private gone = false;

  constructor(into: HTMLElement, file: Blob, sound: Sound) {
    this.file = file; this.sound = sound;
    this.el = into.createEl('canvas', { cls: 'pdfr-curve', attr: { role: 'img', 'aria-label': 'What the controls do to low and high pitches' } });
  }
  /** What is set, where the needle is, and the control you are at. */
  set(sound: Sound, at: number, near: keyof Sound | null = this.near): void { this.sound = sound; this.at = at; this.near = near; void this.measure(); this.draw(); }
  drop(): void { this.gone = true; this.el.win.cancelAnimationFrame(this.frame); this.el.remove(); }

  private get piece(): number { return Math.max(0, Math.floor(this.at / PIECE)); }
  private async measure(): Promise<void> {
    if (this.busy || this.gone) return;
    this.busy = true;
    try {
      for (let n = this.piece; !this.gone && !this.there.has(n); n = this.piece) {
        this.there.set(n, null);
        this.there.set(n, await this.bands(n).catch((e) => { console.warn('Literature Reader: this stretch of the sound cannot be measured.', e); return null; }));
        for (const k of this.there.keys()) { if (this.there.size <= KEPT) break; if (k !== n) this.there.delete(k); }
        this.draw();
      }
    } finally { this.busy = false; }
  }
  private async bands(n: number): Promise<Bands | null> {
    const c = this.cuts ??= await cutsOf(async (a, b) => new Uint8Array(await this.file.slice(a, b).arrayBuffer()), this.file.size);
    if (!c || c.channels !== 2) return null;
    const many = Math.ceil((PIECE * c.rate) / c.per), a = Math.max(0, Math.min(c.count - many, Math.floor((n * PIECE * c.rate) / c.per)));
    const got = await new OfflineAudioContext(2, 1, c.rate).decodeAudioData((await c.cut(Math.max(0, a - SPARE), a + many)).buffer as ArrayBuffer), from = Math.max(0, got.length - many * c.per);
    return bands(got.getChannelData(0).subarray(from), got.getChannelData(1).subarray(from), c.rate);
  }

  private draw(): void { if (!this.frame && !this.gone) this.frame = this.el.win.requestAnimationFrame(() => { this.frame = 0; this.paint(); }); }
  private paint(): void {
    const c = this.el, w = c.clientWidth, h = c.clientHeight, dots = c.win.devicePixelRatio || 1, g = c.getContext('2d');
    if (!w || !h || !g) return;
    if (c.width !== Math.round(w * dots) || c.height !== Math.round(h * dots)) { c.width = Math.round(w * dots); c.height = Math.round(h * dots); }
    g.setTransform(dots, 0, 0, dots, 0, 0); g.clearRect(0, 0, w, h);
    // Without a measure, as at the very first moment, the line of the one before; and above what the file holds, its end.
    const near = [...this.there].filter(([, b]) => b).sort((a, b) => Math.abs(a[0] - this.piece) - Math.abs(b[0] - this.piece))[0]?.[1] ?? null, { raw, clean } = nodesOf(this.sound), less = near && clean > 0 ? taken(near, raw, clean) : null;
    const y = (db: number): number => 6 + ((HIGH - Math.min(HIGH, Math.max(LOW, db))) / (HIGH - LOW)) * (h - 24), x = (hz: number): number => heightOf(hz, ALL) * w;
    const noise = (hz: number): number => { if (!less || !near) return 0; const p = Math.min(less.length - 1, Math.max(0, heightOf(hz, near.top) * less.length - 0.5)), i = Math.floor(p); return less[i] + ((less[i + 1] ?? less[i]) - less[i]) * (p - i); };
    const want = Float32Array.from({ length: w + 1 }, (_, i) => { const hz = pitchAt(i / w, ALL); return shaped(this.sound, hz) + noise(hz); });
    // The cuts for the hum are narrower than a pixel: the pixel they lie in shows their depth.
    if (this.sound.hum) for (const n of HARMONICS) { const { hz } = notch(this.sound.hum, n), i = Math.round(x(hz)); want[i] = Math.min(want[i], shaped(this.sound, hz) + noise(hz)); }
    const now = performance.now(), still = c.win.matchMedia('(prefers-reduced-motion: reduce)').matches, part = !this.line || this.line.length !== want.length || still ? 1 : 1 - Math.exp(Math.max(-60, this.then - now) / FOLLOW);
    let off = 0;
    this.line = part === 1 ? want : this.line!.map((v, i) => { const d = want[i] - v; off = Math.max(off, Math.abs(d)); return v + d * part; });
    this.then = now;

    const style = c.win.getComputedStyle(c), ink = style.color, red = style.caretColor, zero = y(0), line = this.line;
    const rule = (x0: number, y0: number, x1: number, y1: number, alpha: number): void => { g.globalAlpha = alpha; g.fillStyle = ink; g.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)); };
    g.font = `${style.fontSize} ${style.fontFamily}`; g.textAlign = 'center';
    for (const [hz, name] of NAMED) { rule(Math.round(x(hz)), 0, 0, h - 17, 0.1); g.globalAlpha = 0.6; g.fillText(name, x(hz), h - 3); }
    rule(0, Math.round(zero), w, 0, 0.28);
    if (this.near) for (const hz of reach(this.near, this.sound)) rule(Math.round(x(hz)), 0, 0, h - 17, 0.6);
    const path = new Path2D(); line.forEach((v, i) => (i ? path.lineTo(i, y(v)) : path.moveTo(i, y(v))));
    const area = new Path2D(path); area.lineTo(w, zero); area.lineTo(0, zero); area.closePath();
    for (const [from, to, colour, alpha] of [[0, zero, ink, 0.14], [zero, h, red, 0.2]] as const) { g.save(); g.beginPath(); g.rect(0, from, w, to - from); g.clip(); g.globalAlpha = alpha; g.fillStyle = colour; g.fill(area); g.restore(); }
    g.globalAlpha = 1; g.strokeStyle = ink; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(path);
    if (off > 0.05) this.draw(); else if (this.line !== want) this.line = want;
  }
}
