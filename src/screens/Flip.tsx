import { useEffect } from 'react';
import { isGear, isPast } from '../lib/options';
import { useStore } from '../lib/store';
import type { Item } from '../lib/types';
import { edit, go, Icon } from '../ui';

// The clothes list as last seen, filters and all, so the arrows follow the same order. In memory only.
let listed: string[] = [];
export const remember = (ids: string[]) => { listed = ids; };

let came = 0;
const EDGE = 32, FAR = 45;

/** Arrows go to the item before or after. Swiping left opens the edit page, and swiping right goes back to the list. */
export function Flip({ item }: { item: Item }) {
  const { items, child } = useStore();
  const live = new Set(items.map((i) => i.id));
  const ids = listed.includes(item.id) ? listed.filter((i) => live.has(i))
    : items.filter((i) => isGear(i) === isGear(item) && isPast(i.status) === isPast(item.status) && (!child || !i.child_id || i.child_id === child.id || i.id === item.id)).map((i) => i.id);
  const at = ids.indexOf(item.id), before = ids[at - 1], after = ids[at + 1];
  // Replaces the page, so going back returns to the list and not through every item seen.
  const turn = (to: string, by: 1 | -1) => { const from = history.state; came = by; location.replace(`#/item/${to}`); history.replaceState(from, ''); };
  const leave = () => { if (history.state?.list) history.back(); else location.replace(isPast(item.status) ? '#/past' : isGear(item) ? '#/gear' : '#/clothes'); };

  useEffect(() => { came = 0; }, []);
  useEffect(() => {
    let from: { x: number; y: number; left: boolean; right: boolean } | null = null;
    const start = (e: TouchEvent) => {
      const t = e.touches[0], on = e.target as Element; from = null;
      // The left edge belongs to the phone's own back swipe. A swipe to the left often starts at the right edge, so that one counts.
      if (e.touches.length > 1 || t.clientX < EDGE || on.closest('dialog,.dock,.toast,input,select,textarea')) return;
      // Several photos scroll sideways first. Past the first or last one, the swipe leaves the page.
      const g = on.closest('.gallery'), spare = g ? g.scrollWidth - g.clientWidth : 0;
      from = { x: t.clientX, y: t.clientY, left: !g || g.scrollLeft >= spare - 2, right: !g || g.scrollLeft <= 2 };
    };
    const end = (e: TouchEvent) => {
      if (!from) return;
      const t = e.changedTouches[0], x = t.clientX - from.x, y = t.clientY - from.y, was = from; from = null;
      if (Math.abs(x) < FAR || Math.abs(x) < 1.3 * Math.abs(y)) return;
      if (x < 0 && was.left) edit(item.id); else if (x > 0 && was.right) leave();
    };
    const stop = () => { from = null; };
    addEventListener('touchstart', start, { passive: true }); addEventListener('touchend', end, { passive: true }); addEventListener('touchcancel', stop);
    return () => { removeEventListener('touchstart', start); removeEventListener('touchend', end); removeEventListener('touchcancel', stop); };
  });

  return <>{before && <button className="turn" aria-label="Item before" onClick={() => turn(before, -1)}><Icon name="back" size={30} /></button>}
    {after && <button className="turn next" aria-label="Next item" onClick={() => turn(after, 1)}><Icon name="back" size={30} /></button>}</>;
}
/** Opens an item from the list, and notes that the list is right behind it. */
export const fromList = (id: string) => { go(`/item/${id}`); history.replaceState({ list: true }, ''); };
/** Which way the page should slide in. Read once, as the new item opens. */
export const slide = () => (came > 0 ? 'from-right' : came < 0 ? 'from-left' : undefined);
