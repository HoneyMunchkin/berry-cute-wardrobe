import { useEffect, useRef, useState, type FormEvent } from 'react';
import * as O from '../lib/options';
import { lookalikes } from '../lib/planning';
import { preparePhoto, toBase64, uploadPhoto, type NewPhoto } from '../lib/photos';
import { useStore } from '../lib/store';
import { db } from '../lib/supabase';
import type { Item, ItemFields } from '../lib/types';
import { Check, Chips, Field, go, Icon, Photo, Select, Top } from '../ui';

const BLANK: ItemFields = { child_id: null, name: '', description: null, nz_size: null, label_size: null, type: '', layer: null, warmth: null, tog: null, room_min: null, room_max: null, seasons: [], colours: [],
  pattern: null, fabric: null, occasions: [], fit: 'fits_now', condition: 'good', source: null, giver: null, cost: null, storage_location: null, brand: null, quantity: 1,
  favourite: false, keepsake: false, has_cords: false, is_bulky: false };
const FIELDS = Object.keys(BLANK) as (keyof ItemFields)[];
const MAX_PHOTOS = 3;
// The underscore keeps the order: plain keys like '0' and '1' would jump ahead of '0000'.
const SIZE_OPTIONS = Object.fromEntries(O.SIZES.map((s) => [`_${s}`, s]));

export function ItemForm({ item }: { item?: Item }) {
  const { household, child, children, items, photos: saved, reload, say } = useStore();
  const [v, setV] = useState<ItemFields>(() => item ? Object.fromEntries(FIELDS.map((k) => [k, item[k]])) as ItemFields : { ...BLANK, child_id: child?.id ?? null });
  const [fresh, setFresh] = useState<NewPhoto[]>([]), [ai, setAi] = useState<'idle' | 'busy' | 'done' | string>('idle');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const id = useRef(item?.id ?? crypto.randomUUID()), created = useRef(!!item), live = useRef(fresh);
  live.current = fresh;
  useEffect(() => () => live.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);
  const kept = item ? saved.get(item.id) ?? [] : [];
  const set = <K extends keyof ItemFields>(k: K) => (x: ItemFields[K]) => setV((o) => ({ ...o, [k]: x }));
  const text = (k: 'description' | 'label_size' | 'fabric' | 'giver' | 'storage_location' | 'brand', max: number) => ({ value: v[k] ?? '', maxLength: max, onChange: (e: { target: { value: string } }) => set(k)(e.target.value) });
  const number = (k: 'tog' | 'cost' | 'room_min' | 'room_max') => ({ type: 'number', inputMode: 'decimal' as const, min: 0, value: v[k] ?? '', onChange: (e: { target: { value: string } }) => set(k)(e.target.value === '' ? null : Number(e.target.value)) });

  const choose = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS - kept.length - fresh.length, picked = [...files];
    setReading(true); setError('');
    const ready = await Promise.allSettled(picked.slice(0, room).map(preparePhoto));
    setFresh((o) => [...o, ...ready.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))]);
    setReading(false);
    if (ready.some((r) => r.status === 'rejected')) setError('A photo couldn’t be read. Use a JPEG, PNG or WebP photo.');
    else if (picked.length > room) setError(`Up to ${MAX_PHOTOS} photos per item. The extra ones were left out.`);
  };

  const draft = async () => {
    setAi('busy');
    try {
      const images = await Promise.all(fresh.map((p) => toBase64(p.ai)));
      const { data, error } = await db.functions.invoke('describe-item', { body: { images } });
      if (error) {
        const status = (error as { context?: Response }).context?.status;
        return setAi(status === 429 ? 'You’ve used today’s or this minute’s AI drafts. Fill it in below, or try later.' : 'The AI draft isn’t available right now. Fill in the details below instead.');
      }
      const d = data.draft;
      // Only fills blanks, so nothing typed is lost. An unreadable label leaves size, fabric and brand empty.
      setV((o) => ({ ...o, name: o.name || d.name, description: o.description || d.description || null, type: o.type || d.type || '', layer: o.layer ?? d.layer, warmth: o.warmth ?? d.warmth,
        seasons: o.seasons.length ? o.seasons : d.seasons, colours: o.colours.length ? o.colours : d.colours, pattern: o.pattern ?? d.pattern, label_size: o.label_size || d.label_size,
        nz_size: o.nz_size ?? d.nz_size, fabric: o.fabric || d.fabric, brand: o.brand || d.brand, has_cords: o.has_cords || d.has_cords, is_bulky: o.is_bulky || d.is_bulky }));
      setAi('done');
    } catch { setAi('The AI draft isn’t available right now. Fill in the details below instead.'); }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const clean = Object.fromEntries(Object.entries({ ...v, name: v.name.trim(), ...(v.type === 'sleep_bag' ? {} : { tog: null, room_min: null, room_max: null }) }).map(([k, x]) => [k, typeof x === 'string' ? x.trim() || null : x]));
      for (const p of fresh) await uploadPhoto(p, household);
      const r = created.current ? await db.from('items').update(clean).eq('id', id.current) : await db.from('items').insert({ ...clean, id: id.current, household_id: household });
      if (r.error) throw r.error;
      created.current = true;
      if (fresh.length) {
        const start = kept.reduce((n, p) => Math.max(n, p.position + 1), 0);
        const p = await db.from('item_photos').insert(fresh.map((x, i) => ({ household_id: household, item_id: id.current, path: x.path, position: Math.min(9, start + i) })));
        if (p.error && p.error.code !== '23505') throw p.error;
      }
      await reload();
      say({ text: item ? 'Changes saved' : `${v.name.trim()} added` });
      location.replace(`#/item/${id.current}`);
    } catch { setError('That didn’t save. Your details are still here. Check your connection and try again.'); setBusy(false); }
  };
  const hide = async (photo: string) => {
    const { error } = await db.from('item_photos').update({ hidden_at: new Date().toISOString() }).eq('id', photo);
    if (error) return setError('The photo wasn’t removed. Try again.');
    await reload();
    say({ text: 'Photo removed', undo: async () => { await db.from('item_photos').update({ hidden_at: null }).eq('id', photo); await reload(); say(null); } });
  };

  const twins = v.type && v.name.trim() ? lookalikes(items, { ...v, name: v.name }, item?.id) : [];
  const left = MAX_PHOTOS - kept.length - fresh.length;
  return <><Top title={item ? 'Edit item' : 'Add an item'} /><main><form onSubmit={save} className="form">
    <section aria-label="Photos"><div className="shots">
      {kept.map((p) => <div key={p.id}><Photo path={p.path} alt="Item photo" /><button type="button" className="round x" aria-label="Remove photo" onClick={() => hide(p.id)}><Icon name="close" size={18} /></button></div>)}
      {fresh.map((p) => <div key={p.key}><span className="photo"><img src={p.preview} alt="New photo" /></span><button type="button" className="round x" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(p.preview); setFresh(fresh.filter((x) => x !== p)); }}><Icon name="close" size={18} /></button></div>)}
      {left > 0 && <label className="photo pick"><Icon name="camera" size={32} />{reading ? 'Reading…' : kept.length + fresh.length ? 'Add another' : 'Add photos'}
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={reading} onChange={(e) => { void choose(e.target.files); e.target.value = ''; }} /></label>}
    </div>
      <p className="hint">Up to {MAX_PHOTOS} photos of one item. Include the label if you can. Keep your child out of the shot.</p>
      {fresh.length > 0 && <div className="ai"><button type="button" className="outline" disabled={ai === 'busy'} onClick={draft}>{ai === 'busy' ? 'Looking at the photo…' : 'Fill in details from the photo'}</button>
        <p role="status">{ai === 'done' ? `Drafted by AI. Check every detail before saving.${v.nz_size ? '' : ' The size couldn’t be read, so please add it.'}` : ai === 'idle' || ai === 'busy' ? 'This sends the photo to Google’s AI. You can also type the details yourself.' : ai}</p></div>}
    </section>
    <Field label="Name"><input required maxLength={80} value={v.name} onChange={(e) => set('name')(e.target.value)} placeholder="Strawberry bodysuit" /></Field>
    <Field label="Type"><select required value={v.type} onChange={(e) => set('type')(e.target.value)}><option value="">Choose a type</option>{Object.entries(O.TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
    <div className="two"><Select label="NZ size" value={v.nz_size && `_${v.nz_size}`} options={SIZE_OPTIONS} blank="Not known" onChange={(x) => set('nz_size')(x && x.slice(1))} />
      <Field label="Size on label"><input {...text('label_size', 30)} placeholder="3-6 months" /></Field></div>
    {v.type === 'sleep_bag' && <Field label="TOG" hint="Copy this from the label. It’s left blank if you don’t know."><input {...number('tog')} max={5} step={0.1} /></Field>}
    {v.type === 'sleep_bag' && <><div className="two"><Field label="Room from (°C)"><input {...number('room_min')} max={40} step={1} /></Field><Field label="Room to (°C)"><input {...number('room_max')} min={v.room_min ?? 0} max={40} step={1} /></Field></div>
      <p className="hint">Copy the room temperatures from the bag’s own label or guide. The app uses these to choose a bag, and never works them out from the TOG.</p></>}
    <Field label="Description"><textarea rows={3} {...text('description', 400)} /></Field>
    <div className="two"><Select label="Fit" value={v.fit} options={O.FIT} onChange={set('fit')} /><Select label="Warmth" value={v.warmth} options={O.WARMTH} onChange={set('warmth')} /></div>
    <Chips label="Colour" options={O.COLOUR} value={v.colours} onChange={set('colours')} />
    <Check label="Has cords, ribbons, ties or loose ends" checked={v.has_cords} onChange={set('has_cords')} />
    <Check label="Bulky or padded" checked={v.is_bulky} onChange={set('is_bulky')} />
    <details open={!!item}><summary>More details</summary>
      <div className="two"><Select label="Layer" value={v.layer} options={O.LAYER} onChange={set('layer')} /><Select label="Pattern" value={v.pattern} options={O.PATTERN} onChange={set('pattern')} /></div>
      <Chips label="Season" options={O.SEASON} value={v.seasons} onChange={set('seasons')} /><Chips label="Occasion" options={O.OCCASION} value={v.occasions} onChange={set('occasions')} />
      <Field label="Fabric"><input {...text('fabric', 80)} placeholder="As written on the label" /></Field>
      <div className="two"><Field label="Brand"><input {...text('brand', 60)} /></Field><Select label="Condition" value={v.condition} options={O.CONDITION} onChange={set('condition')} /></div>
      <div className="two"><Select label="Where from" value={v.source} options={O.SOURCE} onChange={set('source')} /><Field label="Who from"><input {...text('giver', 80)} /></Field></div>
      <div className="two"><Field label="Cost ($)"><input {...number('cost')} step={0.01} max={99999} /></Field><Field label="How many"><input type="number" inputMode="numeric" min={1} max={99} required value={v.quantity || ''} onChange={(e) => set('quantity')(Number(e.target.value))} /></Field></div>
      <Field label="Kept in"><input {...text('storage_location', 80)} placeholder="Top drawer" /></Field>
      {children.length > 0 && <Select label="For" value={v.child_id} options={Object.fromEntries(children.map((c) => [c.id, c.nickname]))} blank="Anyone" onChange={set('child_id')} />}
      <Check label="Favourite" checked={v.favourite} onChange={set('favourite')} /><Check label="Keepsake" checked={v.keepsake} onChange={set('keepsake')} />
    </details>
    {twins.length > 0 && <p className="note" role="status"><b>You may already have this.</b> {twins.map((t) => t.name).join(', ')}: same type and size. You can still save it.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={busy || reading}>{busy ? 'Saving…' : item ? 'Save changes' : 'Save item'}</button>
    {item && <button type="button" className="quiet" onClick={() => go(`/item/${item.id}`)}>Cancel</button>}
  </form></main></>;
}
