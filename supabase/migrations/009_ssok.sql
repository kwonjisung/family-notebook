-- 쏙: 문서·사진 빠른 저장 (2026-12-16)
-- 쏙으로 찍은 사진은 원본급(긴 변 3000px, JPEG 92%)으로 photos 버킷에 저장 → 크기 제한 10MB로 올림
alter table public.photo_refs drop constraint if exists photo_refs_source_check;
alter table public.photo_refs add constraint photo_refs_source_check check (source in ('google', 'upload', 'ssok'));
update storage.buckets set file_size_limit = 10485760 where id = 'photos';
notify pgrst, 'reload schema';
