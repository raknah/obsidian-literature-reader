/**
 * A plugin's data.json is one file that iCloud carries to every device. Saved whole, a phone would put back
 * what it read this morning over what the Mac saved since. Here a save changes only what was changed on this device.
 */
export type Json = Record<string, unknown>;
export const isObject = (x: unknown): x is Json => !!x && typeof x === 'object' && !Array.isArray(x);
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

/** One setting changed: where it is, what it was and what it is now (left out: not there). Lists count as one value. */
export interface Change { path: string[]; was?: unknown; now?: unknown }

export function changesBetween(base: Json, mine: Json, at: readonly string[] = []): Change[] {
  return [...new Set([...Object.keys(base), ...Object.keys(mine)])].flatMap((k): Change[] => {
    const was = base[k], now = mine[k], path = [...at, k];
    if (same(was, now)) return [];
    if (isObject(now) && (isObject(was) || was === undefined)) return changesBetween(isObject(was) ? was : {}, now, path);
    return [{ path, ...(was === undefined ? {} : { was: copy(was) }), ...(now === undefined ? {} : { now: copy(now) }) }];
  });
}

/** `data` with the changes made to it; one whose setting is no longer what it was is left out, unless `always`. */
export function withChanges(data: Json, changes: readonly Change[], always = false): Json {
  const out = copy(data);
  for (const c of changes) {
    const last = c.path[c.path.length - 1], way = c.path.slice(0, -1);
    let at: unknown = out;
    for (const k of way) at = isObject(at) ? at[k] : at === undefined ? undefined : null;
    if (at === null || (at !== undefined && !isObject(at)) || (!always && !same(isObject(at) ? at[last] : undefined, c.was))) continue;
    if (c.now === undefined) { if (isObject(at)) delete at[last]; continue; }
    let to = out;
    for (const k of way) { const next = to[k]; to = isObject(next) ? next : (to[k] = {}); }
    to[last] = copy(c.now);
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
  /** Where the changes go instead, while this device must not write the file (settings-relay.ts); null: it may. */
  private readonly aside: () => ((c: Change[]) => void) | null;
  constructor(read: () => Promise<unknown>, write: (d: unknown) => Promise<void>, aside: () => ((c: Change[]) => void) | null = () => null) { this.read = read; this.write = write; this.aside = aside; }

  private async disk(): Promise<Json | null> { try { const d = await this.read(); return isObject(d) ? d : null; } catch { return null; } }
  async load<T>(): Promise<T | null> { const d = await this.read(); this.base = isObject(d) ? copy(d) : {}; return d as T | null; }

  save(mine: object): Promise<void> {
    const run = this.last.then(async () => {
      const now = copy(mine) as Json, aside = this.aside();
      if (aside) { const c = changesBetween(this.base, now); this.base = now; if (c.length) aside(c); return; }
      const there = await this.disk();
      const next = there ? merged(this.base, now, there) : now;
      // Written for nothing, the file would travel to the other devices again.
      if (!there || !same(next, there)) await this.write(next);
      this.base = now;
    });
    this.last = run.catch(() => undefined);
    return run;
  }

  /** Another device's file has come that was not taken in: Obsidian overlooks one written before this device last saved. */
  async stale(): Promise<boolean> { await this.last; const there = await this.disk(); return !!there && !same(there, this.base); }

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
