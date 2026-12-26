-- 반복 관리 (2026-12-26): 가습기·화장실 청소처럼 주기마다 하는 일. 마지막으로 한 날부터 며칠 지났는지 봄
create table public.routines (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  icon text,
  interval_days integer not null check (interval_days between 1 and 3650),  -- 며칠마다
  last_done_on date not null,                                               -- 마지막으로 한 날
  created_at timestamptz not null default now()
);
create index routines_family on public.routines(family_id);
alter table public.routines enable row level security;
create policy "family access" on public.routines for all to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
grant select, insert, update, delete on public.routines to authenticated;
notify pgrst, 'reload schema';
