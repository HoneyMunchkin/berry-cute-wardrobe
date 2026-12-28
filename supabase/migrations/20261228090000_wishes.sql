-- Things to buy or ask for.
create table public.wishes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  child_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  type text check (type in ('bodysuit','singlet','top','bottoms','dress','onesie','sleepwear','sleep_bag','outerwear',
    'swimwear','socks','shoes','hat','bib','mittens','accessory')),
  nz_size text check (nz_size in ('0000000','000000','00000','0000','000','00','0','1','2','3','4','5','6','7','8','9','10','12','14','16')),
  note text check (char_length(note) <= 200),
  got_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (household_id, child_id) references public.children (household_id, id) on delete restrict
);
create index wishes_child_idx on public.wishes (household_id, child_id);
create trigger wishes_touch before update on public.wishes for each row execute function private.touch();

alter table public.wishes enable row level security;
create policy wishes_select on public.wishes for select to authenticated
  using (household_id in (select private.my_households()));
create policy wishes_insert on public.wishes for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy wishes_update on public.wishes for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

grant select on public.wishes to authenticated;
grant insert (household_id, child_id, name, type, nz_size, note), update (name, type, nz_size, note, got_at, archived_at) on public.wishes to authenticated;

-- Lets a restore choose its own ids, so an interrupted restore can be run again without doubling anything up.
grant insert (id) on public.wishes, public.children, public.measurements to authenticated;
