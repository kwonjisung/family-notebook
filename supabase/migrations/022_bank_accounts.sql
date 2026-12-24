-- 계좌정보 (2026-12-24): 가족이 같이 보는 계좌번호 메모. 비밀번호·보안카드는 저장하지 않음
create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  bank text not null,
  number text not null,                     -- 적은 그대로 (하이픈 포함)
  holder text,                              -- 예금주
  nickname text,                            -- 쓰임·별명 (예: 생활비 통장)
  kind text not null default '입출금',      -- 입출금·예금·적금·청약·증권·대출·기타
  memo text,
  created_at timestamptz not null default now()
);
alter table public.bank_accounts enable row level security;
create policy "family access" on public.bank_accounts for all to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
grant select, insert, update, delete on public.bank_accounts to authenticated;
notify pgrst, 'reload schema';
