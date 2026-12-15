-- 로그인하지 않은 방문자(anon)는 가족 관련 함수를 호출할 수 없게 (2026-12-15, Supabase 보안 점검 반영)
revoke execute on function public.create_family(text, text), public.join_family(text, text), public.is_family_member(uuid) from public, anon;
grant execute on function public.create_family(text, text), public.join_family(text, text), public.is_family_member(uuid) to authenticated;
