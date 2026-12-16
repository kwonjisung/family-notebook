-- 차량 연간 주행거리 관리 (2026-12-16)
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  plate text,
  start_date date not null,              -- 운행 시작일 (연간 관리 기간의 기준)
  start_km integer not null default 0,   -- 운행 시작일의 계기판 km
  annual_limit integer not null default 15000,
  notes text,
  created_at timestamptz not null default now()
);
create table if not exists public.odometer_logs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  date date not null,
  km integer not null check (km >= 0),
  note text,
  author uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists odometer_logs_vehicle_date on public.odometer_logs(vehicle_id, date);

alter table public.vehicles enable row level security;
alter table public.odometer_logs enable row level security;
drop policy if exists "family access" on public.vehicles;
create policy "family access" on public.vehicles for all
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists "family access" on public.odometer_logs;
create policy "family access" on public.odometer_logs for all
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

grant select, insert, update, delete on public.vehicles, public.odometer_logs to authenticated;
revoke all on public.vehicles, public.odometer_logs from anon;
notify pgrst, 'reload schema';
