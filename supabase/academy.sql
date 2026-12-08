-- 스터디피크 수학 랩 — 학원 문제은행 (원장 = 학원 은행에 올림, 선생님 = 검색해서 담아 씀, 개인 문제는 본인 + 원장만)
--
-- 누가 무엇을 하나
--   원장(academy_admins 에 이메일이 있는 계정): 학원 은행에 올리기·고치기·내리기, 팀원 선생님들의 개인 문제 읽기
--   팀원 선생님(team_members 에 이메일이 있는 계정): 학원 은행 검색·읽기, 고른 문제를 자기 계정에 '담기'(bank_picks)
--   그 밖의 계정·로그인 안 한 방문자: 학원 은행을 한 줄도 읽지 못한다
--   선생님 개인 문제(problems 표)는 지금처럼 본인만 쓰고, 원장은 읽기만 한다. 다른 선생님은 못 본다.
-- 표를 고치는 것(원장·팀원 명단)은 Supabase 대시보드에서만 — 사이트에서는 아무도 명단을 못 바꾼다.
--
-- 사용법: Supabase 대시보드 → SQL Editor → New query → 아래 ①을 그대로 붙여넣고 [Run] (처음 한 번, 다시 돌려도 안전)
--         그다음 ②의 따옴표 안에 원장 이메일을 넣어 [Run]. 팀원 넣기는 team-key.sql 의 ③과 같다.
--         이메일·키는 이 파일에 적어 저장소에 올리지 말 것 — SQL Editor 에서만 넣는다.

-- ① 표·규칙 (그대로 실행) ─────────────────────────────────────────────

create extension if not exists pg_trgm;   -- 낱말 검색(부분 일치)을 빠르게

-- 팀원 명단(team-key.sql 과 같은 표 — 이미 있으면 그대로 둔다)
create table if not exists public.team_members (
  email    text primary key,
  added_at timestamptz not null default now()
);
alter table public.team_members enable row level security;

-- 원장 명단 (보통 한 명). 읽기·쓰기 규칙을 만들지 않으므로 사이트에서는 보이지도 바뀌지도 않는다
create table if not exists public.academy_admins (
  email    text primary key,
  added_at timestamptz not null default now()
);
alter table public.academy_admins enable row level security;

-- 지금 로그인한 계정이 팀원인가 / 원장인가 (이메일 확인이 끝난 계정만)
create or replace function public.is_team_member()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from auth.users u
    join public.team_members m on lower(m.email) = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
create or replace function public.is_academy_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from auth.users u
    join public.academy_admins a on lower(a.email) = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
-- 어떤 계정(user_id)이 팀원인가 — 원장이 선생님 문제를 읽는 규칙에서 쓴다
create or replace function public.is_team_user(uid uuid)
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from auth.users u
    join public.team_members m on lower(m.email) = lower(u.email)
    where u.id = uid
  );
$$;
-- 앱이 로그인 직후 한 번 묻는다: 'admin' | 'member' | ''
create or replace function public.academy_role()
returns text language sql stable security definer set search_path = public, auth as $$
  select case when public.is_academy_admin() then 'admin' when public.is_team_member() then 'member' else '' end;
$$;
-- 원장 화면(다음 단계)용: 팀원 선생님 목록과 각자의 문제 수 — 원장이 아니면 빈 목록
create or replace function public.academy_teachers()
returns table(user_id uuid, email text, n bigint) language sql stable security definer set search_path = public, auth as $$
  select u.id, u.email::text,
         (select count(*) from public.problems p where p.user_id = u.id and not p.deleted)
  from auth.users u
  join public.team_members m on lower(m.email) = lower(u.email)
  where public.is_academy_admin()
  order by u.email;
$$;
do $$ declare f text; begin
  foreach f in array array['is_team_member()', 'is_academy_admin()', 'is_team_user(uuid)', 'academy_role()', 'academy_teachers()'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('revoke execute on function public.%s from anon', f);      -- 로그인한 계정만 부른다
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 학원 문제은행: data = 문제 한 개 전체(그림 포함, 앱의 문제 꼴 그대로). 나머지 칸은 data 에서 자동으로 만들어진다(검색·목록용)
create table if not exists public.bank_problems (
  id         text    primary key,
  owner      uuid    not null default auth.uid(),
  data       jsonb   not null default '{}'::jsonb,
  updated_at bigint  not null default 0,
  deleted    boolean not null default false,
  meta       jsonb   generated always as (data - 'images' - 'solImg' - 'figSpecs' - 'solution') stored,   -- 목록에 쓰는 가벼운 꼴(그림·해설 뺌)
  subject    text    generated always as (data->>'subject') stored,
  chapter    text    generated always as (data->>'chapter') stored,
  grade      text    generated always as (coalesce(data->>'grade', '')) stored,
  difficulty int     generated always as (case when data->>'difficulty' ~ '^[0-9]+$' then (data->>'difficulty')::int end) stored,
  created    bigint  generated always as (case when data->>'createdAt' ~ '^[0-9]{1,15}$' then (data->>'createdAt')::bigint end) stored,
  search     text    generated always as (lower(
    coalesce(data->>'question', '') || ' ' || coalesce(data->>'choices', '') || ' ' || coalesce(data->>'answer', '') || ' ' ||
    coalesce(data->>'solution', '') || ' ' || coalesce(data->>'srcName', '') || ' ' || coalesce(data->>'subject', '') || ' ' ||
    coalesce(data->>'chapter', '') || ' ' || coalesce(data->>'section', '') || ' ' || coalesce(data->>'subsection', '') || ' ' ||
    coalesce(data->>'utype', '') || ' ' || coalesce(data->>'udetail', '') || ' ' || coalesce(data->>'tags', ''))) stored
);
create index if not exists bank_problems_list_idx   on public.bank_problems (deleted, subject, chapter, created desc);
create index if not exists bank_problems_updated_idx on public.bank_problems (updated_at);
create index if not exists bank_problems_search_idx on public.bank_problems using gin (search gin_trgm_ops);
alter table public.bank_problems enable row level security;
drop policy if exists "team reads bank" on public.bank_problems;
create policy "team reads bank" on public.bank_problems for select to authenticated
  using (public.is_team_member() or public.is_academy_admin());
drop policy if exists "admin writes bank" on public.bank_problems;
create policy "admin writes bank" on public.bank_problems for all to authenticated
  using (public.is_academy_admin()) with check (public.is_academy_admin());

-- 선생님이 '내 DB에 담은' 학원 문제 목록(복사본이 아니라 번호만 — 원장이 고치면 모두에게 반영). 본인 줄만
create table if not exists public.bank_picks (
  user_id  uuid   not null default auth.uid(),
  bank_id  text   not null,
  added_at bigint not null default 0,
  primary key (user_id, bank_id)
);
alter table public.bank_picks enable row level security;
drop policy if exists "own picks" on public.bank_picks;
create policy "own picks" on public.bank_picks for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and (public.is_team_member() or public.is_academy_admin()));

-- 원장은 팀원 선생님의 개인 문제를 읽을 수 있다(고치기·지우기는 본인만 — 기존 "own rows" 규칙 그대로)
drop policy if exists "academy admin reads team problems" on public.problems;
create policy "academy admin reads team problems" on public.problems for select to authenticated
  using (public.is_academy_admin() and public.is_team_user(user_id));

-- ② 원장 넣기 (따옴표 안만 바꿔서 [Run]) ────────────────────────────────
-- insert into public.academy_admins (email) values ('원장-이메일@example.com') on conflict (email) do nothing;

-- 원장 빼기
-- delete from public.academy_admins where email = '원장-이메일@example.com';
-- 팀원 넣기·빼기는 team-key.sql 의 ③ 참고:
-- insert into public.team_members (email) values ('teacher1@example.com') on conflict (email) do nothing;
-- delete from public.team_members where email = 'teacher1@example.com';
