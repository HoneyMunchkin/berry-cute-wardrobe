import { useEffect, useState, type FormEvent } from 'react';
import * as O from '../lib/options';
import { niceDate } from '../lib/sizes';
import { setStatus, useStore } from '../lib/store';
import { db } from '../lib/supabase';
import type { Item, ItemEvent } from '../lib/types';
import { Flip, slide } from './Flip';
import { SetLink } from './Sets';
import { Field, edit, go, Icon, Photo, Select, Sheet, today, Top } from '../ui';

const list = (v: string[], o: Record<string, string>) => v.map((x) => o[x]).join(', ');

export function ItemPage({ item }: { item: Item }) {
  const { photos, sets, putItem, say, children, reload } = useStore();
  const [way] = useState(slide);
  const [open, setOpen] = useState(false), [events, setEvents] = useState<ItemEvent[]>([]);
  const [status, pick] = useState(item.status), [date, setDate] = useState(today()), [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { void db.from('item_events').select('id,kind,from_status,to_status,event_date,note').eq('item_id', item.id).order('id', { ascending: false }).then(({ data }) => setEvents(data ?? [])); }, [item]);

  const change = async (to: string, on: string, why: string | null) => {
    const { data, error } = await setStatus(item, to, on, why);
    if (error) return false;
    putItem(data);
    say({ text: `Now ${O.STATUS[to].toLowerCase()}`, undo: async () => { const r = await setStatus(item, item.status, item.status_date, item.status_note); if (r.data) { putItem(r.data); say(null); } else say({ text: 'Undo didn’t work. Change the status again.' }); } });
    return true;
  };
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(''); const ok = await change(status, date, note.trim() || null); setBusy(false); if (ok) setOpen(false); else setError('That didn’t save. Try again.'); };
  const quick = async (to: string) => { if (!(await change(to, today(), null))) say({ text: 'That didn’t save. Try again.' }); };
  const archive = async () => {
    const { error } = await db.from('items').update({ archived_at: new Date().toISOString() }).eq('id', item.id);
    if (error) return say({ text: 'That didn’t save. Try again.' });
    await reload(); go(gear ? '/gear' : '/clothes');
    say({ text: `${item.name} removed`, undo: async () => { await db.from('items').update({ archived_at: null }).eq('id', item.id); await reload(); say(null); } });
  };
  const favourite = async () => { const { data } = await db.from('items').update({ favourite: !item.favourite }).eq('id', item.id).select().single<Item>(); if (data) putItem(data); else say({ text: 'That didn’t save. Try again.' }); };

  const past = O.isPast(item.status), pics = photos.get(item.id) ?? [], ours = sets.find((s) => s.id === item.set_id)?.photos ?? [];
  const gear = O.isGear(item), blanket = item.type === 'blanket', plain = gear || blanket;
  const facts: [string, string | null | undefined | false][] = [[blanket ? 'Size' : 'Size on label', item.label_size], ['Type', !plain && O.TYPE[item.type]], ['Fit', !blanket && item.fit && O.FIT[item.fit]], ['Warmth', item.warmth && O.WARMTH[item.warmth]],
    ['TOG', item.tog !== null && String(item.tog)], ['Room', (item.room_min !== null || item.room_max !== null) && `${item.room_min ?? 'up'} to ${item.room_max ?? 'any'}°C`], ['Layer', item.layer && O.LAYER[item.layer]], ['Season', list(item.seasons, O.SEASON)], ['Colour', list(item.colours, O.COLOUR)], ['Pattern', item.pattern && O.PATTERN[item.pattern]],
    ['Fabric', item.fabric], ['Occasion', list(item.occasions, O.OCCASION)], ['Condition', item.condition && O.CONDITION[item.condition]], ['Brand', item.brand], ['Kept in', item.storage_location],
    ['Where from', [item.source && O.SOURCE[item.source], item.giver].filter(Boolean).join(', ')],
    ['For', children.length > 1 && (children.find((c) => c.id === item.child_id)?.nickname ?? 'Anyone')], ['Keepsake', item.keepsake && 'Yes']];
  return <><Top title={item.name} action={<button className="round" aria-label="Favourite" aria-pressed={item.favourite} onClick={favourite}><Icon name="heart" fill={item.favourite} /></button>} />
    <main className={way}>
      <div className="spread">{pics.length > 0 ? <div className="gallery" tabIndex={0} role="group" aria-label="Photos">{pics.map((p, i) => <Photo key={p.id} path={p.path} alt={`${item.name}, photo ${i + 1}`} />)}</div>
        : ours.length > 0 ? <div><div className="gallery" tabIndex={0} role="group" aria-label="Photos of the set">{ours.map((p, i) => <Photo key={p} path={p} alt={`The whole set, photo ${i + 1}`} />)}</div><p className="hint">Photo of the whole set. <a href={`#/edit/${item.id}`} onClick={(e) => { e.preventDefault(); edit(item.id); }}>Add one of just this piece</a></p></div>
        : <button className="photo none wide" onClick={() => edit(item.id)}><Icon name="camera" size={32} />Add a photo</button>}
        <Flip item={item} /></div>
      <section><div className="lead">{!plain && <span className="sizetag">{item.nz_size ?? '?'}</span>}<div><b>{plain ? O.TYPE[item.type] : item.nz_size ? `Size ${item.nz_size}` : 'No size yet'}</b><span>{O.STATUS[item.status]} since {niceDate(item.status_date)}{item.status_note && `. ${item.status_note}`}</span></div></div>
        {item.description && <p>{item.description}</p>}
        {item.type === 'car_seat' && !past && <p className="note">Car seats have an expiry date. Check the label on the seat, and add the date to the note.</p>}
        {item.has_cords && <p className="note">Has cords, ribbons, ties or loose ends. Plunket says no cords or ties around a baby’s neck, and to check for loose threads. General guidance. <a href="https://www.plunket.org.nz/caring-for-your-child/hygiene-and-daily-care/clothing/" target="_blank" rel="noreferrer">See Plunket on clothing</a></p>}
        <div className="acts">{past ? <button className="primary" onClick={() => quick('in_use')}>Bring back</button> : item.status === 'in_wash' ? <button className="primary" onClick={() => quick('in_use')}>Mark clean</button> : item.status === 'in_use' && gear ? <button className="primary" onClick={() => quick('stored')}>Store for later</button> : item.status === 'in_use' ? <button className="primary" onClick={() => quick('in_wash')}>Put in the wash</button> : <button className="primary" onClick={() => quick('in_use')}>Back in use</button>}
          <button className="outline" onClick={() => { pick(item.status); setDate(today()); setNote(''); setError(''); setOpen(true); }}>Change status</button><button className="outline" onClick={() => edit(item.id)}>Edit details</button></div>
      </section>
      {facts.some(([, x]) => x) && <section><h2>Details</h2><dl>{facts.filter(([, x]) => x).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl></section>}
      {!gear && <SetLink item={item} />}
      <section><h2>History</h2><ol className="history">{events.map((e) => <li key={e.id}><time>{niceDate(e.event_date)}</time><span>{e.kind === 'added' ? `Added, ${O.STATUS[e.to_status!]?.toLowerCase()}` : e.kind === 'status' ? O.STATUS[e.to_status!] : e.kind === 'archived' ? 'Removed' : 'Put back'}{e.note && `. ${e.note}`}</span></li>)}</ol></section>
      <button className="quiet" onClick={archive}>Added by mistake? Remove it</button>
      <Sheet title="Change status" open={open} onClose={() => setOpen(false)}><form className="form" onSubmit={submit}>
        <Select label="Status" value={status} options={O.statusesFor(item)} blank="Choose" onChange={(s) => pick(s ?? item.status)} />
        {O.isPast(status) && <p className="hint">This moves it to Past items. Its history stays, and you can bring it back.</p>}
        <Field label="Date"><input type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Note (optional)"><input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who has it, or where it went" /></Field>
        {error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>Save status</button></form></Sheet>
    </main></>;
}
