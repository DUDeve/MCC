-- MCC Training Companion – database schema
-- Run once in the Supabase SQL editor (or with `supabase db push`).
-- Roles: 'read' (students), 'edit' (instructors), 'admin' (full access).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiles and roles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  full_name    text not null default '',
  role         text not null default 'read' check (role in ('read', 'edit', 'admin')),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);

-- Every new auth user (invite, dashboard, admin function) gets a profile with role 'read'.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role helpers. A deactivated user has no role and therefore no access.
create or replace function public.app_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_member()
returns boolean language sql stable as $$ select public.app_role() is not null $$;

create or replace function public.can_edit()
returns boolean language sql stable as $$ select coalesce(public.app_role() in ('edit', 'admin'), false) $$;

create or replace function public.is_admin()
returns boolean language sql stable as $$ select coalesce(public.app_role() = 'admin', false) $$;

alter table public.profiles enable row level security;

create policy "profiles: read own or admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
-- No direct updates: role/active changes go through the admin functions below.

create or replace function public.set_my_name(new_name text)
returns void language sql security definer set search_path = public as $$
  update public.profiles set full_name = left(trim(new_name), 120) where id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Content: checklists, abnormals, procedures, limitations
-- body holds the structured content (checklist items or procedure blocks).
-- ---------------------------------------------------------------------------
create table public.documents (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('checklist', 'abnormal', 'procedure', 'limitation')),
  slug       text not null,
  title      text not null,
  subtitle   text not null default '',
  section    text not null default '',
  sort       int  not null default 0,
  meta       jsonb not null default '{}'::jsonb,
  body       jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  unique (kind, slug)
);

create table public.lessons (
  id         text primary key,
  title      text not null,
  sort       int  not null default 0,
  scenario   jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

create or replace function public.touch_updated()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

create trigger documents_touch before insert or update on public.documents
  for each row execute function public.touch_updated();
create trigger lessons_touch before insert or update on public.lessons
  for each row execute function public.touch_updated();

alter table public.documents enable row level security;
alter table public.lessons   enable row level security;

create policy "documents: members read" on public.documents for select to authenticated using (public.is_member());
create policy "documents: editors insert" on public.documents for insert to authenticated with check (public.can_edit());
create policy "documents: editors update" on public.documents for update to authenticated using (public.can_edit()) with check (public.can_edit());
create policy "documents: editors delete" on public.documents for delete to authenticated using (public.can_edit());

create policy "lessons: members read" on public.lessons for select to authenticated using (public.is_member());
create policy "lessons: editors insert" on public.lessons for insert to authenticated with check (public.can_edit());
create policy "lessons: editors update" on public.lessons for update to authenticated using (public.can_edit()) with check (public.can_edit());
create policy "lessons: editors delete" on public.lessons for delete to authenticated using (public.can_edit());

-- ---------------------------------------------------------------------------
-- Content history: every insert/update/delete on documents and lessons
-- ---------------------------------------------------------------------------
create table public.content_history (
  id         bigint generated always as identity primary key,
  table_name text not null,
  row_id     text not null,
  label      text not null default '',
  action     text not null check (action in ('insert', 'update', 'delete')),
  before     jsonb,
  after      jsonb,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index content_history_changed_at on public.content_history (changed_at desc);

create or replace function public.log_content_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.content_history (table_name, row_id, label, action, before, after, changed_by)
  values (
    tg_table_name,
    rec ->> 'id',
    coalesce(rec ->> 'title', ''),
    lower(tg_op),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    auth.uid()
  );
  return null;
end $$;

create trigger documents_history after insert or update or delete on public.documents
  for each row execute function public.log_content_change();
create trigger lessons_history after insert or update or delete on public.lessons
  for each row execute function public.log_content_change();

alter table public.content_history enable row level security;
create policy "history: editors read" on public.content_history for select to authenticated using (public.can_edit());

-- ---------------------------------------------------------------------------
-- Students' own take-off data sheets (one per user and lesson, not checked)
-- ---------------------------------------------------------------------------
create table public.to_entries (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  lesson_id  text not null references public.lessons (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table public.to_entries enable row level security;
create policy "to_entries: own rows" on public.to_entries for all to authenticated
  using (user_id = auth.uid() and public.is_member())
  with check (user_id = auth.uid() and public.is_member());

-- ---------------------------------------------------------------------------
-- Charts: files in the private storage bucket 'charts', listed per lesson
-- ---------------------------------------------------------------------------
create table public.charts (
  id           uuid primary key default gen_random_uuid(),
  lesson_id    text not null references public.lessons (id) on delete cascade,
  name         text not null,
  storage_path text not null unique,
  mime         text not null default '',
  size_bytes   bigint not null default 0,
  sort         int not null default 0,
  uploaded_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.charts enable row level security;
create policy "charts: members read" on public.charts for select to authenticated using (public.is_member());
create policy "charts: editors insert" on public.charts for insert to authenticated with check (public.can_edit());
create policy "charts: editors update" on public.charts for update to authenticated using (public.can_edit()) with check (public.can_edit());
create policy "charts: editors delete" on public.charts for delete to authenticated using (public.can_edit());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('charts', 'charts', false, 52428800, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy "chart files: members read" on storage.objects for select to authenticated
  using (bucket_id = 'charts' and public.is_member());
create policy "chart files: editors insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'charts' and public.can_edit());
create policy "chart files: editors update" on storage.objects for update to authenticated
  using (bucket_id = 'charts' and public.can_edit());
create policy "chart files: editors delete" on storage.objects for delete to authenticated
  using (bucket_id = 'charts' and public.can_edit());

-- ---------------------------------------------------------------------------
-- Activity log: logins and logouts written by the app, read by admins only
-- ---------------------------------------------------------------------------
create table public.activity_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  event      text not null check (event in ('login', 'logout')),
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_log_created on public.activity_log (created_at desc);
create index activity_log_user on public.activity_log (user_id, created_at desc);

alter table public.activity_log enable row level security;
create policy "activity: insert own" on public.activity_log for insert to authenticated
  with check (user_id = auth.uid());
create policy "activity: admins read" on public.activity_log for select to authenticated
  using (public.is_admin());

create or replace function public.touch_last_seen()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set last_seen_at = new.created_at where id = new.user_id;
  return null;
end $$;
create trigger activity_last_seen after insert on public.activity_log
  for each row execute function public.touch_last_seen();

-- Data protection: delete activity entries older than 12 months.
-- Call manually or schedule with pg_cron: select cron.schedule('purge-activity', '0 3 * * *', 'select public.purge_old_activity()');
create or replace function public.purge_old_activity()
returns void language sql security definer set search_path = public as $$
  delete from public.activity_log where created_at < now() - interval '12 months'
$$;

-- ---------------------------------------------------------------------------
-- Admin functions (all check is_admin() themselves)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_users()
returns table (
  id uuid, email text, full_name text, role text, active boolean,
  created_at timestamptz, last_login timestamptz, logins_30d bigint, never_signed_in boolean
)
language sql stable security definer set search_path = public, auth as $$
  select p.id, p.email, p.full_name, p.role, p.active, p.created_at,
         (select max(a.created_at) from public.activity_log a where a.user_id = p.id and a.event = 'login'),
         (select count(*) from public.activity_log a
           where a.user_id = p.id and a.event = 'login' and a.created_at > now() - interval '30 days'),
         (u.last_sign_in_at is null)
  from public.profiles p
  join auth.users u on u.id = p.id
  where public.is_admin()
  order by p.created_at
$$;

create or replace function public.admin_stats()
returns table (active_7d bigint, logins_7d bigint, users bigint, never_signed_in bigint)
language sql stable security definer set search_path = public, auth as $$
  select
    (select count(distinct user_id) from public.activity_log where created_at > now() - interval '7 days'),
    (select count(*) from public.activity_log where event = 'login' and created_at > now() - interval '7 days'),
    (select count(*) from public.profiles),
    (select count(*) from auth.users where last_sign_in_at is null)
  where public.is_admin()
$$;

create or replace function public.admin_activity(max_rows int default 300)
returns table (occurred_at timestamptz, user_name text, event text, detail text)
language sql stable security definer set search_path = public as $$
  select * from (
    select a.created_at as occurred_at,
           coalesce(nullif(p.full_name, ''), p.email) as user_name,
           a.event,
           coalesce(a.detail ->> 'device', '') as detail
    from public.activity_log a
    left join public.profiles p on p.id = a.user_id
    union all
    select h.changed_at,
           coalesce(nullif(p.full_name, ''), p.email),
           'edit ' || h.action,
           h.table_name || ' · ' || h.label
    from public.content_history h
    left join public.profiles p on p.id = h.changed_by
  ) x
  where public.is_admin()
  order by occurred_at desc
  limit greatest(1, least(max_rows, 2000))
$$;

create or replace function public.admin_set_role(target uuid, new_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if target = auth.uid() then raise exception 'You cannot change your own role.'; end if;
  if new_role not in ('read', 'edit', 'admin') then raise exception 'invalid role'; end if;
  update public.profiles set role = new_role where id = target;
end $$;

create or replace function public.admin_set_active(target uuid, is_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if target = auth.uid() then raise exception 'You cannot deactivate yourself.'; end if;
  update public.profiles set active = is_active where id = target;
end $$;

create or replace function public.admin_set_name(target uuid, new_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.profiles set full_name = left(trim(new_name), 120) where id = target;
end $$;

-- Functions are for signed-in users only.
revoke execute on function
  public.set_my_name(text), public.admin_list_users(), public.admin_stats(), public.admin_activity(int),
  public.admin_set_role(uuid, text), public.admin_set_active(uuid, boolean), public.admin_set_name(uuid, text),
  public.purge_old_activity()
from public, anon;
grant execute on function
  public.set_my_name(text), public.admin_list_users(), public.admin_stats(), public.admin_activity(int),
  public.admin_set_role(uuid, text), public.admin_set_active(uuid, boolean), public.admin_set_name(uuid, text)
to authenticated;
