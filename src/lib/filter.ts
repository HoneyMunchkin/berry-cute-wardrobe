import * as O from './options';
import type { Item } from './types';

export type Filters = { q: string; size: string[]; type: string[]; status: string[]; fit: string[]; warmth: string[]; layer: string[]; seasons: string[];
  colours: string[]; pattern: string[]; occasions: string[]; condition: string[]; source: string[]; marks: string[] };
export const NO_FILTERS: Filters = { q: '', size: [], type: [], status: [], fit: [], warmth: [], layer: [], seasons: [], colours: [], pattern: [], occasions: [],
  condition: [], source: [], marks: [] };
export const MARKS = { favourite: 'Favourite', keepsake: 'Keepsake', has_cords: 'Cords or ties', no_size: 'No size yet' };

const words = (i: Item) => [i.name, i.description, i.nz_size && `size ${i.nz_size}`, i.label_size, i.brand, i.fabric, i.storage_location, i.giver, i.status_note,
  O.TYPE[i.type], O.STATUS[i.status], i.layer && O.LAYER[i.layer], i.warmth && O.WARMTH[i.warmth], i.pattern && O.PATTERN[i.pattern], i.fit && O.FIT[i.fit],
  i.condition && O.CONDITION[i.condition], i.source && O.SOURCE[i.source], ...i.seasons.map((s) => O.SEASON[s]), ...i.colours.map((c) => O.COLOUR[c]),
  ...i.occasions.map((o) => O.OCCASION[o])].filter(Boolean).join(' ').toLowerCase();

export function matches(i: Item, f: Filters): boolean {
  const one = (want: string[], have: string | null) => !want.length || (have !== null && want.includes(have));
  const any = (want: string[], have: string[]) => !want.length || want.some((w) => have.includes(w));
  const text = words(i);
  return f.q.toLowerCase().split(/\s+/).every((w) => text.includes(w))
    && one(f.size, i.nz_size) && one(f.type, i.type) && one(f.status, i.status) && one(f.fit, i.fit) && one(f.warmth, i.warmth) && one(f.layer, i.layer)
    && any(f.seasons, i.seasons) && any(f.colours, i.colours) && one(f.pattern, i.pattern) && any(f.occasions, i.occasions) && one(f.condition, i.condition)
    && one(f.source, i.source) && f.marks.every((m) => (m === 'no_size' ? !i.nz_size && i.type !== 'blanket' && !O.isGear(i) : i[m as 'favourite']));
}
export const countFilters = (f: Filters) => Object.values(f).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
