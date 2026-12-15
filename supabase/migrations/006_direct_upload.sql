-- 기기에서 직접 올린 사진 지원 (2026-12-15)
-- 직접 올린 사진은 최대 1600px로 줄여 비공개 'photos' 버킷에, 썸네일은 기존 'thumbs' 버킷에 저장
alter table public.photo_refs alter column google_media_id drop not null;
alter table public.photo_refs add column if not exists source text not null default 'google' check (source in ('google', 'upload'));
alter table public.photo_refs add column if not exists full_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "family photos read" on storage.objects for select
  using (bucket_id = 'photos' and public.is_family_member((storage.foldername(name))[1]::uuid));
create policy "family photos write" on storage.objects for insert
  with check (bucket_id = 'photos' and public.is_family_member((storage.foldername(name))[1]::uuid));
create policy "family photos delete" on storage.objects for delete
  using (bucket_id = 'photos' and public.is_family_member((storage.foldername(name))[1]::uuid));

notify pgrst, 'reload schema';
