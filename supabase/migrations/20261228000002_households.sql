create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

-- True only when the caller passed the authenticator step in this session, the
-- session still exists (logging out removes it) and it is under 30 days old.
create function private.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (
       select 1 from auth.sessions s
       where s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
         and s.user_id = (select auth.uid())
         and s.aal = 'aal2'
         and s.created_at > now() - interval '30 days'
         and (s.not_after is null or s.not_after > now())
     );
$$;

-- The caller's households, or none at all if the session is not fully verified.
create function private.my_households() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.household_id from public.household_members m
  where m.user_id = (select auth.uid()) and private.session_ok();
$$;

revoke all on function private.session_ok()    from public, anon;
revoke all on function private.my_households() from public, anon;
grant execute on function private.session_ok()    to authenticated;
grant execute on function private.my_households() to authenticated;

alter table public.households enable row level security;
alter table public.household_members enable row level security;

create policy households_select on public.households for select to authenticated
  using (id in (select private.my_households()));
create policy household_members_select on public.household_members for select to authenticated
  using (household_id in (select private.my_households()));

-- Read only. Households, membership and roles are managed by SQL, never the app.
grant select on public.households, public.household_members to authenticated;
