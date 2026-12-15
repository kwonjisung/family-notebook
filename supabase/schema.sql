-- 가족수첩 DB 스키마 (Supabase SQL Editor에서 한 번 실행)
-- 모든 데이터는 "가족(family)" 단위로 묶이고, 가족 멤버만 읽고 쓸 수 있습니다.

-- ── 가족 그룹과 멤버십 ──────────────────────────────
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.memberships (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  display_name text,
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where family_id = fid and user_id = auth.uid());
$$;

-- 가족 만들기: 만든 사람을 owner로 등록
create or replace function public.create_family(family_name text, my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into families(name, created_by) values (family_name, auth.uid()) returning id into fid;
  insert into memberships(family_id, user_id, role, display_name) values (fid, auth.uid(), 'owner', my_name);
  return fid;
end $$;

-- 초대 코드로 가족 참여
create or replace function public.join_family(code text, my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into fid from families where invite_code = upper(trim(code));
  if fid is null then raise exception 'invalid invite code'; end if;
  insert into memberships(family_id, user_id, display_name) values (fid, auth.uid(), my_name)
    on conflict (family_id, user_id) do nothing;
  return fid;
end $$;

-- ── 가족 구성원 프로필 ─────────────────────────────
create table public.people (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  relation text,                -- 아빠, 엄마, 첫째 …
  birthday date,
  birthday_lunar boolean not null default false,
  blood_type text,
  phone text,
  health_notes text,            -- 알레르기, 복용약, 병원 등
  notes text,
  photo_id uuid,                -- photo_refs.id (프로필 사진)
  created_at timestamptz not null default now()
);

-- 기념일 (결혼기념일, 제사, 이사한 날 …)
create table public.anniversaries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  date date not null,
  yearly boolean not null default true,
  created_at timestamptz not null default now()
);

-- ── 구글포토 연결 ─────────────────────────────────
-- 원본은 구글포토에만 있고, 여기에는 메타데이터와 작은 썸네일 경로만 저장
create table public.photo_refs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  google_media_id text not null,
  taken_at timestamptz,
  filename text,
  mime_type text,
  width int,
  height int,
  thumb_path text,              -- Storage 'thumbs' 버킷 경로
  added_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (family_id, google_media_id)
);

-- 구글포토 공유앨범 링크 (원본 보러 가기)
create table public.album_links (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  url text not null,
  note text,
  created_at timestamptz not null default now()
);

-- ── 기록 (일기/타임라인) ───────────────────────────
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  date date not null default current_date,
  title text not null,
  body text,
  tags text[] not null default '{}',
  person_ids uuid[] not null default '{}',
  photo_ids uuid[] not null default '{}',
  author uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ── 여행 ──────────────────────────────────────────
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  destination text,
  start_date date,
  end_date date,
  notes text,
  album_link_id uuid references public.album_links(id) on delete set null,
  person_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.trip_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  kind text not null check (kind in ('schedule', 'stay', 'transport', 'checklist', 'expense')),
  day date,
  time text,
  title text not null,
  detail text,
  amount numeric,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

-- ── 포토북 ────────────────────────────────────────
create table public.photobooks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  description text,
  trip_id uuid references public.trips(id) on delete set null,
  album_link_id uuid references public.album_links(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.photobook_pages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  photobook_id uuid not null references public.photobooks(id) on delete cascade,
  position int not null default 0,
  photo_id uuid not null references public.photo_refs(id) on delete cascade,
  caption text,
  created_at timestamptz not null default now()
);

-- ── 권한 (Row Level Security) ─────────────────────
alter table public.families enable row level security;
alter table public.memberships enable row level security;

create policy "members read family" on public.families
  for select using (public.is_family_member(id));
create policy "owner updates family" on public.families
  for update using (exists (select 1 from memberships m where m.family_id = id and m.user_id = auth.uid() and m.role = 'owner'));

create policy "members read memberships" on public.memberships
  for select using (public.is_family_member(family_id));
create policy "update own membership" on public.memberships
  for update using (user_id = auth.uid());
create policy "leave family" on public.memberships
  for delete using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['people','anniversaries','photo_refs','album_links','entries','trips','trip_items','photobooks','photobook_pages']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "family access" on public.%I for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id))', t);
  end loop;
end $$;

-- ── 썸네일 저장소 (비공개 버킷, 경로 = {family_id}/{파일명}) ──
insert into storage.buckets (id, name, public) values ('thumbs', 'thumbs', false)
  on conflict (id) do nothing;

create policy "family thumbs read" on storage.objects for select
  using (bucket_id = 'thumbs' and public.is_family_member((storage.foldername(name))[1]::uuid));
create policy "family thumbs write" on storage.objects for insert
  with check (bucket_id = 'thumbs' and public.is_family_member((storage.foldername(name))[1]::uuid));
create policy "family thumbs delete" on storage.objects for delete
  using (bucket_id = 'thumbs' and public.is_family_member((storage.foldername(name))[1]::uuid));


-- 가족 일정/행사 (2026-12-14 추가). 이미 schema.sql을 실행했다면 이 파일만 SQL Editor에서 실행하세요.
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  kind text not null default 'event',   -- event(행사), plan(일정), hospital(병원), school(학교), etc(기타)
  start_date date not null,
  end_date date,
  time text,
  location text,
  person_ids uuid[] not null default '{}',
  notes text,
  author uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists events_family_date on public.events(family_id, start_date);

alter table public.events enable row level security;
drop policy if exists "family access" on public.events;
create policy "family access" on public.events for all
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- ── 로그인 사용자에게 표 접근 권한 (행 단위 제한은 위 RLS가 담당) ──
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_family_member(uuid), public.create_family(text, text), public.join_family(text, text) to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;


-- 로그인하지 않은 방문자(anon)는 가족 관련 함수 호출 불가
revoke execute on function public.create_family(text, text), public.join_family(text, text), public.is_family_member(uuid) from public, anon;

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
