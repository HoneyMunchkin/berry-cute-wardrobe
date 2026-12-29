import * as O from './options';
import { BUCKET, db } from './supabase';
import type { Item, SetRow } from './types';

// One locked file with every record and photo. It is made on the phone, and the password never leaves it.
const TABLES = ['children', 'measurements', 'sets', 'items', 'item_photos', 'item_events', 'outfits', 'outfit_items', 'wear_log', 'wishes', 'gift_cards', 'settings'] as const;
const ORDER: Record<string, string[]> = { outfit_items: ['outfit_id', 'item_id'], settings: ['household_id'], measurements: ['measured_on', 'id'], wear_log: ['worn_on', 'id'] };
type Row = Record<string, any>;
export type Contents = { version: 1; made_at: string; tables: Record<(typeof TABLES)[number], Row[]>; photos: { path: string; size: number }[] };
const MAGIC = new TextEncoder().encode('BCWBACK1'), ROUNDS = 600_000;

async function everything(table: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db.from(table).select('*');
    for (const c of ORDER[table] ?? ['id']) q = q.order(c);
    const { data, error } = await q.range(from, from + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) return out;
  }
}
async function photosFor(paths: string[], step: (n: number) => void): Promise<Uint8Array<ArrayBuffer>[]> {
  const out: Uint8Array<ArrayBuffer>[] = new Array(paths.length); let at = 0, done = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (at < paths.length) { const k = at++; const { data, error } = await db.storage.from(BUCKET).download(paths[k]); if (error) throw error; out[k] = new Uint8Array(await data.arrayBuffer()); step(++done); }
  }));
  return out;
}

async function lockKey(password: string, salt: BufferSource) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function lock(c: Contents, photos: Uint8Array<ArrayBuffer>[], password: string): Promise<Blob> {
  const text = new TextEncoder().encode(JSON.stringify(c)), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, text.length);
  const plain = await new Blob([len, text, ...photos]).arrayBuffer(), salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  return new Blob([MAGIC, salt, iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: MAGIC }, await lockKey(password, salt), plain)], { type: 'application/octet-stream' });
}
export async function unlock(file: Blob, password: string): Promise<{ contents: Contents; photos: Map<string, Uint8Array<ArrayBuffer>> }> {
  const b = new Uint8Array(await file.arrayBuffer());
  if (b.length < 60 || !MAGIC.every((x, k) => b[k] === x)) throw new Error('not_backup');
  let plain: Uint8Array<ArrayBuffer>;
  // A wrong password and a damaged file both fail here: nothing is read unless every byte checks out.
  try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(24, 36), additionalData: MAGIC }, await lockKey(password, b.slice(8, 24)), b.slice(36))); } catch { throw new Error('wrong_password'); }
  const n = new DataView(plain.buffer).getUint32(0), contents = JSON.parse(new TextDecoder().decode(plain.slice(4, 4 + n))) as Contents;
  if (contents.version !== 1) throw new Error('not_backup');
  const photos = new Map<string, Uint8Array<ArrayBuffer>>(); let at = 4 + n;
  for (const p of contents.photos) { photos.set(p.path, plain.slice(at, at + p.size)); at += p.size; }
  return { contents, photos };
}

export async function makeBackup(password: string, say: (s: string) => void) {
  say('Reading the records…');
  const lists = await Promise.all(TABLES.map(everything)), tables = Object.fromEntries(TABLES.map((t, k) => [t, lists[k]])) as Contents['tables'];
  const cuts = tables.item_photos.flatMap((p) => (p.cutout ? [p.cutout as string] : [])), paths = [...tables.item_photos.map((p) => p.path as string), ...tables.sets.flatMap((r) => r.photos as string[]), ...cuts], photos = await photosFor(paths, (n) => say(`Reading photos: ${n} of ${paths.length}`));
  say('Locking the file…');
  const blob = await lock({ version: 1, made_at: new Date().toISOString(), tables, photos: paths.map((path, k) => ({ path, size: photos[k].length })) }, photos, password);
  // Opens the finished file again before calling it good.
  say('Checking the file opens…');
  const back = await unlock(blob, password);
  if (back.contents.tables.items.length !== tables.items.length || back.photos.size !== paths.length) throw new Error('check_failed');
  return { blob, items: tables.items.length, photos: paths.length - cuts.length };
}

/** The same file always gives the same new ids in a household, so running a restore twice finishes it rather than doubling it. */
async function newIds(household: string, old: string[]) {
  const made = await Promise.all(old.map(async (o) => {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${household}|${o}`)))].map((x) => x.toString(16).padStart(2, '0')).join('');
    return [o, `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`] as const;
  }));
  return new Map(made);
}

/** Puts a backup into an empty wardrobe, or carries on with one this same file has already started. */
export async function restore(household: string, c: Contents, photos: Map<string, Uint8Array<ArrayBuffer>>, say: (s: string) => void) {
  // Backups made before sets or gift cards existed don't have those lists.
  const T = { ...c.tables, sets: c.tables.sets ?? [], gift_cards: c.tables.gift_cards ?? [] }, ids = await newIds(household, [...[T.children, T.measurements, T.sets, T.items, T.outfits, T.wear_log, T.wishes, T.gift_cards].flatMap((t) => t.map((r) => r.id as string)), ...T.item_photos.flatMap((p) => [p.path as string, ...(p.cutout ? [p.cutout as string] : [])]), ...T.sets.flatMap((r) => r.photos as string[])]);
  const id = (old: string) => { const n = ids.get(old); if (!n) throw new Error('not_backup'); return n; }, kid = (old: string | null) => (old ? id(old) : null), ours = new Set(ids.values());
  say('Checking the wardrobe is empty…');
  for (const t of ['children', 'items', 'wishes', 'gift_cards', 'sets'] as const) if ((await everything(t)).some((r) => !ours.has(r.id))) throw new Error('not_empty');

  const only = (r: Row, keys: string[]) => Object.fromEntries(keys.filter((k) => k in r).map((k) => [k, r[k]]));
  const ok = (r: { error: unknown }) => { if (r.error) throw r.error; };
  // Adds a row, or reports that an earlier try already did.
  const add = async (table: string, row: Row) => { const { error } = await db.from(table).insert({ ...row, household_id: household }); if (error && error.code !== '23505') throw error; return !error; };
  const steps: (() => Promise<unknown>)[] = [];
  const put = async (old: string) => {
    const bytes = photos.get(old); if (!bytes) throw new Error('not_backup');
    const ext = old.split('.').pop() as string, path = `${household}/${id(old)}.${ext}`, type = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    const up = await db.storage.from(BUCKET).upload(path, new Blob([bytes], { type }), { contentType: type, cacheControl: '300' });
    if (up.error && !/exists/i.test(up.error.message)) throw up.error;
    return path;
  };
  for (const r of T.sets) steps.push(async () => { const now: string[] = []; for (const p of r.photos) now.push(await put(p)); await add('sets', { id: id(r.id), name: r.name, photos: now }); });
  const ITEM = ['name', 'description', 'nz_size', 'label_size', 'type', 'layer', 'warmth', 'tog', 'room_min', 'room_max', 'seasons', 'colours', 'pattern', 'fabric', 'occasions', 'fit', 'condition', 'source', 'giver', 'cost', 'storage_location', 'brand', 'quantity', 'favourite', 'keepsake', 'has_cords', 'is_bulky'];
  for (const r of T.children) steps.push(async () => {
    await add('children', { ...only(r, ['nickname', 'birth_date', 'due_date']), id: id(r.id) });
    if (r.archived_at) ok(await db.from('children').update({ archived_at: r.archived_at }).eq('id', id(r.id)));
  });
  for (const r of T.measurements) steps.push(() => add('measurements', { ...only(r, ['measured_on', 'height_cm', 'weight_kg', 'head_cm']), id: id(r.id), child_id: kid(r.child_id) }));
  for (const r of T.items) steps.push(async () => {
    // Replays each status change in order, so the history is written again with its dates and notes.
    const log = T.item_events.filter((e) => e.item_id === r.id && (e.kind === 'added' || e.kind === 'status')).sort((a, b) => a.id - b.id).map((e) => ({ status: e.to_status, status_date: e.event_date, status_note: e.note }));
    const past = log.length ? log : [{ status: r.status, status_date: r.status_date, status_note: r.status_note }];
    let done = 1;
    if (!await add('items', { ...only(r, ITEM), ...past[0], id: id(r.id), child_id: kid(r.child_id), set_id: kid(r.set_id ?? null) })) {
      const x = await db.from('item_events').select('id', { count: 'exact', head: true }).eq('item_id', id(r.id)).in('kind', ['added', 'status']); ok(x); done = x.count ?? 1;
    }
    for (const s of past.slice(done)) ok(await db.from('items').update(s).eq('id', id(r.id)));
    if (r.archived_at) ok(await db.from('items').update({ archived_at: r.archived_at }).eq('id', id(r.id)));
  });
  for (const r of T.item_photos) steps.push(async () => {
    const path = await put(r.path);
    await add('item_photos', { item_id: id(r.item_id), path, position: r.position, cutout: r.cutout ? await put(r.cutout) : null });
    if (r.hidden_at) ok(await db.from('item_photos').update({ hidden_at: r.hidden_at }).eq('path', path));
  });
  for (const r of T.outfits) steps.push(async () => {
    await add('outfits', { ...only(r, ['name', 'place', 'saved']), id: id(r.id), child_id: kid(r.child_id) });
    for (const x of T.outfit_items.filter((o) => o.outfit_id === r.id)) await add('outfit_items', { outfit_id: id(r.id), item_id: id(x.item_id), position: x.position });
    if (r.archived_at) ok(await db.from('outfits').update({ archived_at: r.archived_at }).eq('id', id(r.id)));
  });
  for (const r of T.wear_log) steps.push(async () => { await add('wear_log', { id: id(r.id), outfit_id: id(r.outfit_id), worn_on: r.worn_on }); if (r.undone_at) ok(await db.from('wear_log').update({ undone_at: r.undone_at }).eq('id', id(r.id))); });
  for (const r of T.wishes) steps.push(async () => {
    await add('wishes', { ...only(r, ['name', 'type', 'nz_size', 'note']), id: id(r.id), child_id: kid(r.child_id) });
    if (r.got_at || r.archived_at) ok(await db.from('wishes').update({ got_at: r.got_at, archived_at: r.archived_at }).eq('id', id(r.id)));
  });
  for (const r of T.gift_cards) steps.push(async () => {
    await add('gift_cards', { ...only(r, ['shop', 'amount', 'balance', 'giver', 'expires_on', 'kept_in', 'note']), id: id(r.id) });
    if (r.archived_at) ok(await db.from('gift_cards').update({ archived_at: r.archived_at }).eq('id', id(r.id)));
  });
  for (const r of T.settings.slice(0, 1)) steps.push(() => add('settings', only(r, ['place_name', 'latitude', 'longitude'])));
  for (const [k, step] of steps.entries()) { say(`Putting things back: ${k + 1} of ${steps.length}`); await step(); }
}

/** Safe to open in a spreadsheet: text that looks like a formula is kept as text. */
export const cell = (v: unknown) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) || s !== s.trim() ? `"${s.replaceAll('"', '""')}"` : s; };
export function toCsv(items: Item[], who: (id: string | null) => string, set: (id: string | null) => string): string {
  const L = (v: string[], o: Record<string, string>) => v.map((x) => o[x]).join('; '), yes = (b: boolean) => (b ? 'Yes' : '');
  const cols: [string, (i: Item) => unknown][] = [['Name', (i) => i.name], ['For', (i) => who(i.child_id)], ['Type', (i) => O.TYPE[i.type]], ['Set', (i) => set(i.set_id)], ['NZ size', (i) => i.nz_size && `Size ${i.nz_size}`], ['Size on label', (i) => i.label_size], ['Status', (i) => O.STATUS[i.status]], ['Status date', (i) => i.status_date], ['Status note', (i) => i.status_note],
    ['Fit', (i) => i.fit && O.FIT[i.fit]], ['Warmth', (i) => i.warmth && O.WARMTH[i.warmth]], ['TOG', (i) => i.tog], ['Room from', (i) => i.room_min], ['Room to', (i) => i.room_max], ['Layer', (i) => i.layer && O.LAYER[i.layer]], ['Seasons', (i) => L(i.seasons, O.SEASON)], ['Colours', (i) => L(i.colours, O.COLOUR)], ['Pattern', (i) => i.pattern && O.PATTERN[i.pattern]],
    ['Fabric', (i) => i.fabric], ['Occasions', (i) => L(i.occasions, O.OCCASION)], ['Condition', (i) => i.condition && O.CONDITION[i.condition]], ['Where from', (i) => i.source && O.SOURCE[i.source]], ['Who from', (i) => i.giver], ['Cost', (i) => i.cost], ['Kept in', (i) => i.storage_location], ['Brand', (i) => i.brand], ['How many', (i) => i.quantity],
    ['Favourite', (i) => yes(i.favourite)], ['Keepsake', (i) => yes(i.keepsake)], ['Cords or ties', (i) => yes(i.has_cords)], ['Bulky', (i) => yes(i.is_bulky)], ['Description', (i) => i.description], ['Added', (i) => i.created_at.slice(0, 10)]];
  return '\ufeff' + [cols.map(([h]) => h), ...items.map((i) => cols.map(([, f]) => f(i)))].map((r) => r.map(cell).join(',')).join('\r\n');
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
/** A plain ZIP. Photos are already compressed, so they are stored as they are. */
export function zip(files: { name: string; bytes: Uint8Array<ArrayBuffer> }[]): Blob {
  const parts: BlobPart[] = [], index: BlobPart[] = []; let at = 0, size = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), sum = crc(f.bytes), head = (sig: number, extra: number[], tail: number[]) => { const h = new DataView(new ArrayBuffer((tail.length ? 46 : 30))); let o = 0; const u16 = (v: number) => { h.setUint16(o, v, true); o += 2; }, u32 = (v: number) => { h.setUint32(o, v, true); o += 4; };
      u32(sig); extra.forEach(u16); [20, 0x800, 0, 0, 0x21].forEach(u16); u32(sum); u32(f.bytes.length); u32(f.bytes.length); u16(name.length); u16(0); if (tail.length) { [0, 0, 0].forEach(u16); u32(0); u32(tail[0]); } return h.buffer as ArrayBuffer; };
    parts.push(head(0x04034b50, [], []), name, f.bytes); index.push(head(0x02014b50, [20], [at]), name); size += 46 + name.length; at += 30 + name.length + f.bytes.length;
  }
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end.buffer as ArrayBuffer], { type: 'application/zip' });
}
export async function photoZip(items: Item[], photos: { path: string; item_id: string }[], sets: SetRow[], csv: string, say: (s: string) => void): Promise<Blob> {
  const mine = [...photos.flatMap((p) => { const i = items.find((x) => x.id === p.item_id); return i ? [{ path: p.path, name: i.name }] : []; }), ...sets.flatMap((x) => x.photos.map((path) => ({ path, name: `${x.name} set` })))], bytes = await photosFor(mine.map((p) => p.path), (n) => say(`Reading photos: ${n} of ${mine.length}`));
  const named = mine.map((p, k) => { return { name: `photos/${String(k + 1).padStart(4, '0')} ${p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'item'}.${p.path.split('.').pop()}`, bytes: bytes[k] }; });
  return zip([{ name: 'clothes.csv', bytes: new TextEncoder().encode(csv) }, ...named]);
}
