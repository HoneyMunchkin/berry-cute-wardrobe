import { useEffect } from 'react';
import { isPast } from '../lib/options';
import { useStore } from '../lib/store';
import type { Item } from '../lib/types';
import { Icon } from '../ui';

// The clothes list as last seen, filters and all, so swiping follows the same order. In memory only.
let listed: string[] = [];
export const remember = (ids: string[]) => { listed = ids; };

let came = 0;
const EDGE = 32, FAR = 60;

/** Moves to the item before or after this one, by swipe or arrow. */
export function Flip({ item }: { item: Item }) {
  const { items, child } = useStore();
  const live = new Set(items.map((i) => i.id));
  const ids = listed.includes(item.id) ? listed.filter((i) => live.has(i))
    : items.filter((i) => isPast(i.status) === isPast(item.status) && (!child || !i.child_id || i.child_id === child.id || i.id === item.id)).map((i) => i.id);
  const at = ids.indexOf(item.id), before = ids[at - 1], after = ids[at + 1];
  // Replaces the page, so going back returns to the list and not through every item seen.
  const turn = (by: 1 | -1) => { const to = by > 0 ? after : before; if (!to) return; came = by; location.replace(`#/item/${to}`); };

  useEffect(() => { came = 0; }, []);
  useEffect(() => {
    let from: { x: number; y: number; left: boolean; right: boolean } | null = null;
    const start = (e: TouchEvent) => {
      const t = e.touches[0], on = e.target as Element; from = null;
      // The screen edges belong to the phone's own back swipe.
      if (e.touches.length > 1 || t.clientX < EDGE || t.clientX > innerWidth - EDGE || on.closest('dialog,.dock,.toast,input,select,textarea')) return;
      // Several photos scroll sideways first. Past the first or last one, the swipe changes item.
      const g = on.closest('.gallery'), spare = g ? g.scrollWidth - g.clientWidth : 0;
      from = { x: t.clientX, y: t.clientY, left: !g || g.scrollLeft >= spare - 2, right: !g || g.scrollLeft <= 2 };
    };
    const end = (e: TouchEvent) => {
      if (!from) return;
      const t = e.changedTouches[0], x = t.clientX - from.x, y = t.clientY - from.y, was = from; from = null;
      if (Math.abs(x) < FAR || Math.abs(x) < 2 * Math.abs(y)) return;
      if (x < 0 ? was.left : was.right) turn(x < 0 ? 1 : -1);
    };
    const stop = () => { from = null; };
    addEventListener('touchstart', start, { passive: true }); addEventListener('touchend', end, { passive: true }); addEventListener('touchcancel', stop);
    return () => { removeEventListener('touchstart', start); removeEventListener('touchend', end); removeEventListener('touchcancel', stop); };
  });

  if (ids.length < 2) return null;
  return <nav className="flip" aria-label="Other clothes"><button className="round" aria-label="Item before" disabled={!before} onClick={() => turn(-1)}><Icon name="back" /></button>
    <span>{at + 1} of {ids.length}</span><button className="round next" aria-label="Next item" disabled={!after} onClick={() => turn(1)}><Icon name="back" /></button></nav>;
}
/** Which way the page should slide in. Read once, as the new item opens. */
export const slide = () => (came > 0 ? 'from-right' : came < 0 ? 'from-left' : undefined);
