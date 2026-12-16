-- 기념일: 달력에 "N주년" 표시 여부 (2026-12-16)
alter table public.anniversaries add column if not exists show_years boolean not null default false;
notify pgrst, 'reload schema';
