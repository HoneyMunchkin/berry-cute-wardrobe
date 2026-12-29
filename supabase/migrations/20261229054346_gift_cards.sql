-- Gift cards the family has been given. Card numbers and PINs are never asked for, because they can be spent like cash.
create table public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  shop text not null check (char_length(btrim(shop)) between 1 and 60),
  amount numeric(8,2) not null check (amount > 0 and amount <= 99999),
  balance numeric(8,2) not null check (balance >= 0),
  giver text check (char_length(giver) <= 80),
  expires_on date check (expires_on between '2000-01-01' and '2100-12-31'),
  kept_in text check (char_length(kept_in) <= 80),
  note text check (char_length(note) <= 200),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gift_cards_not_more_than_amount check (balance <= amount)
);
create index gift_cards_household_idx on public.gift_cards (household_id);
create trigger gift_cards_touch before update on public.gift_cards for each row execute function private.touch();

alter table public.gift_cards enable row level security;
create policy gift_cards_select on public.gift_cards for select to authenticated
  using (household_id in (select private.my_households()));
create policy gift_cards_insert on public.gift_cards for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy gift_cards_update on public.gift_cards for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

grant select on public.gift_cards to authenticated;
grant insert (id, household_id, shop, amount, balance, giver, expires_on, kept_in, note),
  update (shop, amount, balance, giver, expires_on, kept_in, note, archived_at) on public.gift_cards to authenticated;
