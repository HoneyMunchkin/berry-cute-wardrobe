-- Run once in the Supabase SQL editor, after creating both logins under Authentication > Users.
-- Type the two emails in the editor only. Never save them in this file.
do $$
declare
  first_email  text := 'FIRST EMAIL HERE';
  second_email text := 'SECOND EMAIL HERE';
  home uuid;
begin
  if (select count(*) from auth.users where email in (lower(first_email), lower(second_email))) <> 2 then
    raise exception 'Could not find both logins. Check the two emails.';
  end if;
  if exists (select 1 from public.household_members) then
    raise exception 'A household already exists, so nothing was changed.';
  end if;
  insert into public.households (name) values ('Our home') returning id into home;
  insert into public.household_members (household_id, user_id, role)
  select home, id, case when email = lower(first_email) then 'owner' else 'member' end
  from auth.users where email in (lower(first_email), lower(second_email));
end $$;
