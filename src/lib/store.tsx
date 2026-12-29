import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db } from './supabase';
import type { Child, GiftCard, Item, Measurement, Outfit, OutfitItem, Photo, SetRow, Wear, Wish } from './types';
import type { Place } from './weather';

type Toast = { text: string; undo?: () => void } | null;
export type WearRow = Wear & { child_id: string; place: Outfit['place']; items: string[] };
type Store = {
  settings: Place | null; outfits: Outfit[]; outfitItems: OutfitItem[]; wears: WearRow[]; wishes: Wish[]; giftCards: GiftCard[]; sets: SetRow[];
  household: string; children: Child[]; child: Child | null; pickChild: (id: string) => void; measurements: Measurement[]; items: Item[];
  photos: Map<string, Photo[]>; reload: () => Promise<void>; putItem: (i: Item) => void; toast: Toast; say: (t: Toast) => void;
};
const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);

async function all<T>(table: string, order: string, then = 'id'): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db.from(table).select('*');
    if (table === 'item_photos') q = q.is('hidden_at', null);
    const { data, error } = await q.order(order, { ascending: table === 'children' || table === 'item_photos' }).order(then).range(from, from + 999);
    if (error) throw error;
    out.push(...(data as T[]));
    if (data.length < 1000) return out;
  }
}

export async function setStatus(item: Item, status: string, date: string, note: string | null) {
  return db.from('items').update({ status, status_date: date, status_note: note }).eq('id', item.id).select().single<Item>();
}

export function StoreProvider({ children: view, onNoHousehold }: { children: ReactNode; onNoHousehold: ReactNode }) {
  const [data, setData] = useState<{ household: string; kids: Child[]; measurements: Measurement[]; items: Item[]; photos: Photo[]; settings: Place | null; outfits: Outfit[]; outfitItems: OutfitItem[]; wears: Wear[]; wishes: Wish[]; giftCards: GiftCard[]; sets: SetRow[] } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'none' | 'error'>('loading');
  const [childId, setChildId] = useState(() => localStorage.getItem('bcw.child'));
  const [toast, say] = useState<Toast>(null);

  const reload = useCallback(async () => {
    try {
      const { data: m, error } = await db.from('household_members').select('household_id').limit(1);
      if (error) throw error;
      if (!m.length) return setState('none');
      const [kids, measurements, items, photos, outfits, outfitItems, wears, wishes, giftCards, sets, set] = await Promise.all([all<Child>('children', 'created_at'), all<Measurement>('measurements', 'measured_on'),
        all<Item>('items', 'created_at'), all<Photo>('item_photos', 'position'),
        all<Outfit>('outfits', 'created_at'), all<OutfitItem>('outfit_items', 'outfit_id', 'item_id'), all<Wear>('wear_log', 'worn_on'), all<Wish>('wishes', 'created_at'), all<GiftCard>('gift_cards', 'created_at'), all<SetRow>('sets', 'created_at'), db.from('settings').select('place_name,latitude,longitude').limit(1)]);
      if (set.error) throw set.error;
      setData({ household: m[0].household_id, kids, measurements, items, photos, outfits, outfitItems, wears, wishes, giftCards, sets, settings: set.data[0] ?? null });
      setState('ready');
    } catch { setState((s) => (s === 'ready' ? s : 'error')); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  // Picks up a partner's changes when the app is opened again.
  useEffect(() => {
    const seen = () => document.visibilityState === 'visible' && void reload();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [reload]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => say(null), 7000); return () => clearTimeout(t); }, [toast]);

  const store = useMemo<Store | null>(() => {
    if (!data) return null;
    const photos = new Map<string, Photo[]>();
    for (const p of data.photos) photos.set(p.item_id, [...(photos.get(p.item_id) ?? []), p]);
    const kids = data.kids.filter((c) => !c.archived_at);
    return {
      household: data.household, children: kids, child: kids.find((c) => c.id === childId) ?? kids[0] ?? null,
      pickChild: (id) => { localStorage.setItem('bcw.child', id); setChildId(id); },
      measurements: data.measurements, items: data.items.filter((i) => !i.archived_at).map((i) => ({ ...i, photo: photos.get(i.id)?.[0]?.path ?? data.sets.find((s) => s.id === i.set_id)?.photos[0], cut: photos.get(i.id)?.[0]?.cutout ?? undefined })), photos,
      settings: data.settings, wishes: data.wishes, giftCards: data.giftCards, sets: data.sets, outfits: data.outfits, outfitItems: data.outfitItems,
      wears: data.wears.flatMap((w) => { const o = data.outfits.find((x) => x.id === w.outfit_id); return o ? [{ ...w, child_id: o.child_id, place: o.place, items: data.outfitItems.filter((x) => x.outfit_id === o.id).map((x) => x.item_id) }] : []; }), reload, toast, say,
      putItem: (i) => setData((d) => d && ({ ...d, items: d.items.some((x) => x.id === i.id) ? d.items.map((x) => (x.id === i.id ? i : x)) : [i, ...d.items] })),
    };
  }, [data, childId, reload, toast]);

  if (state === 'none') return onNoHousehold;
  if (state === 'error') return <main className="centre"><h1>Can’t load the wardrobe</h1><p>Check your connection, then try again.</p>
    <button className="primary" onClick={() => { setState('loading'); void reload(); }}>Try again</button></main>;
  if (!store) return <main className="centre" role="status">Opening the wardrobe…</main>;
  return <Ctx.Provider value={store}>{view}</Ctx.Provider>;
}
