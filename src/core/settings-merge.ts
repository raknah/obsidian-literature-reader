/**
 * A plugin's data.json is one file that iCloud carries to every device. Saved whole, a phone would put back
 * what it read this morning over what the Mac saved since. Here a save changes only what was changed on this device.
 */
type Json = Record<string, unknown>;
const isObject = (x: unknown): x is Json => !!x && typeof x === 'object' && !Array.isArray(x);
const copy = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)) as T);
const same = (a: unknown, b: unknown): boolean => {
  if (isObject(a) && isObject(b)) { const k = new Set([...Object.keys(a), ...Object.keys(b)]); return [...k].every((x) => same(a[x], b[x])); }
  return JSON.stringify(a) === JSON.stringify(b);
};

/** `disk` with the changes made from `base` to `mine`. Lists count as one value. */
export function merged(base: Json, mine: Json, disk: Json): Json {
  const out: Json = {};
  for (const k of new Set([...Object.keys(disk), ...Object.keys(mine)])) {
    const b = base[k], m = mine[k], d = disk[k];
    const v = same(b, m) ? d : isObject(m) && isObject(d) ? merged(isObject(b) ? b : {}, m, d) : m;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Loads and saves one data.json. One save after the other. */
export class SharedFile {
  private readonly read: () => Promise<unknown>;
  private readonly write: (d: unknown) => Promise<void>;
  /** What was in memory when it was last loaded or saved. */
  private base: Json = {};
  private last: Promise<unknown> = Promise.resolve();
  constructor(read: () => Promise<unknown>, write: (d: unknown) => Promise<void>) { this.read = read; this.write = write; }

  private async disk(): Promise<Json | null> { try { const d = await this.read(); return isObject(d) ? d : null; } catch { return null; } }
  async load<T>(): Promise<T | null> { const d = await this.read(); this.base = isObject(d) ? copy(d) : {}; return d as T | null; }

  save(mine: object): Promise<void> {
    const run = this.last.then(async () => {
      const now = copy(mine) as Json, there = await this.disk();
      const next = there ? merged(this.base, now, there) : now;
      // Written for nothing, the file would travel to the other devices again.
      if (!there || !same(next, there)) await this.write(next);
      this.base = now;
    });
    this.last = run.catch(() => undefined);
    return run;
  }

  /**
   * The file was changed by another device. `take` gets what is to be in memory from now on, with what was changed here
   * and not saved yet, and must put it into `mine` itself, at once: `mine` is read only after the file, so nothing
   * changed meanwhile is missed, and a save that is waiting writes the same object.
   */
  changed(mine: object, take: (next: Json) => void): Promise<void> {
    const run = this.last.then(async () => {
      const there = await this.disk();
      if (!there) return;
      const next = merged(this.base, copy(mine) as Json, there);
      this.base = there;
      take(copy(next));
    });
    this.last = run.catch(() => undefined);
    return run;
  }
}
