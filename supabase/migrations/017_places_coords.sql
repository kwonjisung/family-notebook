-- 갈만한 곳 지도 보기용 좌표 (2026-12-20)
alter table public.places add column if not exists lat double precision, add column if not exists lng double precision;
notify pgrst, 'reload schema';
