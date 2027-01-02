/**
 * Where the pieces of sound lie in an m4a file (AAC in MP4), so that a few seconds of a seven-hour tape can be decoded
 * without the rest. What is cut out is given as ADTS, which every browser decodes by itself. Pure: it reads through a function.
 */
export type Read = (from: number, to: number) => Promise<Uint8Array>;
/** One piece is `per` samples. */
export interface Cuts { rate: number; channels: number; per: number; count: number; cut(from: number, to: number): Promise<Uint8Array> }

const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);
const name = (b: Uint8Array, at: number): string => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

/** The content of a box inside another, by its path. */
function inside(b: Uint8Array, path: readonly string[]): Uint8Array | null {
  const v = view(b), [want, ...rest] = path;
  for (let at = 0; at + 8 <= b.length;) {
    let n = v.getUint32(at), head = 8;
    if (n === 1) { n = Number(v.getBigUint64(at + 8)); head = 16; } else if (n === 0) n = b.length - at;
    if (n < head) return null;
    if (name(b, at + 4) === want) { const got = b.subarray(at + head, at + n), deep = rest.length ? inside(got, rest) : got; if (deep) return deep; }
    at += n;
  }
  return null;
}
/** What kind of AAC it is stands in two bytes behind the tag 5 of the box esds. */
function kind(stsd: Uint8Array): { rate: number; index: number; channels: number } | null {
  let at = -1;
  for (let i = 0; i + 4 < stsd.length; i++) if (name(stsd, i) === 'esds') { at = i + 8; break; }
  if (at < 0) return null;
  const size = (): number => { let n = 0, c; do { c = stsd[at++]; n = (n << 7) | (c & 127); } while (c & 128 && at < stsd.length); return n; };
  while (at < stsd.length) {
    const tag = stsd[at++], n = size();
    if (tag === 3) at += 3; else if (tag === 4) at += 13; else if (tag === 5) {
      const two = (stsd[at] << 8) | stsd[at + 1], index = (two >> 7) & 15, channels = (two >> 3) & 15;
      return two >> 11 === 2 && RATES[index] && channels ? { rate: RATES[index], index, channels } : null;
    } else at += n;
  }
  return null;
}

/** Null: not such a file, or one of a kind that cannot be cut so. */
export async function cutsOf(read: Read, length: number): Promise<Cuts | null> {
  let moov: Uint8Array | null = null;
  for (let at = 0; at + 8 <= length;) {
    const h = await read(at, Math.min(length, at + 16)), v = view(h);
    let n = v.getUint32(0), head = 8;
    if (n === 1 && h.length >= 16) { n = Number(v.getBigUint64(8)); head = 16; } else if (n === 0) n = length - at;
    if (n < head) return null;
    if (name(h, 4) === 'moov') { moov = await read(at + head, at + n); break; }
    at += n;
  }
  const table = moov && inside(moov, ['trak', 'mdia', 'minf', 'stbl']);
  if (!table) return null;
  const box = (k: string): DataView | null => { const b = inside(table, [k]); return b && view(b); };
  const stsd = inside(table, ['stsd']), is = stsd && kind(stsd), stsz = box('stsz'), stsc = box('stsc'), stts = box('stts'), co = box('stco'), co64 = box('co64'), chunks = co ?? co64;
  if (!is || !stsz || !stsc || !stts || !chunks) return null;
  const one = stsz.getUint32(4), count = stsz.getUint32(8), many = chunks.getUint32(4), runs = stsc.getUint32(4);
  const from = new Float64Array(count), size = new Uint32Array(count);
  for (let i = 0; i < count; i++) size[i] = one || stsz.getUint32(12 + 4 * i);
  for (let c = 0, i = 0, run = 0; c < many && i < count; c++) {
    while (run + 1 < runs && stsc.getUint32(8 + 12 * (run + 1)) <= c + 1) run++;
    let at = co ? co.getUint32(8 + 4 * c) : Number(co64!.getBigUint64(8 + 8 * c));
    for (let k = stsc.getUint32(12 + 12 * run); k > 0 && i < count; k--, i++) { from[i] = at; at += size[i]; }
  }
  return {
    rate: is.rate, channels: is.channels, per: stts.getUint32(12) || 1024, count,
    async cut(a, b) {
      a = Math.max(0, a); b = Math.min(count, b);
      let all = 0, low = Infinity, high = 0;
      for (let i = a; i < b; i++) { all += size[i] + 7; low = Math.min(low, from[i]); high = Math.max(high, from[i] + size[i]); }
      if (b <= a) return new Uint8Array();
      const src = await read(low, high), to = new Uint8Array(all);
      for (let i = a, at = 0; i < b; i++) {
        const n = size[i] + 7;
        // The head of ADTS: no checksum, AAC-LC, the rate, the channels, the length.
        to.set([0xff, 0xf1, (1 << 6) | (is.index << 2) | (is.channels >> 2), ((is.channels & 3) << 6) | (n >> 11), (n >> 3) & 255, ((n & 7) << 5) | 31, 0xfc], at);
        to.set(src.subarray(from[i] - low, from[i] - low + size[i]), at + 7);
        at += n;
      }
      return to;
    },
  };
}
