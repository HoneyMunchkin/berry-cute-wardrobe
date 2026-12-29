import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import * as O from '../lib/options';
import { lookalikes } from '../lib/planning';
import { savedForAi, toBase64, uploadCutout, uploadPhoto } from '../lib/photos';
import { useStore } from '../lib/store';
import { db } from '../lib/supabase';
import type { Item, ItemFields } from '../lib/types';
import { useCutout } from './Cutout';
import { Check, Chips, Field, Icon, Select, toItem, Top } from '../ui';
import { AI_LIMIT, AI_OFF, PhotoPicker, usePhotos } from './PhotoPicker';

// Saving from the top of the page would otherwise leave a problem message out of sight.
const reveal = (p: HTMLElement | null) => p?.scrollIntoView({ block: 'center' });
const BLANK: ItemFields = { child_id: null, name: '', description: null, nz_size: null, label_size: null, type: '', layer: null, warmth: null, tog: null, room_min: null, room_max: null, seasons: [], colours: [],
  pattern: null, fabric: null, occasions: [], fit: 'fits_now', condition: 'good', source: null, giver: null, cost: null, storage_location: null, brand: null, quantity: 1, set_id: null,
  favourite: false, keepsake: false, has_cords: false, is_bulky: false };
const FIELDS = Object.keys(BLANK) as (keyof ItemFields)[];
// The underscore keeps the order: plain keys like '0' and '1' would jump ahead of '0000'.
export const SIZE_OPTIONS = Object.fromEntries(O.SIZES.map((s) => [`_${s}`, s]));

export function ItemForm({ item, set: into, gear: asGear, switcher }: { item?: Item; set?: string | null; gear?: boolean; switcher?: ReactNode }) {
  const gear = item ? O.isGear(item) : !!asGear, TYPES = gear ? O.GEAR : O.CLOTHES;
  const { household, child, children, items, photos: saved, sets, reload, say } = useStore();
  // A new piece for a set starts with what its other pieces have in common.
  const mate = into ? items.find((i) => i.set_id === into) : undefined;
  const shared = into && sets.some((s) => s.id === into) ? { set_id: into, ...(mate && { child_id: mate.child_id, nz_size: mate.nz_size, label_size: mate.label_size, brand: mate.brand, colours: mate.colours, pattern: mate.pattern, seasons: mate.seasons, source: mate.source, giver: mate.giver }) } : {};
  const [v, setV] = useState<ItemFields>(() => item ? Object.fromEntries(FIELDS.map((k) => [k, k === 'fit' && !gear ? item.fit ?? 'fits_now' : item[k]])) as ItemFields : { ...BLANK, ...(gear ? { fit: null } : { child_id: child?.id ?? null }), ...shared });
  const [ai, setAi] = useState<'idle' | 'busy' | 'done' | string>('idle');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const id = useRef(item?.id ?? crypto.randomUUID()), created = useRef(!!item);
  const kept = item ? saved.get(item.id) ?? [] : [], pics = usePhotos(kept.length, setError), { fresh, reading } = pics;
  const main = kept[0] ? { key: kept[0].id, saved: kept[0] } : fresh[0] ? { key: fresh[0].key, fresh: fresh[0] } : null;
  // On for new photos. For photos already saved, it stays as it was.
  const cut = useCutout(gear ? null : main, kept[0] ? !!kept[0].cutout : true), cutPath = useRef<{ file: Blob; path: string } | null>(null);
  const set = <K extends keyof ItemFields>(k: K) => (x: ItemFields[K]) => setV((o) => ({ ...o, [k]: x }));
  const text = (k: 'description' | 'label_size' | 'fabric' | 'giver' | 'storage_location' | 'brand', max: number) => ({ value: v[k] ?? '', maxLength: max, onChange: (e: { target: { value: string } }) => set(k)(e.target.value) });
  const number = (k: 'tog' | 'room_min' | 'room_max') => ({ type: 'number', inputMode: 'decimal' as const, min: 0, value: v[k] ?? '', onChange: (e: { target: { value: string } }) => set(k)(e.target.value === '' ? null : Number(e.target.value)) });

  const draft = async () => {
    setAi('busy');
    try {
      const images = await Promise.all([...kept.map((p) => savedForAi(p.path)), ...fresh.map((p) => p.ai)].map(async (b) => toBase64(await b)));
      const { data, error } = await db.functions.invoke('describe-item', { body: { images } });
      if (error) return setAi((error as { context?: Response }).context?.status === 429 ? AI_LIMIT : AI_OFF);
      const d = data.draft;
      if (gear) { setV((o) => ({ ...o, name: o.name || d.name, description: o.description || d.description || null, type: o.type || (d.type in O.GEAR ? d.type : ''), brand: o.brand || d.brand })); return setAi('done'); }
      // Only fills blanks, so nothing typed is lost. An unreadable label leaves size, fabric and brand empty.
      setV((o) => ({ ...o, name: o.name || d.name, description: o.description || d.description || null, type: o.type || (d.type in O.CLOTHES ? d.type : ''), layer: o.layer ?? d.layer, warmth: o.warmth ?? d.warmth,
        seasons: o.seasons.length ? o.seasons : d.seasons, colours: o.colours.length ? o.colours : d.colours, pattern: o.pattern ?? d.pattern, label_size: o.label_size || d.label_size,
        nz_size: o.nz_size ?? d.nz_size, fabric: o.fabric || d.fabric, brand: o.brand || d.brand, has_cords: o.has_cords || d.has_cords, is_bulky: o.is_bulky || d.is_bulky }));
      setAi('done');
    } catch { setAi(AI_OFF); }
  };

  const blanket = v.type === 'blanket';
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const clean = Object.fromEntries(Object.entries({ ...v, name: v.name.trim(), ...(blanket && { nz_size: null, layer: null }), ...(v.type === 'sleep_bag' ? {} : { tog: null, room_min: null, room_max: null }) }).map(([k, x]) => [k, typeof x === 'string' ? x.trim() || null : x]));
      for (const p of fresh) await uploadPhoto(p, household);
      if (!gear && cut.on && cut.made && cutPath.current?.file !== cut.made.file) cutPath.current = { file: cut.made.file, path: await uploadCutout(cut.made.file, household) };
      const cutout = gear || !cut.on ? null : cut.made ? cutPath.current!.path : kept[0]?.cutout ?? null;
      const r = created.current ? await db.from('items').update(clean).eq('id', id.current) : await db.from('items').insert({ ...clean, id: id.current, household_id: household });
      if (r.error) throw r.error;
      created.current = true;
      if (fresh.length) {
        const start = kept.reduce((n, p) => Math.max(n, p.position + 1), 0);
        const p = await db.from('item_photos').insert(fresh.map((x, i) => ({ household_id: household, item_id: id.current, path: x.path, cutout: !kept[0] && i === 0 ? cutout : null, position: Math.min(9, start + i) })));
        if (p.error && p.error.code !== '23505') throw p.error;
      }
      if (kept[0] && kept[0].cutout !== cutout) { const c = await db.from('item_photos').update({ cutout }).eq('id', kept[0].id); if (c.error) throw c.error; }
      await reload();
      say({ text: item ? 'Changes saved' : `${v.name.trim()} added` });
      toItem(id.current);
    } catch { setError('That didn’t save. Your details are still here. Check your connection and try again.'); setBusy(false); }
  };
  const hide = async (photo: string) => {
    const { error } = await db.from('item_photos').update({ hidden_at: new Date().toISOString() }).eq('id', photo);
    if (error) return setError('The photo wasn’t removed. Try again.');
    await reload();
    say({ text: 'Photo removed', undo: async () => { await db.from('item_photos').update({ hidden_at: null }).eq('id', photo); await reload(); say(null); } });
  };

  const waiting = busy || reading || cut.busy;
  const twins = v.type && v.name.trim() ? lookalikes(items.filter((i) => !v.set_id || i.set_id !== v.set_id), { ...v, name: v.name }, item?.id) : [];
  return <><Top title={item ? 'Edit item' : gear ? 'Add baby gear' : 'Add an item'} action={item && <button className="round" form="item" aria-label="Save" disabled={waiting}><Icon name="disk" /></button>} /><main>{switcher}{!item && v.set_id && <p>For <b>{sets.find((s) => s.id === v.set_id)?.name}</b>. Shared details are filled in.</p>}<form id="item" onSubmit={save} className="form">
    <section aria-label="Photos"><PhotoPicker pics={pics} kept={kept} onHide={hide} />
      <p className="hint">Up to 3 photos of one item. Include the label if you can. Keep your child out of the shot.</p>
      {cut.view}
      {kept.length + fresh.length > 0 && <div className="ai"><button type="button" className="outline" disabled={ai === 'busy'} onClick={draft}>{ai === 'busy' ? 'Looking at the photo…' : 'Fill in details from the photo'}</button>
        <p role="status">{ai === 'done' ? `${item ? 'AI filled in the empty boxes it could.' : 'Drafted by AI.'} Check every detail before saving.${v.nz_size || blanket || gear ? '' : ' The size couldn’t be read, so please add it.'}` : ai === 'idle' || ai === 'busy' ? `This sends the photo to Google’s AI. ${item ? 'It only fills in empty boxes. To get a new description, clear the old one first.' : 'You can also type the details yourself.'}` : ai}</p></div>}
    </section>
    <Field label="Name"><input required maxLength={80} value={v.name} onChange={(e) => set('name')(e.target.value)} placeholder={gear ? 'Navy pram' : 'Strawberry bodysuit'} /></Field>
    <Field label={gear ? 'What is it?' : 'Type'} hint={v.type === 'sleepsuit' ? 'Covers the feet. If it has no feet, choose Onesie.' : v.type === 'onesie' ? 'Like a sleepsuit, but with no feet.' : undefined}><select required value={v.type} onChange={(e) => set('type')(e.target.value)}><option value="">{gear ? 'Choose one' : 'Choose a type'}</option>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
    {gear ? <>
      <Field label="Brand (optional)"><input {...text('brand', 60)} /></Field>
      <Field label="Where it’s kept (optional)"><input {...text('storage_location', 80)} placeholder="Garage" /></Field>
      <Field label="Who from (optional)"><input {...text('giver', 80)} placeholder="Nana" /></Field>
      <Select label="Condition" value={v.condition} options={O.CONDITION} onChange={set('condition')} />
      {children.length > 1 && <Select label="For" value={v.child_id} options={Object.fromEntries(children.map((c) => [c.id, c.nickname]))} blank="Anyone" onChange={set('child_id')} />}
      <Field label="Note (optional)" hint={v.type === 'car_seat' ? 'Car seats have an expiry date on the label. It’s handy to write it here.' : undefined}><textarea rows={3} {...text('description', 400)} /></Field>
      <Check label="Keepsake" checked={v.keepsake} onChange={set('keepsake')} />
    </> : <>
    {blanket ? <Field label="Size (optional)" hint="Blankets are kept here with the clothes. They’re never picked for an outfit."><input {...text('label_size', 30)} placeholder="100 x 80 cm" /></Field> : <div className="two"><Select label="NZ size" value={v.nz_size && `_${v.nz_size}`} options={SIZE_OPTIONS} blank="Not known" onChange={(x) => set('nz_size')(x && x.slice(1))} />
      <Field label="Size on label"><input {...text('label_size', 30)} placeholder="3-6 months" /></Field></div>}
    {v.type === 'sleep_bag' && <Field label="TOG" hint="Copy this from the label. It’s left blank if you don’t know."><input {...number('tog')} max={5} step={0.1} /></Field>}
    {v.type === 'sleep_bag' && <><div className="two"><Field label="Room from (°C)"><input {...number('room_min')} max={40} step={1} /></Field><Field label="Room to (°C)"><input {...number('room_max')} min={v.room_min ?? 0} max={40} step={1} /></Field></div>
      <p className="hint">Copy the room temperatures from the bag’s own label or guide. The app uses these to choose a bag, and never works them out from the TOG.</p></>}
    <Field label="Description"><textarea rows={3} {...text('description', 400)} /></Field>
    <div className={blanket ? undefined : 'two'}>{!blanket && <Select label="Fit" blank={null} value={v.fit} options={O.FIT} onChange={set('fit')} />}<Select label="Warmth" value={v.warmth} options={O.WARMTH} onChange={set('warmth')} /></div>
    <Chips label="Colour" options={O.COLOUR} value={v.colours} onChange={set('colours')} />
    <Check label="Has cords, ribbons, ties or loose ends" checked={v.has_cords} onChange={set('has_cords')} />
    <Check label="Bulky or padded" checked={v.is_bulky} onChange={set('is_bulky')} />
    <details open={!!item}><summary>More details</summary>
      <div className="two"><Select label="Layer" value={v.layer} options={O.LAYER} onChange={set('layer')} /><Select label="Pattern" value={v.pattern} options={O.PATTERN} onChange={set('pattern')} /></div>
      <Chips label="Season" options={O.SEASON} value={v.seasons} onChange={set('seasons')} /><Chips label="Occasion" options={O.OCCASION} value={v.occasions} onChange={set('occasions')} />
      <Field label="Fabric"><input {...text('fabric', 80)} placeholder="As written on the label" /></Field>
      <div className="two"><Field label="Brand"><input {...text('brand', 60)} /></Field><Select label="Condition" value={v.condition} options={O.CONDITION} onChange={set('condition')} /></div>
      <div className="two"><Select label="Where from" value={v.source} options={O.SOURCE} onChange={set('source')} /><Field label="Who from"><input {...text('giver', 80)} /></Field></div>
      <Field label="Kept in"><input {...text('storage_location', 80)} placeholder="Top drawer" /></Field>
      {children.length > 0 && <Select label="For" value={v.child_id} options={Object.fromEntries(children.map((c) => [c.id, c.nickname]))} blank="Anyone" onChange={set('child_id')} />}
      <Check label="Favourite" checked={v.favourite} onChange={set('favourite')} /><Check label="Keepsake" checked={v.keepsake} onChange={set('keepsake')} />
    </details>
    </>}
    {twins.length > 0 && <p className="note" role="status"><b>You may already have this.</b> {twins.map((t) => t.name).join(', ')}: same type{gear ? '' : ' and size'}. You can still save it.</p>}
    {error && <p className="error" role="alert" ref={reveal}>{error}</p>}
    <button className="primary" disabled={waiting}>{busy ? 'Saving…' : cut.busy ? 'Removing the background…' : item ? 'Save changes' : 'Save item'}</button>
    {item && <button type="button" className="quiet" onClick={() => toItem(item.id)}>Cancel</button>}
  </form></main></>;
}
