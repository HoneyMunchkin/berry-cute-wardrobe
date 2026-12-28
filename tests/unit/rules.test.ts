import { describe, expect, it } from 'vitest';
import * as O from '../../src/lib/options';
import { matches, NO_FILTERS } from '../../src/lib/filter';
import { ageText, suggestSize } from '../../src/lib/sizes';
import type { Item } from '../../src/lib/types';
import * as V from '../../supabase/functions/describe-item/validate';

const baby = (birth_date: string | null, due_date: string | null = null) => ({ birth_date, due_date });
describe('ages and sizes', () => {
  it('reads naturally', () => {
    expect(ageText(baby('2026-12-20'), '2026-12-28')).toBe('8 days old');
    expect(ageText(baby('2026-11-20'), '2026-12-28')).toBe('5 weeks');
    expect(ageText(baby('2026-08-20'), '2026-12-28')).toBe('4 months');
    expect(ageText(baby('2024-11-28'), '2026-12-28')).toBe('2 years 1 month');
    expect(ageText(baby(null, '2027-02-01'), '2026-12-28')).toBe('due in 5 weeks');
  });
  it('prefers height and weight over age, and takes the larger', () => {
    expect(suggestSize(baby('2026-08-20'), undefined, '2026-12-28')).toEqual({ size: '00', by: 'age' });
    expect(suggestSize(baby('2026-08-20'), { height_cm: 61, weight_kg: 5.8 }, '2026-12-28')).toEqual({ size: '000', by: 'measurements' });
    expect(suggestSize(baby('2026-08-20'), { height_cm: 61, weight_kg: 7 }, '2026-12-28')).toEqual({ size: '00', by: 'measurements' });
  });
  it('allows for a baby born early', () => {
    expect(suggestSize(baby('2026-08-20', '2026-10-20'), undefined, '2026-12-28')).toEqual({ size: '000', by: 'age' });
    expect(suggestSize(baby('2026-12-01', '2027-01-20'), undefined, '2026-12-28')).toBeNull();
    expect(suggestSize(baby('2026-12-01', '2027-01-20'), { height_cm: 43, weight_kg: 2.2 }, '2026-12-28')?.size).toBe('000000');
  });
});
describe('choices', () => {
  it('match between the app and the AI function', () => {
    expect(V.TYPES).toEqual(Object.keys(O.TYPE)); expect(V.COLOURS).toEqual(Object.keys(O.COLOUR)); expect(V.PATTERNS).toEqual(Object.keys(O.PATTERN));
    expect(V.WARMTHS).toEqual(Object.keys(O.WARMTH)); expect(V.LAYERS).toEqual(Object.keys(O.LAYER)); expect(V.SEASONS).toEqual(Object.keys(O.SEASON)); expect(V.NZ_SIZES).toEqual(O.SIZES);
  });
  it('AI size and fabric are kept only from a readable label', () => {
    const raw = { name: 'Romper', label_size: '000', fabric: 'Cotton', brand: 'X' };
    expect(V.cleanDraft({ ...raw, label_readable: false })).toMatchObject({ nz_size: null, label_size: null, fabric: null, brand: null });
    expect(V.cleanDraft({ ...raw, label_readable: true })).toMatchObject({ nz_size: '000', label_size: '000', fabric: 'Cotton', brand: 'X' });
    expect(V.cleanDraft({ ...raw, label_readable: true, label_size: '0-3 months' })).toMatchObject({ nz_size: null, label_size: '0-3 months' });
  });
  it('search and filters work together', () => {
    const i = { name: 'Gingham sunhat', type: 'hat', nz_size: '000', seasons: ['summer'], colours: ['pink'], occasions: [], status: 'in_use', favourite: true, storage_location: 'Top drawer' } as unknown as Item;
    expect(matches(i, { ...NO_FILTERS, q: 'pink drawer' })).toBe(true); expect(matches(i, { ...NO_FILTERS, q: 'pink socks' })).toBe(false);
    expect(matches(i, { ...NO_FILTERS, size: ['000', '00'], seasons: ['summer'], marks: ['favourite'] })).toBe(true); expect(matches(i, { ...NO_FILTERS, fit: ['fits_now'] })).toBe(false);
  });
});
