/** The files inside an EPUB, which is a ZIP. Each is unpacked when it is asked for: a textbook has thousands. */
export class Zip {
  private data: ArrayBuffer;
  private entries = new Map<string, { at: number; packed: number; size: number; how: number }>();
  private constructor(data: ArrayBuffer) { this.data = data; }

  /** Throws if it is no ZIP or its end is missing. */
  static open(data: ArrayBuffer): Zip {
    const zip = new Zip(data), v = new DataView(data), utf = new TextDecoder();
    let end = data.byteLength - 22;
    for (const least = Math.max(0, end - 65536); end >= least && v.getUint32(end, true) !== 0x06054b50; end--);
    if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Error('This is not a ZIP file');
    const many = v.getUint16(end + 10, true);
    let p = v.getUint32(end + 16, true);
    for (let i = 0; i < many; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('The list of files is damaged');
      const name = v.getUint16(p + 28, true);
      zip.entries.set(utf.decode(new Uint8Array(data, p + 46, name)), { how: v.getUint16(p + 10, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) });
      p += 46 + name + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return zip;
  }
  get names(): string[] { return [...this.entries.keys()]; }
  has(name: string): boolean { return this.entries.has(name); }
  size(name: string): number { return this.entries.get(name)?.size ?? 0; }

  async bytes(name: string): Promise<Uint8Array<ArrayBuffer>> {
    const e = this.entries.get(name);
    if (!e) throw new Error(`${name} is not in this book`);
    const v = new DataView(this.data);
    if (v.getUint32(e.at, true) !== 0x04034b50) throw new Error(`${name} is damaged`);
    const from = e.at + 30 + v.getUint16(e.at + 26, true) + v.getUint16(e.at + 28, true), packed = new Uint8Array(this.data, from, e.packed);
    if (e.how === 0) return packed;
    if (e.how !== 8) throw new Error(`${name} is packed in a way that is not known`);
    return new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  async text(name: string): Promise<string> {
    const b = await this.bytes(name);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    const said = /^<\?xml[^>]*encoding=["']([\w-]+)/.exec(new TextDecoder('latin1').decode(b.subarray(0, 120)))?.[1] ?? 'utf-8';
    try { return new TextDecoder(said).decode(b); } catch { return new TextDecoder().decode(b); }
  }
}
