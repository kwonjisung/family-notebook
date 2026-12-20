-- 부동산 참고 이미지 (2026-12-20): 계약서·등기·사진 등. [{full, thumb, name}] 경로 목록, 파일은 photos/thumbs 버킷의 가족 폴더
alter table public.properties add column if not exists images jsonb not null default '[]'::jsonb;
alter table public.leases add column if not exists images jsonb not null default '[]'::jsonb;
notify pgrst, 'reload schema';
