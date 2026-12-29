import { expect, it, vi } from 'vitest';
vi.mock('../../src/lib/supabase', () => ({ db: {}, BUCKET: 'wardrobe' }));
import { cell, lock, unlock, type Contents } from '../../src/lib/backup';
import { gaps, lookalikes, maybeOutgrown } from '../../src/lib/planning';
import { expiry, money, usable } from '../../src/lib/giftcards';
import { sorted } from '../../src/lib/sort';
import type { Item } from '../../src/lib/types';

const thing = (name: string, type: string, nz_size: string, more: Partial<Item> = {}) => ({ id: name, name, type, nz_size, status: 'in_use', fit: 'fits_now', condition: 'good', quantity: 1, colours: [], pattern: null, ...more }) as unknown as Item;
it('compares the next size with what is used now', () => {
  const items = [thing('a', 'bodysuit', '000', { quantity: 5 }), thing('b', 'bodysuit', '00', { quantity: 2 }), thing('c', 'hat', '000'), thing('d', 'hat', '00'), thing('e', 'top', '000', { quantity: 3 }), thing('f', 'top', '00', { quantity: 9, status: 'donated' })];
  expect(gaps(items, '000')).toEqual({ next: '00', rows: [{ type: 'bodysuit', now: 5, next: 2 }, { type: 'top', now: 3, next: 0 }] });
  expect(gaps(items, '16')).toBeNull(); expect(maybeOutgrown(items, '00').map((i) => i.id)).toEqual(['a', 'c', 'e']);
});
it('spots likely duplicates, but not across sizes or past items', () => {
  const v = { name: 'Rose hat ', type: 'hat', nz_size: '00', colours: ['pink'], pattern: 'floral' };
  const items = [thing('rose hat', 'hat', '00'), thing('Other', 'hat', '00', { colours: ['pink'], pattern: 'floral' }), thing('Rose hat', 'hat', '0'), thing('rose  hat', 'hat', '00', { status: 'sold' }), thing('Plain', 'hat', '00', { colours: ['pink'] })];
  expect(lookalikes(items, v).map((i) => i.name)).toEqual(['rose hat', 'Other']); expect(lookalikes(items, v, 'rose hat').map((i) => i.name)).toEqual(['Other']);
});
it('keeps spreadsheet formulas as text', () => { expect(cell('=1+1')).toBe("'=1+1"); expect(cell('@x, "y"')).toBe(`"'@x, ""y"""`); expect(cell(null)).toBe(''); expect(cell('Hat')).toBe('Hat'); });
it('locks a backup so only the right password and an undamaged file open it', async () => {
  const c = { version: 1, made_at: '', tables: { items: [{ name: 'Secret hat' }] }, photos: [{ path: 'h/a.jpg', size: 3 }, { path: 'h/b.jpg', size: 2 }] } as unknown as Contents;
  const f = await lock(c, [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])], 'right words here'), bytes = new Uint8Array(await f.arrayBuffer());
  expect(Buffer.from(bytes).includes('Secret')).toBe(false);
  const u = await unlock(f, 'right words here'); expect(u.contents).toEqual(c); expect([...u.photos.get('h/b.jpg')!]).toEqual([4, 5]);
  await expect(unlock(f, 'wrong')).rejects.toThrow('wrong_password'); bytes[60] ^= 1; await expect(unlock(new Blob([bytes]), 'right words here')).rejects.toThrow('wrong_password');
  await expect(unlock(new Blob(['x'.repeat(99)]), 'x')).rejects.toThrow('not_backup');
});
it('sorts by date added, name, and size from youngest up', () => {
  const at = (name: string, nz_size: string | null, day: number) => thing(name, 'top', nz_size as string, { created_at: `2026-12-0${day}T00:00:00Z` }), order = (by: Parameters<typeof sorted>[1]) => sorted([at('banana', '1', 1), at('Apple', '0000', 3), at('cherry', null, 4), at('Top 10', '00000', 5), at('Top 2', '1', 2)], by).map((i) => i.name);
  expect(order('newest')).toEqual(['Top 10', 'cherry', 'Apple', 'Top 2', 'banana']); expect(order('oldest')).toEqual(['banana', 'Top 2', 'Apple', 'cherry', 'Top 10']);
  expect(order('name')).toEqual(['Apple', 'banana', 'cherry', 'Top 2', 'Top 10']); expect(order('age')).toEqual(['Top 10', 'Apple', 'banana', 'Top 2', 'cherry']);
});
it('lists gift cards with the soonest to expire first, and leaves out used and expired ones', () => {
  const card = (shop: string, balance: number, expires_on: string | null) => ({ id: shop, shop, amount: 50, balance, expires_on, giver: null, kept_in: null, note: null, archived_at: null });
  expect(usable([card('none', 5, null), card('late', 5, '2028-01-01'), card('soon', 5, '2026-12-30'), card('used', 0, null), card('gone', 5, '2026-12-28'), card('today', 5, '2026-12-29')], '2026-12-29').map((c) => c.shop)).toEqual(['today', 'soon', 'late', 'none']);
  const on = (d: string) => expiry({ expires_on: d }, '2026-12-29').text; expect(on('2026-12-28')).toBe('Expired'); expect(on('2026-12-29')).toBe('Expires today'); expect(on('2026-12-30')).toBe('Expires tomorrow'); expect(on('2027-02-27')).toBe('Expires in 60 days'); expect(on('2027-02-28')).toMatch(/^Expires 28 Feb/);
  expect([money(50), money(12.5), money(1200)]).toEqual(['$50', '$12.50', '$1,200']);
});
