-- Table privileges for the server-side role used by the Edge Function admin-users.
-- service_role bypasses row level security, but newer Supabase projects no longer
-- grant it table privileges automatically. It is only used on the server
-- (Edge Functions); its key never goes into the app.

grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Also for tables created later.
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
