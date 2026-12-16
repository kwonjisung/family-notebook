-- 가계부 (2026-12-16)
create table if not exists public.ledger_options (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  kind text not null check (kind in ('expense','income','owner')),  -- 지출 항목, 수입 항목, 사람
  name text not null,
  budget integer,            -- 지출 항목의 월 예산 (원)
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  unique (family_id, kind, name)
);
create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('expense','income')),
  amount bigint not null check (amount >= 0),
  category text,
  owner text,                -- 나 / 와이프 / 공동 …
  method text,               -- 카드 / 현금 / 계좌 …
  memo text,
  fixed boolean not null default false,   -- 매달 고정
  source text not null default 'manual',  -- manual / import
  author uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ledger_entries_family_date on public.ledger_entries(family_id, date);
create table if not exists public.ledger_months (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  month text not null,       -- 'YYYY-MM'
  closed boolean not null default false,
  rating integer check (rating between 1 and 5),
  good text, bad text, next_goal text,
  summary jsonb,
  closed_at timestamptz,
  unique (family_id, month)
);
alter table public.ledger_options enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.ledger_months enable row level security;
drop policy if exists "family access" on public.ledger_options;
create policy "family access" on public.ledger_options for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists "family access" on public.ledger_entries;
create policy "family access" on public.ledger_entries for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists "family access" on public.ledger_months;
create policy "family access" on public.ledger_months for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
grant select, insert, update, delete on public.ledger_options, public.ledger_entries, public.ledger_months to authenticated;
revoke all on public.ledger_options, public.ledger_entries, public.ledger_months from anon;
notify pgrst, 'reload schema';
