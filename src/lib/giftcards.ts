import type { GiftCard } from './types';
import { niceDate } from './sizes';

export const SOON = 60;
export const money = (n: number) => `$${Number.isInteger(n) ? n.toLocaleString('en-NZ') : n.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** A card still works on its expiry date. */
export function expiry(c: Pick<GiftCard, 'expires_on'>, today: string): { state: 'none' | 'fine' | 'soon' | 'expired'; text: string } {
  if (!c.expires_on) return { state: 'none', text: 'No expiry date added' };
  const n = days(today, c.expires_on);
  return n < 0 ? { state: 'expired', text: 'Expired' } : n > SOON ? { state: 'fine', text: `Expires ${niceDate(c.expires_on)}` } : { state: 'soon', text: n === 0 ? 'Expires today' : n === 1 ? 'Expires tomorrow' : `Expires in ${n} days` };
}
/** Cards with money left that haven't expired, soonest to expire first. */
export const usable = (cards: GiftCard[], today: string) => cards.filter((c) => !c.archived_at && c.balance > 0 && expiry(c, today).state !== 'expired')
  .sort((a, b) => (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999') || a.shop.localeCompare(b.shop));
export const soon = (cards: GiftCard[], today: string) => usable(cards, today).filter((c) => expiry(c, today).state === 'soon').length;
