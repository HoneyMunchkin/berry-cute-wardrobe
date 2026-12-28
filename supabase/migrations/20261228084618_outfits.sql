-- Room temperatures printed on a sleep bag's own label, so ideas follow the maker's guide.
alter table public.items
  add column room_min smallint check (room_min between 0 and 40),
  add column room_max smallint check (room_max between 0 and 40),
  add constraint room_range_only_on_sleep_bags check ((room_min is null and room_max is null) or type = 'sleep_bag'),
  add constraint room_range_in_order check (room_min is null or room_max is null or room_min <= room_max);
grant insert (room_min, room_max), update (room_min, room_max) on public.items to authenticated;

-- Where the weather is for. Two decimals is about a kilometre: a town, not a street.
create table public.settings (
  household_id uuid primary key references public.households (id) on delete cascade,
  place_name text not null check (char_length(btrim(place_name)) between 1 and 80),
  latitude numeric(4,2) not null check (latitude between -90 and 90),
  longitude numeric(5,2) not null check (longitude between -180 and 180),
  updated_at timestamptz not null default now()
);

create table public.outfits (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  child_id uuid not null,
  name text check (char_length(name) <= 60),
  place text not null check (place in ('indoors','outdoors','car','sleep')),
  saved boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, child_id) references public.children (household_id, id) on delete restrict
);
create index outfits_child_idx on public.outfits (household_id, child_id, created_at desc);

create table public.outfit_items (
  household_id uuid not null,
  outfit_id uuid not null,
  item_id uuid not null,
  position smallint not null default 0 check (position between 0 and 15),
  -- Household first, so a clash can never reveal another household's rows.
  primary key (household_id, outfit_id, item_id),
  foreign key (household_id, outfit_id) references public.outfits (household_id, id) on delete restrict,
  foreign key (household_id, item_id) references public.items (household_id, id) on delete restrict
);
create index outfit_items_item_idx on public.outfit_items (household_id, item_id);

create table public.wear_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  outfit_id uuid not null,
  worn_on date not null default current_date check (worn_on between date '2000-01-01' and date '2100-01-01'),
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (household_id, outfit_id) references public.outfits (household_id, id) on delete restrict
);
create index wear_log_day_idx on public.wear_log (household_id, worn_on desc);
create index wear_log_outfit_idx on public.wear_log (household_id, outfit_id);

create trigger settings_touch before update on public.settings for each row execute function private.touch();
create trigger outfits_touch before update on public.outfits for each row execute function private.touch();

alter table public.settings enable row level security;
alter table public.outfits enable row level security;
alter table public.outfit_items enable row level security;
alter table public.wear_log enable row level security;

create policy settings_select on public.settings for select to authenticated
  using (household_id in (select private.my_households()));
create policy settings_insert on public.settings for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy settings_update on public.settings for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

create policy outfits_select on public.outfits for select to authenticated
  using (household_id in (select private.my_households()));
create policy outfits_insert on public.outfits for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy outfits_update on public.outfits for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

create policy outfit_items_select on public.outfit_items for select to authenticated
  using (household_id in (select private.my_households()));
create policy outfit_items_insert on public.outfit_items for insert to authenticated
  with check (household_id in (select private.my_households()));

create policy wear_log_select on public.wear_log for select to authenticated
  using (household_id in (select private.my_households()));
create policy wear_log_insert on public.wear_log for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy wear_log_update on public.wear_log for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

grant select on public.settings, public.outfits, public.outfit_items, public.wear_log to authenticated;
grant insert (household_id, place_name, latitude, longitude), update (place_name, latitude, longitude) on public.settings to authenticated;
grant insert (id, household_id, child_id, name, place, saved), update (name, saved, archived_at) on public.outfits to authenticated;
grant insert (household_id, outfit_id, item_id, position) on public.outfit_items to authenticated;
grant insert (id, household_id, outfit_id, worn_on), update (undone_at) on public.wear_log to authenticated;
