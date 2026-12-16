-- D-day (2026-12-16)
create table if not exists public.ddays (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  date date not null,
  icon text,
  count_from_one boolean not null default false,  -- 그날을 1일로 셈 (사귄 날, 태어난 날 등)
  pinned boolean not null default false,          -- 홈 D-day 위젯에 고정
  created_at timestamptz not null default now()
);
alter table public.ddays enable row level security;
drop policy if exists "family access" on public.ddays;
create policy "family access" on public.ddays for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
grant select, insert, update, delete on public.ddays to authenticated;
revoke all on public.ddays from anon;
notify pgrst, 'reload schema';
