-- 갈만한 곳 (2026-12-20): 장소 이름만 넣으면 AI가 찾아서 확인 → 주소·연락처·핵심 정보 채워 저장
create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  category text not null default '기타',       -- 맛집·카페·놀거리·여행지·숙소·쇼핑·병원·기타
  region text,                                  -- 동네/지역 (예: 강릉, 성수동)
  address text,
  phone text,
  hours text,                                   -- 영업시간 (휴무 포함)
  website text,
  map_url text,                                 -- 카카오맵 장소 링크 (카카오 검색으로 찾은 경우)
  summary text,                                 -- 한두 줄 소개
  highlights text[] not null default '{}',      -- 핵심 정보 (대표 메뉴, 볼거리, 가격대 등)
  tips text,                                    -- 주차·예약·아이 동반 등 알아둘 점
  tags text[] not null default '{}',
  memo text,                                    -- 우리 메모
  status text not null default 'want' check (status in ('want', 'visited')),
  rating int check (rating between 1 and 5),
  visited_on date,
  sources jsonb not null default '[]',          -- 정보 출처 [{title, url}]
  info_checked_at timestamptz,                  -- AI가 정보를 채운 시각
  author uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists places_family on public.places(family_id, created_at desc);
alter table public.places enable row level security;
drop policy if exists "family access" on public.places;
create policy "family access" on public.places for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
grant select, insert, update, delete on public.places to authenticated;
revoke all on public.places from anon;
notify pgrst, 'reload schema';
