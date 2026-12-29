import { SIZES } from './options';
import type { Item } from './types';

export const SORTS = { newest: 'Newest first', oldest: 'Oldest first', name: 'A to Z', age: 'Age, youngest first' };
export type Sort = keyof typeof SORTS;
export const isSort = (x: string | null): x is Sort => !!x && x in SORTS;

const added = (a: Item, b: Item) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
const name = (a: Item, b: Item) => a.name.localeCompare(b.name, 'en-NZ', { sensitivity: 'base', numeric: true });
// NZ sizes run youngest to oldest. Anything without a size goes last.
const age = (i: Item) => { const n = SIZES.indexOf(i.nz_size ?? ''); return n < 0 ? SIZES.length : n; };

export function sorted(items: Item[], by: Sort): Item[] {
  const how = { newest: (a: Item, b: Item) => added(b, a), oldest: added, name: (a: Item, b: Item) => name(a, b) || added(b, a), age: (a: Item, b: Item) => age(a) - age(b) || name(a, b) || added(b, a) }[by];
  return [...items].sort(how);
}
