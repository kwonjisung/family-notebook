-- 가계부: 카드·계좌 등록 (2026-12-16)
-- ledger_options에 kind='card' 추가. 내역의 method에는 카드 이름이 들어감
alter table public.ledger_options drop constraint if exists ledger_options_kind_check;
alter table public.ledger_options add constraint ledger_options_kind_check check (kind in ('expense','income','owner','card'));
alter table public.ledger_options add column if not exists owner text;      -- 카드 주인 (나/와이프/공동)
alter table public.ledger_options add column if not exists card_type text;  -- 신용 / 체크 / 계좌
alter table public.ledger_options add column if not exists last4 text;      -- 카드번호 끝 4자리 (선택)
notify pgrst, 'reload schema';

-- 011: 파일에 찍힌 카드 표시(예: "본인790")를 기억해 다음부터 자동 연결
alter table public.ledger_options add column if not exists aliases text[] not null default '{}';
notify pgrst, 'reload schema';
