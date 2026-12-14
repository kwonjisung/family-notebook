-- "permission denied for table ..." 오류 수정 (2026-12-15)
-- 최근 Supabase 프로젝트는 SQL로 만든 표를 로그인 사용자(authenticated)에게 자동으로 열어주지 않습니다.
-- 표 접근 권한을 명시적으로 줍니다. 실제로 누가 어떤 행을 볼 수 있는지는 기존 RLS 규칙이 그대로 막습니다.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_family_member(uuid), public.create_family(text, text), public.join_family(text, text) to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- 오류 때문에 같은 이름의 빈 가족이 여러 번 만들어졌다면, 가장 먼저 만든 것만 남기고 정리합니다.
delete from public.families f
where exists (
  select 1 from public.families older
  where older.created_by = f.created_by and older.name = f.name and older.created_at < f.created_at
)
and not exists (select 1 from public.people p where p.family_id = f.id)
and not exists (select 1 from public.entries e where e.family_id = f.id)
and (select count(*) from public.memberships m where m.family_id = f.id) <= 1;
