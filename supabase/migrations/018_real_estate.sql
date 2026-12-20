-- 부동산 (2026-12-20): 보유 부동산 + 전세·월세 계약
create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  kind text not null default '아파트',      -- 아파트·빌라·오피스텔·주택·토지·상가·기타
  usage text not null default '거주',       -- 거주·임대·비어 있음·기타
  address text,
  owner_name text,                          -- 명의
  share text,                               -- 지분 (예: 50%, 공동명의)
  area_m2 numeric,                          -- 전용면적 ㎡
  purchase_date date,
  purchase_price bigint,
  current_value bigint,                     -- 현재 시세(직접 입력)
  value_date date,                          -- 시세 확인한 날
  loan_amount bigint,                       -- 대출 잔액
  loan_bank text,
  loan_rate numeric,                        -- 금리 %
  loan_monthly bigint,                      -- 월 상환액
  loan_end date,                            -- 대출 만기
  memo text,
  sold boolean not null default false,      -- 매도함
  created_at timestamptz not null default now()
);
create table if not exists public.leases (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  role text not null default 'tenant',      -- tenant: 우리가 세입자, landlord: 우리가 집주인
  kind text not null default '전세',        -- 전세·월세·반전세
  property_id uuid references public.properties(id) on delete set null,
  address text,
  counterparty text,                        -- 집주인 또는 세입자 이름
  counterparty_phone text,
  agent text,                               -- 중개사무소
  deposit bigint,                           -- 보증금
  monthly_rent bigint,                      -- 월세
  contract_date date,
  start_date date,
  end_date date,
  move_in_reported boolean not null default false,  -- 전입신고
  fixed_date date,                                  -- 확정일자
  insured boolean not null default false,           -- 전세보증보험
  insurance_end date,
  renewal_used boolean not null default false,      -- 계약갱신청구권 사용
  ended boolean not null default false,             -- 끝난 계약
  memo text,
  created_at timestamptz not null default now()
);
alter table public.properties enable row level security;
alter table public.leases enable row level security;
drop policy if exists "family access" on public.properties;
create policy "family access" on public.properties for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
drop policy if exists "family access" on public.leases;
create policy "family access" on public.leases for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
grant select, insert, update, delete on public.properties, public.leases to authenticated;
revoke all on public.properties, public.leases from anon;
notify pgrst, 'reload schema';
