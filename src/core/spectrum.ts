/** What the slider *Noise* takes from each pitch. It is no filter with a shape of its own: that depends on the tape, so it is measured around the needle. Pure. */

/** Steps of pitch, from the lowest to the highest. */
export const ROWS = 96;
const LOW = 40, HIGH = 11000;
/** Between the ear's scale and the octaves of a piano: up to here even, above it by ratios. Hum and rumble get room, and so do the consonants. */
const CORNER = 200;
export const topOf = (rate: number): number => Math.min(HIGH, rate * 0.49);
const bent = (hz: number): number => Math.log(1 + hz / CORNER);
/** Where a pitch stands, 0 at the left end and 1 at the right; and back. */
export const heightOf = (hz: number, top: number): number => (bent(hz) - bent(LOW)) / (bent(top) - bent(LOW));
export const pitchAt = (y: number, top: number): number => CORNER * (Math.exp(bent(LOW) + y * (bent(top) - bent(LOW))) - 1);

/** In place; the length is a power of two. */
function fourier(re: Float64Array, im: Float64Array, cos: Float64Array, sin: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const c = cos[k * step], s = sin[k * step], a = i + k, b = a + half, x = re[b] * c + im[b] * s, y = im[b] * c - re[b] * s;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
/** Samples looked at in one go: some 60 to 120 milliseconds, enough to tell the hum of 50 Hz from a voice. */
const sizeOf = (rate: number): number => 2 ** Math.ceil(Math.log2(rate * 0.06));

/** The energy of a stretch, pitch by pitch: of the recording, of the voice alone, and what both have in common. */
export interface Bands { top: number; raw: Float64Array; clean: Float64Array; both: Float64Array }
export function bands(raw: Float32Array, clean: Float32Array, rate: number): Bands {
  const n = sizeOf(rate), top = topOf(rate), half = n / 2, of = (f: (i: number) => number, m = n): Float64Array => Float64Array.from({ length: m }, (_, i) => f(i));
  const hann = of((i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)), cos = of((i) => Math.cos((2 * Math.PI * i) / n), half), sin = of((i) => Math.sin((2 * Math.PI * i) / n), half);
  const re = new Float64Array(n), im = new Float64Array(n), sum = [0, 1, 2].map(() => new Float64Array(half + 1));
  for (let at = 0; at + n <= raw.length; at += half) {
    // Both channels at once, one as the real part and the other as the imaginary.
    for (let i = 0; i < n; i++) { re[i] = raw[at + i] * hann[i]; im[i] = clean[at + i] * hann[i]; }
    fourier(re, im, cos, sin);
    for (let i = 0; i <= half; i++) {
      const j = (n - i) % n, a = re[i] + re[j], b = im[i] - im[j], c = im[i] + im[j], d = re[j] - re[i];
      sum[0][i] += a * a + b * b; sum[1][i] += c * c + d * d; sum[2][i] += a * c + b * d;
    }
  }
  const edge = Array.from({ length: ROWS + 1 }, (_, r) => (pitchAt(r / ROWS, top) * n) / rate);
  const rows = (p: Float64Array): Float64Array => Float64Array.from({ length: ROWS }, (_, r) => {
    let s = 0, k = 0;
    for (let i = Math.ceil(edge[r]); i < edge[r + 1]; i++) { s += p[i]; k++; }
    const m = (edge[r] + edge[r + 1]) / 2, i = Math.floor(m);
    return k ? s / k : p[i] + (p[Math.min(half, i + 1)] - p[i]) * (m - i);
  });
  // Calm enough to be read: each step with its neighbours.
  const calm = (p: Float64Array): Float64Array => p.map((_, r) => { let s = 0, k = 0; for (let i = Math.max(0, r - 2); i <= Math.min(ROWS - 1, r + 2); i++) { const w = 3 - Math.abs(i - r); s += p[i] * w; k += w; } return s / k; });
  return { top, raw: calm(rows(sum[0])), clean: calm(rows(sum[1])), both: calm(rows(sum[2])) };
}
/** How much is left of each pitch when so much of the recording and so much of the voice are mixed: dB, 0 where nothing is taken. */
export function taken(b: Bands, raw: number, clean: number): Float32Array {
  return Float32Array.from(b.raw, (r, i) => (r > 0 ? 10 * Math.log10(Math.max(1e-6, (raw * raw * r + clean * clean * b.clean[i] + 2 * raw * clean * b.both[i]) / r)) : 0));
}
