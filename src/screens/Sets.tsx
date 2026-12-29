import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import * as O from '../lib/options';
import { copyPhoto, toBase64, uploadPhoto } from '../lib/photos';
import { lookalikes } from '../lib/planning';
import { setStatus, useStore } from '../lib/store';
import { db } from '../lib/supabase';
import type { Item } from '../lib/types';
import { Check, Chips, Field, go, Photo, Select, Sheet, today, Top } from '../ui';
import { OutfitTabs } from './Outfits';
import { SIZE_OPTIONS } from './ItemForm';
import { AI_LIMIT, AI_OFF, PhotoPicker, usePhotos } from './PhotoPicker';

type Piece = { id: string; type: string; name: string; description: string; warmth: string | null; layer: string | null; fit: string | null; has_cords: boolean; is_bulky: boolean };
const piece = (): Piece => ({ id: crypto.randomUUID(), type: '', name: '', description: '', warmth: null, layer: null, fit: 'fits_now', has_cords: false, is_bulky: false });
const MAX_PIECES = 8, untouched = (p: Piece) => !p.type && !p.name && !p.description;

export function SetForm({ switcher }: { switcher: ReactNode }) {
  const { household, child, children, items, reload, say } = useStore();
  const [name, setName] = useState(''), [parts, setParts] = useState<Piece[]>(() => [piece(), piece()]);
  const [v, setV] = useState({ nz_size: null as string | null, label_size: '', brand: '', fabric: '', colours: [] as string[], pattern: null as string | null, seasons: [] as string[], occasions: [] as string[],
    condition: 'good' as string | null, source: null as string | null, giver: '', storage_location: '', child_id: child?.id ?? null });
  const [ai, setAi] = useState<'idle' | 'busy' | 'done' | string>('idle'), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const id = useRef(crypto.randomUUID()), pics = usePhotos(0, setError);
  const set = <K extends keyof typeof v>(k: K) => (x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));
  const text = (k: 'label_size' | 'brand' | 'fabric' | 'giver' | 'storage_location', max: number) => ({ value: v[k], maxLength: max, onChange: (e: { target: { value: string } }) => set(k)(e.target.value) });
  const change = (k: string, x: Partial<Piece>) => setParts((o) => o.map((p) => (p.id === k ? { ...p, ...x } : p)));
  const called = (p: Piece) => p.name.trim() || `${name.trim()} ${(O.TYPE[p.type] ?? '').toLowerCase()}`.trim().slice(0, 80);

  const draft = async () => {
    setAi('busy');
    try {
      const images = await Promise.all(pics.fresh.map((p) => toBase64(p.ai)));
      const { data, error } = await db.functions.invoke('describe-item', { body: { images, set: true } });
      if (error) return setAi((error as { context?: Response }).context?.status === 429 ? AI_LIMIT : AI_OFF);
      const d = data.draft;
      setName((o) => o || d.name);
      setV((o) => ({ ...o, seasons: o.seasons.length ? o.seasons : d.seasons, colours: o.colours.length ? o.colours : d.colours, pattern: o.pattern ?? d.pattern, label_size: o.label_size || d.label_size || '',
        nz_size: o.nz_size ?? d.nz_size, fabric: o.fabric || d.fabric || '', brand: o.brand || d.brand || '' }));
      // Pieces already typed stay as they are. The draft only takes the place of empty ones.
      setParts((o) => { const mine = o.filter((p) => !untouched(p)); if (mine.length) return o;
        const got = d.pieces.map((x: Partial<Piece>) => ({ ...piece(), ...x, type: x.type && x.type in O.CLOTHES ? x.type : '' })); return got.length > 1 ? got : [...got, ...o].slice(0, 2); });
      setAi('done');
    } catch { setAi(AI_OFF); }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      for (const p of pics.fresh) await uploadPhoto(p, household);
      const row = { name: name.trim(), photos: pics.fresh.map((p) => p.path!) };
      const s = await db.from('sets').insert({ ...row, id: id.current, household_id: household });
      if (s.error?.code === '23505') { const again = await db.from('sets').update(row).eq('id', id.current); if (again.error) throw again.error; } else if (s.error) throw s.error;
      const shared = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? x.trim() || null : x]));
      // One request, so either every piece is saved or none is.
      const r = await db.from('items').insert(parts.map((p) => ({ ...shared, ...p, name: called(p), description: p.description.trim() || null, household_id: household, set_id: id.current })));
      if (r.error && r.error.code !== '23505') throw r.error;
      await reload(); say({ text: `${row.name} added, ${parts.length} pieces` }); location.replace(`#/set/${id.current}`);
    } catch { setError('That didn’t save. Your details are still here. Check your connection and try again.'); setBusy(false); }
  };
  const twins = [...new Set(parts.flatMap((p) => (p.type && name.trim() ? lookalikes(items, { ...v, type: p.type, name: called(p) }) : [])))];
  return <><Top title="Add a set" /><main>{switcher}<form className="form" onSubmit={save}>
    <section aria-label="Photos"><PhotoPicker pics={pics} kept={[]} /><p className="hint">Up to 3 photos of the whole set. Include the label if you can. Keep your child out of the shot.</p>
      {pics.fresh.length > 0 && <div className="ai"><button type="button" className="outline" disabled={ai === 'busy'} onClick={draft}>{ai === 'busy' ? 'Looking at the photo…' : 'Fill in the set from the photo'}</button>
        <p role="status">{ai === 'done' ? `Drafted by AI. Check every piece before saving, above all cords and warmth.${v.nz_size ? '' : ' The size couldn’t be read, so please add it.'}` : ai === 'idle' || ai === 'busy' ? 'This sends the photo to Google’s AI. You can also type the details yourself.' : ai}</p></div>}</section>
    <Field label="Set name"><input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Bunny set" /></Field>
    <section className="pile"><h2>Pieces</h2><p className="hint">Each piece gets its own entry, so it can be washed, outgrown or lost by itself.</p>
      {parts.map((p, k) => <fieldset key={p.id} className="card left part"><legend>Piece {k + 1}</legend>
        <Field label="Type"><select required value={p.type} onChange={(e) => change(p.id, { type: e.target.value })}><option value="">Choose a type</option>{Object.entries(O.CLOTHES).map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select></Field>
        <Field label="Name (optional)"><input maxLength={80} value={p.name} onChange={(e) => change(p.id, { name: e.target.value })} placeholder={called({ ...p, name: '' }) || 'Bunny set top'} /></Field>
        <Field label="Description"><textarea rows={2} maxLength={400} value={p.description} onChange={(e) => change(p.id, { description: e.target.value })} /></Field>
        <div className="two"><Select label="Fit" blank={null} value={p.fit} options={O.FIT} onChange={(x) => change(p.id, { fit: x })} /><Select label="Warmth" value={p.warmth} options={O.WARMTH} onChange={(x) => change(p.id, { warmth: x })} /></div>
        <Check label="Has cords, ribbons, ties or loose ends" checked={p.has_cords} onChange={(x) => change(p.id, { has_cords: x })} /><Check label="Bulky or padded" checked={p.is_bulky} onChange={(x) => change(p.id, { is_bulky: x })} />
        {p.type === 'sleep_bag' && <p className="hint">After saving, open the sleep bag and copy in its TOG and room temperatures.</p>}
        {parts.length > 2 && <button type="button" className="link start" onClick={() => setParts(parts.filter((x) => x !== p))}>Remove piece {k + 1}</button>}</fieldset>)}
      {parts.length < MAX_PIECES && <button type="button" className="outline" onClick={() => setParts([...parts, piece()])}>Add another piece</button>}</section>
    <section className="pile"><h2>The same for every piece</h2><p className="hint">You can change any of these on one piece later.</p>
      <div className="two"><Select label="NZ size" value={v.nz_size && `_${v.nz_size}`} options={SIZE_OPTIONS} blank="Not known" onChange={(x) => set('nz_size')(x && x.slice(1))} /><Field label="Size on label"><input {...text('label_size', 30)} placeholder="3-6 months" /></Field></div>
      <Chips label="Colour" options={O.COLOUR} value={v.colours} onChange={set('colours')} />
      <details><summary>More details</summary><div className="two"><Select label="Pattern" value={v.pattern} options={O.PATTERN} onChange={set('pattern')} /><Select label="Condition" value={v.condition} options={O.CONDITION} onChange={set('condition')} /></div>
        <Chips label="Season" options={O.SEASON} value={v.seasons} onChange={set('seasons')} /><Chips label="Occasion" options={O.OCCASION} value={v.occasions} onChange={set('occasions')} />
        <Field label="Fabric"><input {...text('fabric', 80)} placeholder="As written on the label" /></Field><Field label="Brand"><input {...text('brand', 60)} /></Field>
        <div className="two"><Select label="Where from" value={v.source} options={O.SOURCE} onChange={set('source')} /><Field label="Who from"><input {...text('giver', 80)} /></Field></div>
        <Field label="Kept in"><input {...text('storage_location', 80)} placeholder="Top drawer" /></Field>
        {children.length > 0 && <Select label="For" value={v.child_id} options={Object.fromEntries(children.map((c) => [c.id, c.nickname]))} blank="Anyone" onChange={set('child_id')} />}</details></section>
    {twins.length > 0 && <p className="note" role="status"><b>You may already have some of this.</b> {twins.map((t) => t.name).join(', ')}: same type and size. You can still save it.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={busy || pics.reading}>{busy ? 'Saving…' : `Save set, ${parts.length} pieces`}</button></form></main></>;
}

export function SetPage({ id }: { id: string }) {
  const { sets, items, household, reload, say } = useStore();
  const s = sets.find((x) => x.id === id), pieces = items.filter((i) => i.set_id === id), here = pieces.filter((i) => !O.isPast(i.status));
  const [sheet, open] = useState<'' | 'status' | 'edit' | 'have'>(''), [status, pick] = useState('stored'), [note, setNote] = useState(''), [name, setName] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [q, setQ] = useState('');
  const pics = usePhotos(s?.photos.length ?? 0, setError);
  if (!s) return <main className="centre"><h1>Set not found</h1><a href="#/sets">See all sets</a></main>;
  const close = () => { open(''); setError(''); };
  const move = async (which: Item[], to: string, why: string | null) => {
    setBusy(true);
    const { error } = await db.from('items').update({ status: to, status_date: today(), status_note: why }).in('id', which.map((i) => i.id));
    setBusy(false); if (error) { setError('That didn’t save. Try again.'); return say({ text: 'That didn’t save. Try again.' }); }
    await reload(); close();
    say({ text: `${which.length} ${which.length === 1 ? 'piece' : 'pieces'}: ${O.STATUS[to].toLowerCase()}`, undo: async () => { const r = await Promise.all(which.map((i) => setStatus(i, i.status, i.status_date, i.status_note))); await reload(); say(r.some((x) => x.error) ? { text: 'Undo didn’t work for every piece. Check the set.' } : null); } });
  };
  const edit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { for (const p of pics.fresh) await uploadPhoto(p, household); const { error } = await db.from('sets').update({ name: name.trim(), photos: [...s.photos, ...pics.fresh.map((p) => p.path!)] }).eq('id', id); if (error) throw error;
      await reload(); pics.fresh.forEach(pics.drop); close(); say({ text: 'Set saved' }); } catch { setError('That didn’t save. Try again.'); }
    setBusy(false);
  };
  const hide = async (path: string) => {
    const put = (photos: string[]) => db.from('sets').update({ photos }).eq('id', id), before = s.photos;
    if ((await put(before.filter((p) => p !== path))).error) return setError('The photo wasn’t removed. Try again.');
    await reload(); say({ text: 'Photo removed', undo: async () => { const r = await put(before); await reload(); say(r.error ? { text: 'Undo didn’t work. Try again.' } : null); } });
  };
  const join = async (i: Item) => { const { error } = await db.from('items').update({ set_id: id }).eq('id', i.id); if (error) return setError('That didn’t save. Try again.'); await reload(); say({ text: `${i.name} added to the set` }); };
  const wash = here.filter((i) => i.status === 'in_use'), dirty = here.filter((i) => i.status === 'in_wash');
  const loose = items.filter((i) => !i.set_id && !O.isGear(i) && !O.isPast(i.status) && i.name.toLowerCase().includes(q.trim().toLowerCase()));
  return <><Top title={s.name} /><main>
    {s.photos.length > 0 ? <div className="gallery" tabIndex={0} role="group" aria-label="Photos">{s.photos.map((p, k) => <Photo key={p} path={p} alt={`${s.name}, photo ${k + 1}`} />)}</div> : null}
    <div className="acts">{wash.length > 0 && <button className="primary" disabled={busy} onClick={() => move(wash, 'in_wash', null)}>Put set in the wash</button>}{dirty.length > 0 && <button className={wash.length ? 'outline' : 'primary'} disabled={busy} onClick={() => move(dirty, 'in_use', null)}>Mark set clean</button>}
      {here.length > 0 && <button className="outline" onClick={() => { setNote(''); open('status'); }}>Change status</button>}<button className="outline" onClick={() => { setName(s.name); open('edit'); }}>Edit set</button></div>
    <section><h2>{pieces.length} {pieces.length === 1 ? 'piece' : 'pieces'}</h2><ul className="lines">{pieces.map((i) => <li key={i.id}><a className="thumb" href={`#/item/${i.id}`} aria-label={i.name}><Photo path={i.photo} alt="" /></a><div><b>{i.name}</b><span>{[O.TYPE[i.type], i.nz_size && `size ${i.nz_size}`, i.fit && O.FIT[i.fit].toLowerCase()].filter(Boolean).join(', ')}</span></div>
      <span className={`pill${O.isPast(i.status) || i.fit === 'outgrown' ? ' gone' : ''}`}>{O.STATUS[i.status]}</span></li>)}</ul>
      <div className="acts"><button className="outline" onClick={() => go(`/add?set=${id}`)}>Add a new piece</button><button className="outline" onClick={() => { setQ(''); open('have'); }}>Add one you have</button></div></section>
    <Sheet title="Change status" open={sheet === 'status'} onClose={close}><form className="form" onSubmit={(e) => { e.preventDefault(); void move(here, status, note.trim() || null); }}><p>Changes all {here.length} pieces you still have. To change one, open it.</p>
      <Select label="Status" value={status} options={O.STATUS} blank="Choose" onChange={(x) => pick(x ?? status)} />{O.isPast(status) && <p className="hint">This moves them to Past items. You can bring them back.</p>}
      <Field label="Note (optional)"><input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who has it, or where it went" /></Field>{error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>Save for all pieces</button></form></Sheet>
    <Sheet title="Edit set" open={sheet === 'edit'} onClose={close}><form className="form" onSubmit={edit}><Field label="Set name"><input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <PhotoPicker pics={pics} kept={s.photos.map((p) => ({ id: p, path: p }))} onHide={hide} />{error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy || pics.reading}>Save set</button></form></Sheet>
    <Sheet title="Add one you have" open={sheet === 'have'} onClose={close}><Field label="Search"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></Field>{error && <p className="error" role="alert">{error}</p>}
      {loose.length ? <ul className="lines">{loose.map((i) => <li key={i.id}><div><b>{i.name}</b><span>{O.TYPE[i.type]}{i.nz_size && `, size ${i.nz_size}`}</span></div><button className="outline" onClick={() => join(i)}>Add</button></li>)}</ul> : <p>Nothing else to add. Clothes already in a set aren’t shown.</p>}</Sheet></main></>;
}

export function Sets() {
  const { sets, items } = useStore(), rows = sets.map((s) => ({ s, n: items.filter((i) => i.set_id === s.id) })).filter((r) => r.n.length);
  return <><OutfitTabs on="sets" /><main>{rows.length === 0 ? <section className="card empty"><h2>No sets yet</h2><p>Tap the plus button and choose “A set”. To group clothes you already have, open one and choose “Put in a set”.</p><button className="primary" onClick={() => go('/add?kind=set')}>Add a set</button></section>
    : <><button className="primary" onClick={() => go('/add?kind=set')}>Add a set</button><ul className="grid">{rows.map(({ s, n }) => <li key={s.id}><a href={`#/set/${s.id}`}><Photo path={s.photos[0] ?? n[0].photo} alt="" /><span className="name">{s.name}</span><span className="sub">{n.length} {n.length === 1 ? 'piece' : 'pieces'}</span></a></li>)}</ul></>}</main></>;
}

/** On an item's page: shows its set, or puts it in one. */
export function SetLink({ item }: { item: Item }) {
  const { sets, items, photos, household, reload, say } = useStore();
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [busy, setBusy] = useState(false);
  const mine = sets.find((s) => s.id === item.set_id), mates = items.filter((i) => i.set_id && i.set_id === item.set_id && i.id !== item.id);
  const act = async (f: () => Promise<string>) => { setBusy(true); try { const text = await f(); await reload(); setOpen(false); say({ text }); } catch { say({ text: 'That didn’t save. Try again.' }); } setBusy(false); };
  const put = async (id: string | null) => { const { error } = await db.from('items').update({ set_id: id }).eq('id', item.id); if (error) throw error; };
  const make = () => act(async () => { const id = crypto.randomUUID(), { error } = await db.from('sets').insert({ id, household_id: household, name: name.trim() }); if (error) throw error; await put(id); setName(''); return 'Set made. Open it to add more pieces.'; });
  const leave = () => act(async () => {
    // A piece without its own photo takes a copy of the set's, so it isn't left with none.
    if (mine?.photos[0] && !photos.get(item.id)?.length) { const path = await copyPhoto(mine.photos[0], household), r = await db.from('item_photos').insert({ household_id: household, item_id: item.id, path, position: 0 }); if (r.error) throw r.error; }
    await put(null); return `Taken out of ${mine?.name ?? 'the set'}`; });
  return <section><h2>Set</h2>{mine ? <><p>Part of <a href={`#/set/${mine.id}`}>{mine.name}</a>{mates.length > 0 && <>, with {mates.map((m) => m.name).join(', ')}</>}.</p><button className="link start" disabled={busy} onClick={leave}>Take out of the set</button></>
    : <button className="outline" onClick={() => setOpen(true)}>Put in a set</button>}
    <Sheet title="Put in a set" open={open} onClose={() => setOpen(false)}>{sets.length > 0 && <ul className="lines">{sets.map((s) => <li key={s.id}><div><b>{s.name}</b></div><button className="outline" disabled={busy} onClick={() => act(async () => { await put(s.id); return `Added to ${s.name}`; })}>Choose</button></li>)}</ul>}
      <form className="form" onSubmit={(e) => { e.preventDefault(); void make(); }}><Field label="New set name"><input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Bunny set" /></Field><button className="primary" disabled={busy}>Make a new set</button></form></Sheet></section>;
}
