-- Personal markings on charts (pen, highlighter, lines, text).
-- One row per user and chart; only the user can see or change their own.
-- marks: [{ type: pen | hl | line | text, color, w, pts: [[x, y], …], text, size }] in image pixels
create table if not exists public.chart_marks (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  chart_id   uuid not null references public.charts (id) on delete cascade,
  marks      jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, chart_id)
);

alter table public.chart_marks enable row level security;
drop policy if exists "chart marks: own" on public.chart_marks;
create policy "chart marks: own" on public.chart_marks for all to authenticated
  using (user_id = auth.uid() and public.is_member())
  with check (user_id = auth.uid() and public.is_member());

grant select, insert, update, delete on public.chart_marks to authenticated;
grant select, insert, update, delete on public.chart_marks to service_role;
