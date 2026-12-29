import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { countFilters, MARKS, matches, NO_FILTERS, type Filters } from '../lib/filter';
import * as O from '../lib/options';
import { isSort, SORTS, sorted, type Sort } from '../lib/sort';
import { setStatus, useStore } from '../lib/store';
import type { Item } from '../lib/types';
import { fromList, remember } from './Flip';
import { Chips, go, Icon, Photo, Sheet, today, Top } from '../ui';

// Remembers filters and place, so coming back from an item doesn't start again. In memory only.
const memory = new Map<string, Filters>();
export const places = new Map<string, number>();

const Kinds = ({ on }: { on: 'clothes' | 'gear' }) => <><header className="gingham"><div className="bar"><h1 className="lone">Items</h1></div></header>
  <nav className="where pair switch" aria-label="Clothes or baby gear"><a href="#/clothes" aria-current={on === 'clothes' ? 'page' : undefined}>Clothes</a><a href="#/gear" aria-current={on === 'gear' ? 'page' : undefined}>Baby gear</a></nav></>;

/** Clothes, baby gear, or past items, which holds both. */
export function Clothes({ past, gear, query }: { past?: boolean; gear?: boolean; query: URLSearchParams }) {
  const { items, child, sets, putItem, say } = useStore();
  const here = location.hash;
  const [f, setF] = useState<Filters>(() => {
    const before = memory.get(here);
    if (before) return before;
    const start = { ...NO_FILTERS };
    for (const [k, v] of query) if (k in start && k !== 'q') (start as Record<string, unknown>)[k] = [v];
    return start;
  });
  useEffect(() => { memory.set(here, f); }, [f, here]);
  useEffect(() => { remember(shown.map((i) => i.id)); });
  useLayoutEffect(() => { scrollTo(0, places.get(here) ?? 0); }, [here]);
  const [open, setOpen] = useState(false);
  const pool = useMemo(() => items.filter((i) => O.isPast(i.status) === !!past && (past || O.isGear(i) === !!gear) && (!child || !i.child_id || i.child_id === child.id)), [items, past, gear, child]);
  const [sort, setSort] = useState<Sort>(() => { const s = localStorage.getItem('bcw.sort'); return isSort(s) ? s : 'newest'; });
  // Gear has no size to go by, so an age order falls back to newest.
  const order = gear && sort === 'age' ? 'newest' : sort, shown = sorted(pool.filter((i) => matches(i, f)), order), n = countFilters(f);
  const set = (k: keyof Filters) => (v: string[]) => setF({ ...f, [k]: v });
  const sizes = Object.fromEntries(O.SIZES.filter((s) => pool.some((i) => i.nz_size === s)).map((s) => [`_${s}`, s]));

  const move = async (i: Item, status: string) => {
    const { data, error } = await setStatus(i, status, today(), null);
    if (error) return say({ text: 'That didn’t save. Try again.' });
    putItem(data); say({ text: `${i.name}: ${O.STATUS[status].toLowerCase()}`, undo: async () => { const r = await setStatus(i, i.status, i.status_date, i.status_note); if (r.data) { putItem(r.data); say(null); } } });
  };
  const filters = gear ? <>
    <Chips label="Kind" options={O.GEAR} value={f.type} onChange={set('type')} />
    <Chips label="Status" options={Object.fromEntries(Object.entries(O.OWNED).filter(([k]) => k !== 'in_wash'))} value={f.status} onChange={set('status')} />
    <Chips label="Condition" options={O.CONDITION} value={f.condition} onChange={set('condition')} />
    <Chips label="Marked as" options={{ favourite: MARKS.favourite, keepsake: MARKS.keepsake }} value={f.marks} onChange={set('marks')} /></> : <>
    {Object.keys(sizes).length > 0 && <Chips label="Size" options={sizes} value={f.size.map((s) => `_${s}`)} onChange={(v) => set('size')(v.map((s) => s.slice(1)))} />}
    <Chips label="Type" options={past ? O.TYPE : O.CLOTHES} value={f.type} onChange={set('type')} />
    <Chips label="Status" options={past ? O.PAST : O.OWNED} value={f.status} onChange={set('status')} />
    <Chips label="Fit" options={O.FIT} value={f.fit} onChange={set('fit')} /><Chips label="Warmth" options={O.WARMTH} value={f.warmth} onChange={set('warmth')} />
    <Chips label="Layer" options={O.LAYER} value={f.layer} onChange={set('layer')} /><Chips label="Season" options={O.SEASON} value={f.seasons} onChange={set('seasons')} />
    <Chips label="Colour" options={O.COLOUR} value={f.colours} onChange={set('colours')} /><Chips label="Pattern" options={O.PATTERN} value={f.pattern} onChange={set('pattern')} />
    <Chips label="Occasion" options={O.OCCASION} value={f.occasions} onChange={set('occasions')} /><Chips label="Condition" options={O.CONDITION} value={f.condition} onChange={set('condition')} />
    <Chips label="Source" options={O.SOURCE} value={f.source} onChange={set('source')} /><Chips label="Marked as" options={MARKS} value={f.marks} onChange={set('marks')} /></>;
  return <>
    {past ? <Top title="Past items" /> : <Kinds on={gear ? 'gear' : 'clothes'} />}
    <main>
      {pool.length > 0 && <div className="find"><label><Icon name="search" size={22} /><input type="search" aria-label={past ? 'Search past items' : gear ? 'Search baby gear' : 'Search clothes'} placeholder={gear ? 'Search name or brand' : 'Search name, brand, fabric'} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></label>
        <button className="outline" onClick={() => setOpen(true)}>Filter{n > 0 && ` (${n})`}</button></div>}
      {pool.length > 0 && <div className="count"><p role="status">{shown.length === pool.length ? `${pool.length} ${pool.length === 1 ? 'item' : 'items'}` : `${shown.length} of ${pool.length} items`}
        {(n > 0 || f.q) && <button className="link" onClick={() => setF(NO_FILTERS)}>Clear</button>}</p>
        <select aria-label="Sort by" value={order} onChange={(e) => { const s = e.target.value as Sort; setSort(s); localStorage.setItem('bcw.sort', s); scrollTo(0, 0); }}>{Object.entries(SORTS).filter(([k]) => !gear || k !== 'age').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>}
      {pool.length === 0 && <section className="card empty"><h2>{past ? 'No past items' : gear ? 'No baby gear yet' : 'No clothes yet'}</h2><p>{past ? 'Items you give away, donate, sell, throw out or lose are kept here with their history.' : gear ? 'Keep track of the pram, car seat, cot, toys and anything else.' : 'Add an item to start the wardrobe.'}</p>
        {!past && <button className="primary" onClick={() => go(gear ? '/add?kind=gear' : '/add')}>{gear ? 'Add baby gear' : 'Add an item'}</button>}</section>}
      {pool.length > 0 && shown.length === 0 && <section className="card empty"><h2>Nothing matches</h2><p>Try fewer filters or a different word.</p></section>}
      <ul className="grid">{shown.map((i) => <li key={i.id}>
        <a href={`#/item/${i.id}`} onClick={(e) => { e.preventDefault(); fromList(i.id); }}><Photo path={i.photo} alt="" /><span className="name">{i.name}</span>
          <span className="sub">{O.isGear(i) ? O.TYPE[i.type] : i.type === 'blanket' ? i.label_size ?? 'Baby blanket' : i.nz_size ? `Size ${i.nz_size}` : 'No size yet'}</span>{i.set_id && <span className="sub">{sets.find((s) => s.id === i.set_id)?.name}</span>}</a>
        {i.favourite && <span className="fav" role="img" aria-label="Favourite"><Icon name="heart" size={18} fill /></span>}
        {past ? <button className="outline" onClick={() => move(i, 'in_use')}>Bring back</button>
          : i.status === 'in_wash' ? <button className="outline" onClick={() => move(i, 'in_use')}>Mark clean</button> : i.status !== 'in_use' && <span className="pill">{O.STATUS[i.status]}</span>}
        {past && <span className="pill">{O.STATUS[i.status]}</span>}
      </li>)}</ul>
      <Sheet title="Filter" open={open} onClose={() => setOpen(false)}>{filters}<div className="stick"><button className="outline" onClick={() => setF({ ...NO_FILTERS, q: f.q })}>Clear all</button>
        <button className="primary" onClick={() => setOpen(false)}>Show {shown.length}</button></div></Sheet>
    </main></>;
}
