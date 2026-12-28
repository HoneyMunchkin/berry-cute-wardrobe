import type { Child, Measurement } from './types';

// Body measurements each size fits up to, from Postie's baby size guide (https://www.postie.co.nz/size-guide/baby).
// Postie's table leaves the 6-12 month size name blank; 0 is the usual NZ name for it.
const GUIDE = [
  { size: '0000000', cm: 42, kg: 2, months: null }, { size: '000000', cm: 44, kg: 2.5, months: null },
  { size: '00000', cm: 50, kg: 3, months: null }, { size: '0000', cm: 54, kg: 4, months: 1 },
  { size: '000', cm: 62, kg: 6, months: 3 }, { size: '00', cm: 68, kg: 8, months: 6 }, { size: '0', cm: 76, kg: 10, months: 12 },
  { size: '1', cm: 84, kg: 12, months: 18 }, { size: '2', cm: 92, kg: 14, months: 24 },
];

export const isoDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const daysBetween = (a: string, b: string) => Math.round((day(b).getTime() - day(a).getTime()) / 864e5);
export const niceDate = (iso: string) => day(iso).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' });

export function monthsBetween(from: string, to: string): number {
  const a = day(from), b = day(to);
  return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Born three or more weeks early: sizing by age counts from the due date until two years. */
export const isPrem = (c: Pick<Child, 'birth_date' | 'due_date'>) => !!c.birth_date && !!c.due_date && daysBetween(c.birth_date, c.due_date) >= 21;

export function ageText(c: Pick<Child, 'birth_date' | 'due_date'>, today = isoDate()): string {
  if (!c.birth_date || c.birth_date > today) {
    const due = c.birth_date ?? c.due_date!;
    const days = daysBetween(today, due);
    return days < 0 ? 'due date passed' : days < 14 ? `due in ${plural(days, 'day')}` : `due in ${plural(Math.round(days / 7), 'week')}`;
  }
  const days = daysBetween(c.birth_date, today), months = monthsBetween(c.birth_date, today);
  if (days < 14) return `${plural(days, 'day')} old`;
  if (months < 3) return plural(Math.floor(days / 7), 'week');
  if (months < 24) return plural(months, 'month');
  const y = Math.floor(months / 12), m = months % 12;
  return m ? `${plural(y, 'year')} ${plural(m, 'month')}` : plural(y, 'year');
}

/** Suggested NZ size. Height and weight win over age; the larger of the two is used. */
export function suggestSize(c: Pick<Child, 'birth_date' | 'due_date'>, m?: Pick<Measurement, 'height_cm' | 'weight_kg'>, today = isoDate()):
  { size: string; by: 'measurements' | 'age' } | null {
  const pick = (test: (g: (typeof GUIDE)[number]) => boolean) => { const i = GUIDE.findIndex(test); return i < 0 ? GUIDE.length : i; };
  let at = -1, by: 'measurements' | 'age' = 'measurements';
  if (m?.height_cm != null) at = pick((g) => m.height_cm! <= g.cm);
  if (m?.weight_kg != null) at = Math.max(at, pick((g) => m.weight_kg! <= g.kg));
  if (at < 0) {
    if (!c.birth_date || c.birth_date > today) return null;
    const from = isPrem(c) && monthsBetween(c.birth_date, today) < 24 ? c.due_date! : c.birth_date;
    if (from > today) return null; // Still before the due date: only measurements can say.
    const months = monthsBetween(from, today);
    at = pick((g) => g.months !== null && months < g.months); by = 'age';
  }
  return at >= GUIDE.length ? null : { size: GUIDE[at].size, by };
}
