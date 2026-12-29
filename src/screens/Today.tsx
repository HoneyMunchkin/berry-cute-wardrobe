import { useEffect, useMemo, useState } from 'react';
import { guessYours, SOURCES, suggest, swaps, warnings, type Ask, type Piece, type Tip, type Where } from '../lib/outfits';
import { isPrem, monthsBetween } from '../lib/sizes';
import { useSwing } from '../lib/swing';
import { useStore } from '../lib/store';
import { db } from '../lib/supabase';
import type { Item } from '../lib/types';
import { CHRISTCHURCH, getWeather, picture, sky, type Weather } from '../lib/weather';
import { WashingLine } from './WashingLine';
import { Field, go, Icon, Photo, Sheet, today } from '../ui';

export const WHERE: Record<Where, string> = { indoors: 'Indoors', outdoors: 'Outdoors', daycare: 'Daycare', car: 'Car', sleep: 'Sleep' };
// Car is no longer a choice, only a reminder on bulky clothes. Its label stays for outfits saved earlier.
const PLACES: Where[] = ['indoors', 'outdoors', 'daycare', 'sleep'];
const Link = ({ tip }: { tip: Tip }) => tip.source ? <> <a href={SOURCES[tip.source].url} target="_blank" rel="noreferrer">{SOURCES[tip.source].label}</a></> : null;

function Stepper({ label, value, unit, min, max, onChange }: { label: string; value: number; unit: string; min: number; max: number; onChange: (n: number) => void }) {
  return <div className="stepper" role="group" aria-label={label}><span>{label}</span><button aria-label={`${label}: less`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
    <output aria-live="polite">{value}{unit}</output><button aria-label={`${label}: more`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button></div>;
}

export function Today() {
  const { child, items, household, settings, wears, outfitItems, sets, photos, reload, say } = useStore();
  const place = settings ?? CHRISTCHURCH;
  const [weather, setWeather] = useState<Weather | null>(null), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), [again, setAgain] = useState(0);
  const [where, setWhere] = useState<Where>('outdoors');
  const [room, setRoom] = useState(() => Number(localStorage.getItem('bcw.room')) || 20), [manual, setManual] = useState(16);
  const [mine, setMine] = useState<Partial<Record<string, number>>>({}), [at, setAt] = useState(0), [changed, setChanged] = useState<Piece[] | null>(null);
  const [swap, setSwap] = useState<number | null>(null), [naming, setNaming] = useState(false), [name, setName] = useState(''), [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true; setState('loading');
    getWeather(place).then((w) => { if (live) { setWeather(w); setState('ready'); } }, () => { if (live) { setWeather(null); setState('failed'); } });
    return () => { live = false; };
  }, [place.latitude, place.longitude, again]);

  const inside = where === 'sleep' || where === 'indoors', feels = inside ? room : weather?.feels ?? manual, spot = `${where}:${feels}`;
  const yours = mine[spot] ?? guessYours(where, feels);
  const from = child && (isPrem(child) ? child.due_date! : child.birth_date), months = from && from <= today() ? monthsBetween(from, today()) : null;
  const q: Ask = useMemo(() => {
    const since = new Date(); since.setDate(since.getDate() - 2);
    const lately = new Set(wears.filter((w) => !w.undone_at && w.worn_on >= today(since) && w.worn_on < today()).map((w) => w.outfit_id));
    return { where, feels, weather: where === 'outdoors' || where === 'daycare' ? weather : null, yours, months, nickname: child?.nickname ?? 'your baby', items: items.filter((i) => !i.child_id || i.child_id === child?.id),
      recent: new Set(outfitItems.filter((o) => lately.has(o.outfit_id)).map((o) => o.item_id)) };
  }, [where, feels, weather, yours, months, child, items, wears, outfitItems]);
  const answer = useMemo(() => suggest(q), [q]);
  // Starts again only when the situation or the clothes change, not when something is saved.
  const situation = JSON.stringify([where, feels, yours, child?.id, weather?.at, q.items.map((i) => [i.id, i.status, i.fit])]);
  useEffect(() => { setAt(0); setChanged(null); }, [situation]);

  const swing = useSwing((yes) => say(yes ? null : { text: 'Your phone said no to motion. Close the app fully, open it and try again.' }));

  if (!child) return null;
  const idea = answer.ideas[at % answer.ideas.length], pieces = changed ?? idea.pieces;
  const sameWear = wears.find((w) => !w.undone_at && w.worn_on === today() && pieces.length > 0 && w.child_id === child.id
    && w.place === where && w.items.length === pieces.length && pieces.every((p) => w.items.includes(p.item.id)));

  const matched = sets.find((s) => pieces.filter((p) => p.item.set_id === s.id).length > 1);
  const store = async (saved: boolean, label: string | null) => {
    const id = crypto.randomUUID();
    const o = await db.from('outfits').insert({ id, household_id: household, child_id: child.id, place: where, saved, name: label }); if (o.error) throw o.error;
    const p = await db.from('outfit_items').insert(pieces.map((x, k) => ({ household_id: household, outfit_id: id, item_id: x.item.id, position: k }))); if (p.error) throw p.error;
    return id;
  };
  const act = async (f: () => Promise<void>) => { setBusy(true); try { await f(); await reload(); } catch { say({ text: 'That didn’t save. Try again.' }); } setBusy(false); };
  const undo = async (id: string) => { const { error } = await db.from('wear_log').update({ undone_at: new Date().toISOString() }).eq('id', id); if (error) throw error; };
  const wear = () => act(async () => {
    if (sameWear) { await undo(sameWear.id); return say({ text: 'Taken off today’s list' }); }
    const id = crypto.randomUUID(), outfit = await store(false, null);
    const { error } = await db.from('wear_log').insert({ id, household_id: household, outfit_id: outfit, worn_on: today() }); if (error) throw error;
    say({ text: 'Noted for today', undo: async () => { await undo(id).catch(() => {}); await reload(); say(null); } });
  });
  const save = () => act(async () => { await store(true, name.trim() || null); setNaming(false); setName(''); say({ text: 'Outfit saved' }); });
  const replace = (i: Item) => { setChanged(pieces.map((p, k) => (k === swap ? { ...p, item: i } : p))); setSwap(null); };
  const options = swap === null ? [] : swaps(q, pieces, swap);

  return <section aria-labelledby="outfit">
    <a className="weather" href="#/place" aria-label="Weather. Change town">{state !== 'loading' && <span className={`paint skyart ${weather ? `sky-${picture(weather)}` : 'jar-art'}`} aria-hidden="true" />}{weather ? <><b>Feels like {weather.feels}° in {place.place_name}</b><span>High {weather.high}°, low {weather.low}°. {sky(weather)}.</span></>
      : <><b>{state === 'loading' ? `Checking the weather in ${place.place_name}…` : 'Can’t get the weather'}</b>{state === 'failed' && <span>Set the outside temperature yourself below.</span>}</>}</a>
    {state === 'failed' && <button className="link start" onClick={() => setAgain(again + 1)}>Try the weather again</button>}
    <h2 id="outfit">Today’s outfit</h2>
    <div className="where" role="group" aria-label="Where are you going?">{PLACES.map((k) => <button key={k} aria-pressed={k === where} onClick={() => setWhere(k)}>{WHERE[k]}</button>)}</div>
    {inside ? <Stepper label={where === 'sleep' ? 'Bedroom' : 'Room'} value={room} unit="°" min={8} max={35} onChange={(v) => { setRoom(v); localStorage.setItem('bcw.room', String(v)); }} />
      : !weather && <Stepper label="Feels like outside" value={manual} unit="°" min={-10} max={42} onChange={setManual} />}
    <Stepper label={where === 'sleep' ? 'Layers you’d wear to bed' : 'Layers you’d wear'} value={yours} unit="" min={1} max={4} onChange={(v) => setMine({ ...mine, [spot]: v })} />
    <div className="card fit">
      {pieces.length > 0 && <div className="tools">{swing.can && <button className="round swing" data-swing aria-label="Swing with the phone" aria-pressed={swing.on} onClick={swing.toggle}><Icon name="wind" size={22} /></button>}<button className="round" aria-label="Save outfit" onClick={() => setNaming(true)}><Icon name="save" size={22} /></button>
        {answer.ideas.length > 1 && <button className="round" aria-label={`Another idea. Showing ${(at % answer.ideas.length) + 1} of ${answer.ideas.length}`} onClick={() => { setAt(at + 1); setChanged(null); }}><Icon name="refresh" size={22} /></button>}</div>}
      {pieces.length > 0 && <WashingLine line={swing.line} key={pieces.map((p) => p.item.id).join()} items={pieces.map((p, k) => ({ key: p.item.id, view: <button className={p.item.cut ? 'cut' : undefined} onClick={() => setSwap(k)} aria-label={`${p.item.name}. Swap or open`}><Photo path={p.item.cut ?? p.item.photo} alt="" none={p.item.name} />{p.item.photo && !photos.get(p.item.id)?.length && <small>{p.item.name}</small>}</button> }))} />}
      {pieces.length > 0 && <button className="primary check-in" aria-pressed={!!sameWear} disabled={busy} onClick={wear}>{sameWear ? 'Picked, tap to undo' : 'Picked for today'}</button>}
      {idea.missing.length > 0 && <div className="note"><b>{pieces.length ? 'Still needed' : 'Nothing here suits yet'}</b><ul>{idea.missing.map((m) => <li key={m}>{m}</li>)}</ul><p>Only clean clothes marked as fitting now are used.</p></div>}
      <p>{answer.why}{matched && ` Keeps ${matched.name} together.`}</p>
      <p className="hint">General guidance. <a href={SOURCES[answer.source].url} target="_blank" rel="noreferrer">{SOURCES[answer.source].label}</a></p>
    </div>
    {warnings(pieces, where).map((t) => <p className="note" key={t.text}>{t.text}<Link tip={t} /></p>)}
    {answer.tips.length > 0 && <details className="more"><summary>More tips</summary><ul className="tips">{answer.tips.map((t) => <li key={t.text}>{t.text}<Link tip={t} /></li>)}</ul></details>}
    <Sheet title="Swap an item" open={swap !== null} onClose={() => setSwap(null)}>{swap !== null && pieces[swap] && <>
      <div className="tabs" role="group" aria-label="Which item?">{pieces.map((p, k) => <button key={p.item.id} aria-pressed={k === swap} onClick={() => setSwap(k)}>{p.item.name}</button>)}</div>
      {options.length ? <ul className="grid">{options.map((i) => <li key={i.id}><button className="pick-item" onClick={() => replace(i)}><Photo path={i.photo} alt="" /><span className="name">{i.name}</span><span className="sub">{i.nz_size ? `Size ${i.nz_size}` : 'No size yet'}</span></button></li>)}</ul>
        : <p>Nothing else clean and fitting can take its place here.</p>}
      <button className="quiet" onClick={() => go(`/item/${pieces[swap].item.id}`)}>Open {pieces[swap].item.name}</button></>}</Sheet>
    <Sheet title="Save outfit" open={naming} onClose={() => setNaming(false)}><form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}><Field label="Name (optional)"><input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Beach day" /></Field><button className="primary" disabled={busy}>Save outfit</button></form></Sheet>
  </section>;
}
