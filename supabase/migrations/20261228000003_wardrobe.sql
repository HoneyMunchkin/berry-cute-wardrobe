create table public.children (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 40),
  birth_date date check (birth_date between date '2000-01-01' and date '2100-01-01'),
  due_date date check (due_date between date '2000-01-01' and date '2100-01-01'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint children_has_a_date check (birth_date is not null or due_date is not null),
  unique (household_id, id)
);

create table public.measurements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  child_id uuid not null,
  measured_on date not null default current_date,
  height_cm numeric(4,1) check (height_cm between 20 and 200),
  weight_kg numeric(5,2) check (weight_kg between 0.3 and 120),
  head_cm numeric(4,1) check (head_cm between 15 and 70),
  created_at timestamptz not null default now(),
  constraint measurements_not_empty check (num_nonnulls(height_cm, weight_kg, head_cm) > 0),
  -- The pair keeps a measurement in the same household as its child.
  foreign key (household_id, child_id) references public.children (household_id, id) on delete restrict
);
create index measurements_child_idx on public.measurements (household_id, child_id, measured_on desc);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  child_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text check (char_length(description) <= 400),
  nz_size text check (nz_size in ('0000000','000000','00000','0000','000','00','0',
    '1','2','3','4','5','6','7','8','9','10','12','14','16')),
  label_size text check (char_length(label_size) <= 30),
  type text not null check (type in ('bodysuit','singlet','top','bottoms','dress','onesie',
    'sleepwear','sleep_bag','outerwear','swimwear','socks','shoes','hat','bib','mittens','accessory')),
  layer text check (layer in ('base','middle','outer')),
  warmth text check (warmth in ('light','medium','warm')),
  tog numeric(3,1) check (tog between 0 and 5),
  seasons text[] not null default '{}' check (seasons <@ array['summer','autumn','winter','spring']),
  colours text[] not null default '{}' check (colours <@ array['white','cream','grey','black','brown',
    'pink','red','orange','yellow','green','blue','purple','multi']),
  pattern text check (pattern in ('plain','stripes','spots','gingham','floral','animals','fruit','print','other')),
  fabric text check (char_length(fabric) <= 80),
  occasions text[] not null default '{}' check (occasions <@ array['everyday','sleep','outing','special','daycare']),
  fit text check (fit in ('too_big','fits_now','nearly_outgrown','outgrown')),
  condition text check (condition in ('new','good','worn','stained','needs_repair')),
  source text check (source in ('bought','gift','hand_me_down','handmade')),
  giver text check (char_length(giver) <= 80),
  cost numeric(8,2) check (cost between 0 and 99999),
  storage_location text check (char_length(storage_location) <= 80),
  brand text check (char_length(brand) <= 60),
  quantity smallint not null default 1 check (quantity between 1 and 99),
  favourite boolean not null default false,
  keepsake boolean not null default false,
  has_cords boolean not null default false,
  is_bulky boolean not null default false,
  status text not null default 'in_use' check (status in ('in_use','stored','in_wash','lent_out',
    'given_away','donated','sold','thrown_away','lost')),
  status_date date not null default current_date,
  status_note text check (char_length(status_note) <= 200),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tog_only_on_sleep_bags check (tog is null or type = 'sleep_bag'),
  unique (household_id, id),
  foreign key (household_id, child_id) references public.children (household_id, id) on delete restrict
);
create index items_household_idx on public.items (household_id, status);
create index items_child_idx on public.items (household_id, child_id);
create index items_created_by_idx on public.items (created_by);

create table public.item_photos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  item_id uuid not null,
  path text not null unique,
  position smallint not null default 0 check (position between 0 and 9),
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  -- Random file name, inside this household's own folder.
  constraint item_photos_path check (
    path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and split_part(path, '/', 1) = household_id::text),
  foreign key (household_id, item_id) references public.items (household_id, id) on delete restrict
);
create index item_photos_item_idx on public.item_photos (household_id, item_id, position);

-- Activity log. Only the trigger below writes to it.
create table public.item_events (
  id bigint generated always as identity primary key,
  household_id uuid not null,
  item_id uuid not null,
  kind text not null check (kind in ('added','status','archived','restored')),
  from_status text,
  to_status text,
  event_date date not null default current_date,
  note text,
  actor uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (household_id, item_id) references public.items (household_id, id) on delete restrict
);
create index item_events_item_idx on public.item_events (household_id, item_id, id desc);
create index item_events_actor_idx on public.item_events (actor);

create function private.touch() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function private.stamp_item() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.created_by := (select auth.uid());
  return new;
end $$;

create function private.log_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.item_events (household_id, item_id, kind, to_status, event_date, note, actor)
    values (new.household_id, new.id, 'added', new.status, new.status_date, new.status_note, (select auth.uid()));
    return null;
  end if;
  if (new.status, new.status_date, new.status_note) is distinct from (old.status, old.status_date, old.status_note) then
    insert into public.item_events (household_id, item_id, kind, from_status, to_status, event_date, note, actor)
    values (new.household_id, new.id, 'status', old.status, new.status, new.status_date, new.status_note, (select auth.uid()));
  end if;
  if (new.archived_at is null) <> (old.archived_at is null) then
    insert into public.item_events (household_id, item_id, kind, actor)
    values (new.household_id, new.id, case when new.archived_at is null then 'restored' else 'archived' end, (select auth.uid()));
  end if;
  return null;
end $$;

revoke all on function private.touch(), private.stamp_item(), private.log_item() from public, anon, authenticated;

create trigger children_touch before update on public.children for each row execute function private.touch();
create trigger items_touch before update on public.items for each row execute function private.touch();
create trigger items_stamp before insert on public.items for each row execute function private.stamp_item();
create trigger items_log after insert or update on public.items for each row execute function private.log_item();

alter table public.children     enable row level security;
alter table public.measurements enable row level security;
alter table public.items        enable row level security;
alter table public.item_photos  enable row level security;
alter table public.item_events  enable row level security;

create policy children_select on public.children for select to authenticated
  using (household_id in (select private.my_households()));
create policy children_insert on public.children for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy children_update on public.children for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

create policy measurements_select on public.measurements for select to authenticated
  using (household_id in (select private.my_households()));
create policy measurements_insert on public.measurements for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy measurements_update on public.measurements for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

create policy items_select on public.items for select to authenticated
  using (household_id in (select private.my_households()));
create policy items_insert on public.items for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy items_update on public.items for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

create policy item_photos_select on public.item_photos for select to authenticated
  using (household_id in (select private.my_households()));
create policy item_photos_insert on public.item_photos for insert to authenticated
  with check (household_id in (select private.my_households()));
create policy item_photos_update on public.item_photos for update to authenticated
  using (household_id in (select private.my_households()))
  with check (household_id in (select private.my_households()));

create policy item_events_select on public.item_events for select to authenticated
  using (household_id in (select private.my_households()));

-- No DELETE is granted anywhere, and household_id can be set once but never changed.
grant select on public.children, public.measurements, public.items, public.item_photos, public.item_events to authenticated;

grant insert (household_id, nickname, birth_date, due_date),
      update (nickname, birth_date, due_date, archived_at) on public.children to authenticated;

grant insert (household_id, child_id, measured_on, height_cm, weight_kg, head_cm),
      update (measured_on, height_cm, weight_kg, head_cm) on public.measurements to authenticated;

grant insert (id, household_id, child_id, name, description, nz_size, label_size, type, layer, warmth, tog, seasons,
        colours, pattern, fabric, occasions, fit, condition, source, giver, cost, storage_location, brand, quantity,
        favourite, keepsake, has_cords, is_bulky, status, status_date, status_note),
      update (child_id, name, description, nz_size, label_size, type, layer, warmth, tog, seasons,
        colours, pattern, fabric, occasions, fit, condition, source, giver, cost, storage_location, brand, quantity,
        favourite, keepsake, has_cords, is_bulky, status, status_date, status_note, archived_at)
  on public.items to authenticated;

grant insert (household_id, item_id, path, position),
      update (position, hidden_at) on public.item_photos to authenticated;
