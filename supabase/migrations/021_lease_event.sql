-- 전세·월세 만료일을 일정(달력)에 연결 (2026-12-20)
alter table public.leases add column if not exists event_id uuid references public.events(id) on delete set null;
notify pgrst, 'reload schema';
