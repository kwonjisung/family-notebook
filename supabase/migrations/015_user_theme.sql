-- 사람마다 고른 디자인 테마 (2026-12-16)
alter table public.user_links add column if not exists theme text;
notify pgrst, 'reload schema';
