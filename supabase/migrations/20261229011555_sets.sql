-- Clothes that belong together. Each piece stays its own item; the set holds the shared name and photos.
create table public.sets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  photos text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Up to three random file names, all inside this household's own folder.
  constraint sets_photos check (cardinality(photos) <= 3 and coalesce(array_ndims(photos), 1) = 1 and array_position(photos, null) is null
    and array_to_string(photos, ',') ~ ('^(' || household_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)(,|$))*$')),
  unique (household_id, id)
);
create trigger sets_touch before update on public.sets for each row execute function private.touch();

alter table public.items add column set_id uuid,
  add constraint items_set_fkey foreign key (household_id, set_id) references public.sets (household_id, id) on delete restrict;
create index items_set_idx on public.items (household_id, set_id);

alter table public.sets enable row level security;
create policy sets_select on public.sets for select to authenticated
  using (household_id in (select private.my_households()));
create policy sets_insert on public.sets for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy sets_update on public.sets for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

grant select on public.sets to authenticated;
grant insert (id, household_id, name, photos), update (name, photos) on public.sets to authenticated;
grant insert (set_id), update (set_id) on public.items to authenticated;
