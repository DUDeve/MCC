-- Table privileges for signed-in users.
-- Newer Supabase projects no longer grant the API roles access to new tables
-- automatically. Row level security (001_schema.sql) still decides which rows
-- each user may see or change; these grants only open the tables to it.
-- The anon role (not signed in) deliberately gets nothing.

grant usage on schema public to authenticated;

grant select, insert, update, delete on public.documents  to authenticated;
grant select, insert, update, delete on public.lessons    to authenticated;
grant select, insert, update, delete on public.to_entries to authenticated;
grant select, insert, update, delete on public.charts     to authenticated;
grant select                         on public.profiles        to authenticated;
grant select                         on public.content_history to authenticated;
grant select, insert                 on public.activity_log    to authenticated;

grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.app_role(), public.is_member(), public.can_edit(), public.is_admin() to authenticated;
