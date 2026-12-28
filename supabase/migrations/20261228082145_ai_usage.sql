-- One row per AI photo description, so each person's use can be limited. Holds no photos or text.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index ai_usage_user_idx on public.ai_usage (user_id, created_at desc);
create index ai_usage_household_idx on public.ai_usage (household_id);

create function private.limit_ai_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := (select auth.uid());
  new.created_at := now();
  -- One at a time per person, so parallel calls cannot slip past the count.
  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || new.user_id::text, 0));
  if (select count(*) from public.ai_usage u where u.user_id = new.user_id and u.created_at > now() - interval '1 minute') >= 6
  or (select count(*) from public.ai_usage u where u.user_id = new.user_id and u.created_at > now() - interval '1 day') >= 100 then
    raise exception 'ai_rate_limited' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.limit_ai_usage() from public, anon, authenticated;

create trigger ai_usage_limit before insert on public.ai_usage for each row execute function private.limit_ai_usage();

alter table public.ai_usage enable row level security;
create policy ai_usage_insert on public.ai_usage for insert to authenticated
  with check (household_id in (select private.my_households()) and user_id = (select auth.uid()));
-- Insert only: the app can use up its own allowance but cannot read, change or reset it.
grant insert (household_id) on public.ai_usage to authenticated;
