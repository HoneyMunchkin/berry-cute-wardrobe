import { useState, type FormEvent } from 'react';
import { expiry, money, usable } from '../lib/giftcards';
import { niceDate } from '../lib/sizes';
import { useStore } from '../lib/store';
import { db } from '../lib/supabase';
import type { GiftCard } from '../lib/types';
import { DateBox, Field, Sheet, today, Top } from '../ui';

const FAILED = 'That didn’t save. Try again.';
type Change = Partial<Pick<GiftCard, 'balance' | 'archived_at'>>;

function CardForm({ card, done }: { card?: GiftCard; done: (text: string) => Promise<void> }) {
  const { household } = useStore();
  const [shop, setShop] = useState(card?.shop ?? ''), [amount, setAmount] = useState(card ? String(card.amount) : ''), [left, setLeft] = useState(card ? String(card.balance) : '');
  const [giver, setGiver] = useState(card?.giver ?? ''), [expires, setExpires] = useState(card?.expires_on ?? ''), [kept, setKept] = useState(card?.kept_in ?? ''), [note, setNote] = useState(card?.note ?? '');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    const row = { shop: shop.trim(), amount: Number(amount), balance: Number(card ? left : amount), giver: giver.trim() || null, expires_on: expires || null, kept_in: kept.trim() || null, note: note.trim() || null };
    const r = card ? await db.from('gift_cards').update(row).eq('id', card.id) : await db.from('gift_cards').insert({ ...row, household_id: household });
    if (r.error) { setError(FAILED); return setBusy(false); }
    await done(card ? 'Changes saved' : 'Gift card added');
  };
  const cash = { type: 'number', inputMode: 'decimal' as const, step: 0.01, required: true };
  return <form className="form" onSubmit={save}>
    <Field label="Shop"><input required maxLength={60} value={shop} onChange={(e) => setShop(e.target.value)} placeholder="Farmers" /></Field>
    <Field label="How much ($)"><input {...cash} min={0.01} max={99999} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50" /></Field>
    {card && <Field label="Left on it ($)"><input {...cash} min={0} max={Number(amount) || 0} value={left} onChange={(e) => setLeft(e.target.value)} /></Field>}
    <Field label="Who from (optional)"><input maxLength={80} value={giver} onChange={(e) => setGiver(e.target.value)} placeholder="Nana" /></Field>
    <DateBox label="Expiry date" value={expires} onChange={setExpires} />
    <Field label="Where it’s kept (optional)"><input maxLength={80} value={kept} onChange={(e) => setKept(e.target.value)} placeholder="Email, wallet or drawer" /></Field>
    <Field label="Note (optional)" hint="Leave out the card number and PIN. Anyone who has them can spend the card."><input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="In store only" /></Field>
    {error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Saving…' : card ? 'Save changes' : 'Save gift card'}</button></form>;
}

function Spend({ card, done }: { card: GiftCard; done: (spent: number) => Promise<boolean> }) {
  const [spent, setSpent] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const go = async (n: number) => { setBusy(true); setError(''); if (!await done(n)) { setError(FAILED); setBusy(false); } };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); void go(Number(spent)); }}>
    <p>{money(card.balance)} left on this card.</p>
    <Field label="How much did you spend? ($)"><input type="number" inputMode="decimal" step={0.01} min={0.01} max={card.balance} required value={spent} onChange={(e) => setSpent(e.target.value)} /></Field>
    {error && <p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>Save</button><button type="button" className="outline" disabled={busy} onClick={() => go(card.balance)}>Used all of it</button></form>;
}

export function GiftCards() {
  const { giftCards, reload, say } = useStore();
  const [open, setOpen] = useState<{ on: 'add' | 'edit' | 'spend'; card?: GiftCard } | null>(null), close = () => setOpen(null);
  const cards = giftCards.filter((c) => !c.archived_at), live = usable(cards, today()), rest = cards.filter((c) => !live.includes(c));
  const finish = async (text: string) => { await reload(); close(); say({ text }); };
  const set = async (c: GiftCard, v: Change, text: string, back: Change) => {
    const { error } = await db.from('gift_cards').update(v).eq('id', c.id); if (error) return false;
    await reload(); close();
    say({ text, undo: async () => { const r = await db.from('gift_cards').update(back).eq('id', c.id); await reload(); say(r.error ? { text: FAILED } : null); } });
    return true;
  };
  const spend = (c: GiftCard) => (n: number) => { const left = Math.max(0, Math.round((c.balance - n) * 100) / 100); return set(c, { balance: left }, left ? `${money(left)} left at ${c.shop}` : `${c.shop} card used up`, { balance: c.balance }); };
  const Card = ({ c }: { c: GiftCard }) => {
    const when = expiry(c, today()), about = [c.giver && `From ${c.giver}`, c.kept_in && `Kept in: ${c.kept_in}`].filter(Boolean);
    return <li className="card gift"><div className="gift-top"><h3>{c.shop}</h3><b>{money(c.balance)}</b></div>
      {c.balance < c.amount && <p>{c.balance ? `Was ${money(c.amount)}` : `Used up. It was ${money(c.amount)}`}</p>}
      {c.balance > 0 && <p>{when.state === 'soon' || when.state === 'expired' ? <span className="pill">{when.text}</span> : when.text}{c.expires_on && when.state !== 'fine' && ` ${niceDate(c.expires_on)}`}</p>}
      {about.map((t) => <p key={t as string}>{t}</p>)}{c.note && <p>{c.note}</p>}
      <div className="gift-acts">{live.includes(c) && <button className="outline" aria-label={`Spend from ${c.shop}`} onClick={() => setOpen({ on: 'spend', card: c })}>Spend</button>}<button className="outline" aria-label={`Edit ${c.shop}`} onClick={() => setOpen({ on: 'edit', card: c })}>Edit</button></div></li>;
  };
  return <><Top title="Gift cards" /><main>
    {live.length > 0 ? <p className="total"><b>{money(live.reduce((n, c) => n + c.balance, 0))}</b> to spend on {live.length} {live.length === 1 ? 'card' : 'cards'}</p>
      : <section className="card empty"><h2>No gift cards to spend</h2><p>Add one, and it’s listed here with the soonest to expire first.</p></section>}
    <button className="primary" onClick={() => setOpen({ on: 'add' })}>Add a gift card</button>
    {live.length > 0 && <ul className="gifts">{live.map((c) => <Card key={c.id} c={c} />)}</ul>}
    {rest.length > 0 && <details><summary>Used up or expired ({rest.length})</summary><ul className="gifts">{rest.map((c) => <Card key={c.id} c={c} />)}</ul></details>}
    <Sheet title={open?.on === 'add' ? 'Add a gift card' : open?.card?.shop ?? ''} open={!!open} onClose={close}>
      {open?.on === 'spend' ? <Spend card={open.card!} done={spend(open.card!)} /> : open && <><CardForm card={open.card} done={finish} />
        {open.card && <button className="quiet" onClick={async () => { if (!await set(open.card!, { archived_at: new Date().toISOString() }, 'Gift card removed', { archived_at: null })) say({ text: FAILED }); }}>Remove this card</button>}</>}
    </Sheet></main></>;
}
