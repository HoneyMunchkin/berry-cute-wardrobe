import { isPast, SIZES } from './options';
import type { Item } from './types';

const have = (items: Item[], type: string, size: string) => items.filter((i) => i.type === type && i.nz_size === size && !isPast(i.status) && i.condition !== 'needs_repair').reduce((n, i) => n + i.quantity, 0);

/** Compares the next size with what's used now, type by type. The family's own drawer is the guide, not a made-up target. */
export function gaps(items: Item[], size: string): { next: string; rows: { type: string; now: number; next: number }[] } | null {
  const next = SIZES[SIZES.indexOf(size) + 1];
  if (!next || !SIZES.includes(size)) return null;
  const types = [...new Set(items.filter((i) => i.nz_size === size).map((i) => i.type))];
  return { next, rows: types.map((type) => ({ type, now: have(items, type, size), next: have(items, type, next) })).filter((r) => r.next < r.now).sort((a, b) => (b.now - b.next) - (a.now - a.next) || a.type.localeCompare(b.type)) };
}

/** Marked as fitting, but labelled smaller than the child's suggested size. */
export const maybeOutgrown = (items: Item[], size: string) => items.filter((i) => i.nz_size && !isPast(i.status) && i.fit === 'fits_now' && SIZES.indexOf(i.nz_size) < SIZES.indexOf(size));

/** Already owned, same type and size, and the same name or look. */
export function lookalikes(items: Item[], v: Pick<Item, 'name' | 'type' | 'nz_size' | 'colours' | 'pattern'>, self?: string): Item[] {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return items.filter((i) => i.id !== self && !isPast(i.status) && i.type === v.type && i.nz_size === v.nz_size
    && (same(i.name, v.name) || (v.colours.length > 0 && v.colours.some((c) => i.colours.includes(c)) && !!v.pattern && i.pattern === v.pattern))).slice(0, 3);
}
