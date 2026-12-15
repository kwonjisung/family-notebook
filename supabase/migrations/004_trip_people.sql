-- 여행에 함께 가는 사람 (2026-12-15, 일정과 여행 통합)
alter table public.trips add column if not exists person_ids uuid[] not null default '{}';

-- API가 새 칸을 바로 알도록 새로고침
notify pgrst, 'reload schema';
