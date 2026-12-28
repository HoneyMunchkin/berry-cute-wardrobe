-- Start from nothing: logged-out visitors and normal logins get no access to
-- anything in "public" unless a later migration grants it by name.
revoke all on all tables    in schema public from anon, authenticated, public;
revoke all on all sequences in schema public from anon, authenticated, public;
revoke all on all functions in schema public from anon, authenticated, public;
revoke create on schema public from anon, authenticated, public;

-- The same for anything created later. Function EXECUTE for PUBLIC is a global
-- default, so it has to be revoked without "in schema".
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- Helper functions live here. This schema is never listed under the Data API's
-- exposed schemas, so none of them can be called from the browser.
create schema private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
