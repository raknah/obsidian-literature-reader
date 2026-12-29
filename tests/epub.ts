/** Made-up EPUBs for the tests. No book is quoted here. */
import { deflateRawSync } from 'node:zlib';

/** A ZIP of these files; `packed`: compressed, as shops deliver them. */
export function zip(files: Record<string, string | Uint8Array>, packed = false): ArrayBuffer {
  const parts: Buffer[] = [], list: Buffer[] = []; let at = 0;
  for (const [name, says] of Object.entries(files)) {
    const raw = Buffer.from(says as string), data = packed ? deflateRawSync(raw) : raw, n = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(packed ? 8 : 0, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(packed ? 8 : 0, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, n, data); list.push(entry, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22), many = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(many, 8); end.writeUInt16LE(many, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...parts, dir, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}
/** The first bytes of a picture of this size. */
export function jpg(w: number, h: number, more = 0): Uint8Array { const a = new Uint8Array(5000 + more), v = new DataView(a.buffer); a.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8]); v.setUint16(13, h); v.setUint16(15, w); return a; }

export const page = (body: string): string => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>x</title><link rel="stylesheet" href="../s.css"/></head><body>${body}</body></html>`;
export interface Made { title?: string; authors?: string[]; isbn?: string; year?: string; files?: Record<string, string>; nav?: string; more?: Record<string, string | Uint8Array>; cover?: Uint8Array | null }
export const SECTIONS = {
  'one.xhtml': page('<h1>Chapter 1. The Lamp</h1><p>The keeper lit the lamp <em>each</em> evening.</p><p id="deep">It burned until the oil was gone.<a href="two.xhtml#n1">1</a></p>'),
  'two.xhtml': page('<h1>Chapter 2. The Tide</h1><p>Water came <span epub:type="pagebreak" id="p7" title="7"/>over the stones.</p><p id="n1">1. The oil was olive oil.</p>'),
};
/** The files of an EPUB of two chapters, unless other ones are given. */
export function files(o: Made = {}): Record<string, string | Uint8Array> {
  const all = o.files ?? SECTIONS, names = Object.keys(all);
  return {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'OPS/book.opf': `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${o.title ?? 'The Lamp Keeper: A Study of Light'}</dc:title>${(o.authors ?? ['Ada Winter']).map((a) => `<dc:creator>${a}</dc:creator>`).join('')}${o.isbn ? `<dc:identifier>urn:isbn:${o.isbn}</dc:identifier>` : ''}<dc:publisher>Small Press</dc:publisher><dc:date>${o.year ?? '1999-05-01'}</dc:date><dc:language>en</dc:language></metadata><manifest>${names.map((n, i) => `<item id="s${i}" href="text/${n}" media-type="application/xhtml+xml"/>`).join('')}<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>${o.cover === null ? '' : '<item id="c" href="c.jpg" properties="cover-image" media-type="image/jpeg"/>'}</manifest><spine>${names.map((_, i) => `<itemref idref="s${i}"/>`).join('')}</spine></package>`,
    'OPS/nav.xhtml': page(`<nav epub:type="toc"><ol>${o.nav ?? '<li><a href="text/one.xhtml">Chapter 1. The Lamp</a></li><li><a href="text/two.xhtml">Chapter 2. The Tide</a></li>'}</ol></nav>`),
    'OPS/s.css': 'p { color: red; margin-top: 1em }',
    ...(o.cover === null ? {} : { 'OPS/c.jpg': o.cover ?? jpg(800, 1200) }),
    ...Object.fromEntries(names.map((n) => [`OPS/text/${n}`, all[n as keyof typeof all]])), ...o.more,
  };
}
export const epub = (o: Made = {}, packed = false): ArrayBuffer => zip(files(o), packed);
