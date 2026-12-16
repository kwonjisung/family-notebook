-- 집안 할일 (2026-12-16)
create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  notes text,
  due_date date,
  assignee text,
  repeat text not null default 'none' check (repeat in ('none','daily','weekly','monthly','yearly')),
  done boolean not null default false,
  done_at timestamptz,
  done_by uuid references auth.users(id),
  ext_sent boolean not null default false,   -- 장바구니 메모 앱 할일로 보냈는지
  author uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists todos_family on public.todos(family_id, done, due_date);
alter table public.todos enable row level security;
drop policy if exists "family access" on public.todos;
create policy "family access" on public.todos for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
-- 사람마다 따로: 장바구니 메모 앱의 "음성·단축어용 추가 주소"
create table if not exists public.user_links (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  todo_add_url text,
  updated_at timestamptz not null default now()
);
alter table public.user_links enable row level security;
drop policy if exists "own row" on public.user_links;
create policy "own row" on public.user_links for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.todos, public.user_links to authenticated;
revoke all on public.todos, public.user_links from anon;
notify pgrst, 'reload schema';
