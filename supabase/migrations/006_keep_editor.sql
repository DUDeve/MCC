-- Keep "last edited by" when content is changed by SQL scripts.
-- Before: every update set updated_by = auth.uid(), which is null in the SQL
-- editor. A script (e.g. changing the order of tabs) then made an edited
-- document look unedited, and a later content update could overwrite it.
create or replace function public.touch_updated()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.updated_by := auth.uid();
  else
    new.updated_by := coalesce(auth.uid(), old.updated_by);
  end if;
  return new;
end $$;
