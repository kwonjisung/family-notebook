-- 가족 일정/행사 (2026-12-14 추가). 이미 schema.sql을 실행했다면 이 파일만 SQL Editor에서 실행하세요.
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  kind text not null default 'event',   -- event(행사), plan(일정), hospital(병원), school(학교), etc(기타)
  start_date date not null,
  end_date date,
  time text,
  location text,
  person_ids uuid[] not null default '{}',
  notes text,
  author uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists events_family_date on public.events(family_id, start_date);

alter table public.events enable row level security;
drop policy if exists "family access" on public.events;
create policy "family access" on public.events for all
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
