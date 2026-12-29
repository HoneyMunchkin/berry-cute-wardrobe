import { useState, type FormEvent } from 'react';
import { niceDate } from '../lib/sizes';
import { useStore } from '../lib/store';
import { db } from '../lib/supabase';
import { CHRISTCHURCH, findPlaces, type Place } from '../lib/weather';
import { back, Field, go, Photo, today, Top } from '../ui';
import { Drawers } from './Drawers';
import { WHERE } from './Today';

/** Outfits and sets share one tab, with this switch at the top. */
export const OutfitTabs = ({ on }: { on: 'outfits' | 'sets' }) => <><header className="gingham"><div className="bar"><h1 className="lone">Outfits</h1></div></header>
  <nav className="where pair switch" aria-label="Outfits or sets"><a href="#/outfits" aria-current={on === 'outfits' ? 'page' : undefined}>Outfits</a><a href="#/sets" aria-current={on === 'sets' ? 'page' : undefined}>Sets</a></nav></>;

export function Outfits() {
  const { child, outfits, outfitItems, wears, items, household, reload, say } = useStore();
  const [busy, setBusy] = useState(false);
  const pieces = (id: string) => outfitItems.filter((o) => o.outfit_id === id).sort((a, b) => a.position - b.position).map((o) => items.find((i) => i.id === o.item_id));
  const mine = outfits.filter((o) => o.child_id === child?.id), saved = mine.filter((o) => o.saved && !o.archived_at);
  const worn = wears.filter((w) => !w.undone_at && w.child_id === child?.id).slice(0, 30);
  const wear = async (id: string) => {
    setBusy(true); const { error } = await db.from('wear_log').insert({ household_id: household, outfit_id: id, worn_on: today() });
    if (!error) await reload(); say({ text: error ? 'That didn’t save. Try again.' : 'Noted for today' }); setBusy(false);
  };
  const remove = async (id: string) => {
    const set = (v: string | null) => db.from('outfits').update({ archived_at: v }).eq('id', id);
    const { error } = await set(new Date().toISOString()); if (error) return say({ text: 'That didn’t save. Try again.' });
    await reload(); say({ text: 'Outfit removed', undo: async () => { await set(null); await reload(); say(null); } });
  };
  const Row = ({ id }: { id: string }) => <div className="pieces small">{pieces(id).map((i, k) => i ? <a key={i.id} href={`#/item/${i.id}`}><Photo path={i.photo} alt="" /><b>{i.name}</b></a> : <span key={k} className="photo none">Removed</span>)}</div>;
  return <><OutfitTabs on="outfits" /><main>
    <button className="primary" onClick={() => go('/')}>See today’s ideas</button>
    <section><h2>Saved</h2>{saved.length === 0 && <p>Save an idea from Home and it’s kept here.</p>}
      {saved.map((o) => { const out = pieces(o.id).filter((i) => !i || i.status !== 'in_use' || !['fits_now', 'nearly_outgrown'].includes(i.fit ?? '')); return <article className="card left" key={o.id}><h3>{o.name || `${WHERE[o.place]} outfit`}</h3><Row id={o.id} />
        {out.length > 0 && <p className="note">Not ready: {out.map((i) => i?.name ?? 'a removed item').join(', ')}. Check it’s clean, here and still fits.</p>}
        <p className="hint">Saved for {WHERE[o.place].toLowerCase()}. Check today’s weather or room before using it again.</p>
        <div className="acts"><button className="outline" disabled={busy || out.length > 0} onClick={() => wear(o.id)}>Picked for today</button><button className="outline" onClick={() => remove(o.id)}>Remove</button></div></article>; })}</section>
    <Drawers />
    <section><h2>Worn lately</h2>{worn.length === 0 ? <p>Tap “Picked for today” on an outfit to start the list.</p> : worn.map((w) => <article key={w.id} className="worn"><p><b>{niceDate(w.worn_on)}</b>, {WHERE[w.place].toLowerCase()}</p><Row id={w.outfit_id} /></article>)}</section></main></>;
}

export function PlacePage() {
  const { settings, household, reload, say } = useStore(), now = settings ?? CHRISTCHURCH;
  const [q, setQ] = useState(''), [found, setFound] = useState<Awaited<ReturnType<typeof findPlaces>> | null>(null), [error, setError] = useState('');
  const look = async (e: FormEvent) => { e.preventDefault(); setError(''); try { setFound(await findPlaces(q.trim())); } catch { setError('Can’t search right now. Try again soon.'); } };
  const pick = async (p: Place) => {
    const row = { place_name: p.place_name, latitude: p.latitude, longitude: p.longitude };
    const { error } = settings ? await db.from('settings').update(row).eq('household_id', household) : await db.from('settings').insert({ ...row, household_id: household });
    if (error) return setError('That didn’t save. Try again.');
    await reload(); say({ text: `Weather is now for ${p.place_name}` }); back();
  };
  return <><Top title="Weather town" /><main><p>Showing the weather for <b>{now.place_name}</b>.</p>
    <form className="form" onSubmit={look}><Field label="Find a town or city"><input required minLength={2} maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} /></Field><button className="primary">Search</button></form>
    {error && <p className="error" role="alert">{error}</p>}
    {found && (found.length ? <nav className="menu" aria-label="Places found">{found.map((p) => <button key={`${p.latitude},${p.longitude},${p.place_name}`} onClick={() => pick(p)}>{p.place_name}<small>{p.where}</small></button>)}</nav> : <p>No match. Check the spelling, or try the nearest larger town.</p>)}
    <p className="hint">Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a> (CC BY 4.0). Only the town’s position is sent, never your child’s details.</p></main></>;
}
