-- 스터디피크 수학 랩 — 학원 문제은행 (원장 = 학원 은행에 올림, 선생님 = 검색해서 담아 씀, 개인 문제는 본인 + 원장만)
--
-- 누가 무엇을 하나
--   원장(academy_admins 에 이메일이 있는 계정): 학원 은행에 올리기·고치기·내리기, 팀원 선생님들의 개인 문제 읽기
--   팀원 선생님(team_members 에 이메일이 있는 계정): 학원 은행 검색·읽기, 고른 문제를 자기 계정에 '담기'(bank_picks)
--   그 밖의 계정·로그인 안 한 방문자: 학원 은행을 한 줄도 읽지 못한다
--   선생님 개인 문제(problems 표)는 지금처럼 본인만 쓰고, 원장은 읽기만 한다. 다른 선생님은 못 본다.
-- 원장 명단 첫 한 명은 Supabase 대시보드(②)에서만 넣는다. 그 뒤 선생님 승인·추가·빼기·원장 권한은 원장이 수학 랩 [🏫 학원 관리] 화면에서 한다
-- (사이트에서 명단을 바꿀 수 있는 것은 원장 계정뿐 — 함수 안에서 확인).
--
-- 사용법: Supabase 대시보드 → SQL Editor → New query → 아래 ①을 그대로 붙여넣고 [Run] (처음 한 번, 다시 돌려도 안전)
--         ※ 이 파일이 바뀌면(새 기능) ①을 다시 [Run] 해야 한다. 안 하면 사이트에 'Could not find the function …' 이 뜬다.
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

-- ── 학원 관리(원장 화면): 활동 기록 · 가입 신청 · 선생님 명단 관리 ──────────────
-- 표는 사이트에서 직접 읽고 쓰지 못한다(규칙 없음). 아래 함수로만 — 함수 안에서 원장/팀원인지 확인한다.

-- 선생님 표시 이름(원장 화면용). 승인할 때 신청서의 이름이 들어간다
alter table public.team_members add column if not exists name text not null default '';

-- 활동 기록: 누가(user_id) 언제(at) 무엇을(kind + detail). 180일 지난 것은 저절로 지워진다(무료 요금제 용량 아끼기)
create table if not exists public.academy_activity (
  id      bigserial   primary key,
  user_id uuid        not null default auth.uid(),
  kind    text        not null,
  detail  jsonb       not null default '{}'::jsonb,
  at      timestamptz not null default now()
);
create index if not exists academy_activity_user_idx on public.academy_activity (user_id, id desc);
create index if not exists academy_activity_at_idx   on public.academy_activity (at);
alter table public.academy_activity enable row level security;

-- 학원 가입 신청: 새 선생님이 로그인해서 [가입 신청] → 원장이 [승인]하면 팀원 명단에 들어간다
create table if not exists public.academy_requests (
  user_id    uuid        primary key default auth.uid(),
  email      text        not null,
  name       text        not null default '',
  note       text        not null default '',
  status     text        not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.academy_requests enable row level security;

-- 원장만 — 아니면 멈춤
create or replace function public.academy_admin_only()
returns void language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_academy_admin() then raise exception '원장 계정만 할 수 있습니다'; end if;
end $$;

-- 원장이 한 일도 기록(누가 누구를 승인·추가·뺐는지)
create or replace function public.academy_audit(p_act text, p_email text)
returns void language sql volatile security definer set search_path = public, auth as $$
  insert into public.academy_activity (user_id, kind, detail) values (auth.uid(), 'admin', jsonb_build_object('act', p_act, 'email', p_email));
$$;

-- 앱이 남기는 활동 한 줄(팀원·원장만 — 다른 계정은 조용히 무시). detail 은 2000자까지
create or replace function public.academy_log(p_kind text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
begin
  if auth.uid() is null or not (public.is_team_member() or public.is_academy_admin()) then return; end if;
  if p_kind is null or p_kind !~ '^[a-z_]{1,20}$' or p_kind = 'admin' then return; end if;
  if p_detail is null or jsonb_typeof(p_detail) <> 'object' or length(p_detail::text) > 2000 then p_detail := '{}'::jsonb; end if;
  insert into public.academy_activity (user_id, kind, detail) values (auth.uid(), p_kind, p_detail);
  if random() < 0.01 then delete from public.academy_activity where at < now() - interval '180 days'; end if;
end $$;

-- 원장: 활동 기록 읽기(최근 것부터). p_user = 한 선생님만, p_kinds = 'login,problems' 처럼 쉼표로, p_before = 이 번호보다 앞의 것(더 보기)
create or replace function public.academy_activity_list(p_user uuid default null, p_kinds text default null, p_before bigint default null, p_limit int default 50)
returns table(id bigint, user_id uuid, email text, name text, kind text, detail jsonb, at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select a.id, a.user_id, u.email::text,
         coalesce((select max(m.name) from public.team_members m where lower(m.email) = lower(u.email)), ''),
         a.kind, a.detail, a.at
  from public.academy_activity a
  left join auth.users u on u.id = a.user_id
  where public.is_academy_admin()
    and (p_user is null or a.user_id = p_user)
    and (coalesce(p_kinds, '') = '' or a.kind = any(string_to_array(p_kinds, ',')))
    and (p_before is null or a.id < p_before)
  order by a.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

-- 새 선생님: 가입 신청(이메일 확인이 끝난 계정만). 'pending' | 'member'(이미 팀원) | 'no_account'
create or replace function public.academy_request_join(p_name text, p_note text default '')
returns text language plpgsql volatile security definer set search_path = public, auth as $$
declare em text;
begin
  select u.email::text into em from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if em is null then return 'no_account'; end if;
  if public.is_team_member() or public.is_academy_admin() then return 'member'; end if;
  insert into public.academy_requests (user_id, email, name, note, status, created_at, decided_at)
  values (auth.uid(), em, left(coalesce(trim(p_name), ''), 40), left(coalesce(trim(p_note), ''), 200), 'pending', now(), null)
  on conflict (user_id) do update set email = excluded.email, name = excluded.name, note = excluded.note,
    status = 'pending', created_at = case when public.academy_requests.status = 'pending' then public.academy_requests.created_at else now() end, decided_at = null;
  return 'pending';
end $$;
-- 새 선생님: 내 신청 상태('' = 신청 안 함)
create or replace function public.academy_my_request()
returns text language sql stable security definer set search_path = public, auth as $$
  select coalesce((select r.status from public.academy_requests r where r.user_id = auth.uid()), '');
$$;

-- 원장: 승인 대기 목록
create or replace function public.academy_requests_list()
returns table(user_id uuid, email text, name text, note text, created_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select r.user_id, r.email, r.name, r.note, r.created_at from public.academy_requests r
  where public.is_academy_admin() and r.status = 'pending'
  order by r.created_at;
$$;
-- 원장: 승인(팀원 명단에 넣음) / 거절
create or replace function public.academy_decide(p_user uuid, p_approve boolean, p_name text default null)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
declare r public.academy_requests;
begin
  perform public.academy_admin_only();
  select * into r from public.academy_requests where user_id = p_user;
  if not found then raise exception '신청을 찾지 못했습니다'; end if;
  if p_approve then
    insert into public.team_members (email, name) values (lower(r.email), left(coalesce(nullif(trim(p_name), ''), r.name), 40))
    on conflict (email) do update set name = case when excluded.name <> '' then excluded.name else public.team_members.name end;
  end if;
  update public.academy_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now() where user_id = p_user;
  perform public.academy_audit(case when p_approve then 'approve' else 'reject' end, r.email);
end $$;

-- 원장: 선생님 명단(원장 포함) + 가입 여부·마지막 로그인·최근 활동·문제 수
create or replace function public.academy_members()
returns table(email text, name text, role text, user_id uuid, added_at timestamptz, last_login timestamptz,
              last_active timestamptz, n_problems bigint, n_picks bigint, n_week bigint)
language sql stable security definer set search_path = public, auth as $$
  with lst as (
    select lower(m.email) em, m.name, m.added_at, false adm from public.team_members m
    union all
    select lower(a.email), '', a.added_at, true from public.academy_admins a
  ), ppl as (
    select em, max(name) nm, min(added_at) added, bool_or(adm) adm from lst group by em
  )
  select p.em, coalesce(p.nm, ''), case when p.adm then 'admin' else 'member' end, u.id, p.added, u.last_sign_in_at,
         (select max(x.at) from public.academy_activity x where x.user_id = u.id),
         (select count(*) from public.problems q where q.user_id = u.id and not q.deleted),
         (select count(*) from public.bank_picks b where b.user_id = u.id),
         (select count(*) from public.academy_activity x where x.user_id = u.id and x.at > now() - interval '7 days')
  from ppl p left join auth.users u on lower(u.email) = p.em
  where public.is_academy_admin()
  order by p.adm desc, p.em;
$$;
-- 원장: 선생님 넣기(이름 바꾸기도 이것으로) / 빼기
create or replace function public.academy_member_add(p_email text, p_name text default '')
returns void language plpgsql volatile security definer set search_path = public, auth as $$
declare em text := lower(trim(coalesce(p_email, '')));
begin
  perform public.academy_admin_only();
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception '이메일 형식이 아닙니다'; end if;
  insert into public.team_members (email, name) values (em, left(coalesce(trim(p_name), ''), 40))
  on conflict (email) do update set name = case when excluded.name <> '' then excluded.name else public.team_members.name end;
  update public.academy_requests set status = 'approved', decided_at = now() where lower(email) = em and status = 'pending';
  perform public.academy_audit('add', em);
end $$;
create or replace function public.academy_member_remove(p_email text)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
declare em text := lower(trim(coalesce(p_email, '')));
begin
  perform public.academy_admin_only();
  delete from public.team_members where lower(email) = em;
  perform public.academy_audit('remove', em);
end $$;
-- 원장: 원장 권한 주기/빼기 — 본인 것은 못 빼고, 원장이 한 명도 안 남게는 못 한다
create or replace function public.academy_admin_set(p_email text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public, auth as $$
declare em text := lower(trim(coalesce(p_email, ''))); me text;
begin
  perform public.academy_admin_only();
  select lower(u.email) into me from auth.users u where u.id = auth.uid();
  if p_on then
    if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception '이메일 형식이 아닙니다'; end if;
    insert into public.academy_admins (email) values (em) on conflict (email) do nothing;
    insert into public.team_members (email) values (em) on conflict (email) do nothing;   -- 원장을 빼도 선생님으로 남게
    perform public.academy_audit('admin_on', em);
  else
    if em = me then raise exception '본인의 원장 권한은 뺄 수 없습니다'; end if;
    if (select count(distinct lower(email)) from public.academy_admins where lower(email) <> em) < 1 then raise exception '원장이 한 명은 있어야 합니다'; end if;
    delete from public.academy_admins where lower(email) = em;
    perform public.academy_audit('admin_off', em);
  end if;
end $$;
-- 원장: 많이 담긴 학원 문제
create or replace function public.academy_bank_top(p_limit int default 10)
returns table(id text, n bigint, subject text, chapter text, question text)
language sql stable security definer set search_path = public, auth as $$
  select b.id, count(*), b.subject, b.chapter, left(coalesce(b.meta->>'question', ''), 120)
  from public.bank_picks k join public.bank_problems b on b.id = k.bank_id and not b.deleted
  where public.is_academy_admin()
  group by b.id, b.subject, b.chapter, b.meta
  order by count(*) desc, b.id
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

-- 원장: 선생님별 사용량(기간) — AI 호출·토큰·추정 비용(앱이 호출마다 계산한 백만분의 1달러 u), 새로 만든·고친·지운 문제, 학습지·출력, 학원 문제 담기, 로그인
create or replace function public.academy_num(d jsonb, k text)
returns bigint language sql immutable as $$
  select case when d->>k ~ '^[0-9]{1,15}$' then (d->>k)::bigint else 0 end;
$$;
create or replace function public.academy_usage(p_from timestamptz, p_to timestamptz default now())
returns table(email text, name text, role text, user_id uuid, ai_calls bigint, ai_in bigint, ai_out bigint, ai_usd_micro bigint,
              ai_team_calls bigint, p_new bigint, p_edit bigint, p_del bigint, sheets bigint, prints bigint, picks bigint,
              logins bigint, active_days bigint, n_problems bigint)
language sql stable security definer set search_path = public, auth as $$
  with lst as (
    select lower(m.email) em, m.name, false adm from public.team_members m
    union all
    select lower(a.email), '', true from public.academy_admins a
  ), ppl as (
    select em, max(name) nm, bool_or(adm) adm from lst group by em
  ), act as (
    select x.user_id, x.kind, x.detail, x.at from public.academy_activity x
    where public.is_academy_admin() and x.at >= p_from and x.at < coalesce(p_to, now())
  ), agg as (
    select a.user_id,
      sum(case when a.kind = 'ai' then public.academy_num(a.detail, 'calls') else 0 end) ai_calls,
      sum(case when a.kind = 'ai' then public.academy_num(a.detail, 'tin') else 0 end) ai_in,
      sum(case when a.kind = 'ai' then public.academy_num(a.detail, 'tout') else 0 end) ai_out,
      sum(case when a.kind = 'ai' then public.academy_num(a.detail, 'u') else 0 end) ai_u,
      sum(case when a.kind = 'ai' then public.academy_num(a.detail, 'team') else 0 end) ai_team,
      sum(case when a.kind = 'problems' then public.academy_num(a.detail, 'new') else 0 end) p_new,
      sum(case when a.kind = 'problems' then public.academy_num(a.detail, 'edit') else 0 end) p_edit,
      sum(case when a.kind = 'problems' then public.academy_num(a.detail, 'del') else 0 end) p_del,
      sum(case when a.kind = 'sheets' then greatest(public.academy_num(a.detail, 'n'), 1) else 0 end) sheets,
      count(*) filter (where a.kind = 'print') prints,
      sum(case when a.kind = 'bank' and a.detail->>'act' = 'pick' then public.academy_num(a.detail, 'n') else 0 end) picks,
      count(*) filter (where a.kind = 'login') logins,
      count(distinct (a.at at time zone 'Asia/Seoul')::date) active_days
    from act a group by a.user_id
  )
  select p.em, coalesce(p.nm, ''), case when p.adm then 'admin' else 'member' end, u.id,
         coalesce(g.ai_calls, 0), coalesce(g.ai_in, 0), coalesce(g.ai_out, 0), coalesce(g.ai_u, 0), coalesce(g.ai_team, 0),
         coalesce(g.p_new, 0), coalesce(g.p_edit, 0), coalesce(g.p_del, 0), coalesce(g.sheets, 0), coalesce(g.prints, 0),
         coalesce(g.picks, 0), coalesce(g.logins, 0), coalesce(g.active_days, 0),
         (select count(*) from public.problems q where q.user_id = u.id and not q.deleted)
  from ppl p left join auth.users u on lower(u.email) = p.em left join agg g on g.user_id = u.id
  where public.is_academy_admin()
  order by coalesce(g.ai_u, 0) desc, coalesce(g.p_new, 0) desc, p.em;
$$;

do $$ declare f text; begin
  foreach f in array array['academy_admin_only()', 'academy_audit(text, text)', 'academy_log(text, jsonb)', 'academy_activity_list(uuid, text, bigint, int)',
    'academy_request_join(text, text)', 'academy_my_request()', 'academy_requests_list()', 'academy_decide(uuid, boolean, text)',
    'academy_members()', 'academy_member_add(text, text)', 'academy_member_remove(text)', 'academy_admin_set(text, boolean)', 'academy_bank_top(int)', 'academy_usage(timestamptz, timestamptz)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('revoke execute on function public.%s from anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke execute on function public.academy_audit(text, text) from authenticated;   -- 기록 위조 방지: 다른 함수 안에서만 쓴다
end $$;

-- 새 함수를 사이트가 바로 찾도록 Supabase API 의 함수 목록을 새로 읽힌다
-- (이 줄이 없으면 'Could not find the function … in the schema cache' 가 잠깐 날 수 있다)
notify pgrst, 'reload schema';

-- ② 원장 넣기 (따옴표 안만 바꿔서 [Run]) ────────────────────────────────
-- insert into public.academy_admins (email) values ('원장-이메일@example.com') on conflict (email) do nothing;

-- 원장 빼기
-- delete from public.academy_admins where email = '원장-이메일@example.com';
-- 팀원 넣기·빼기는 team-key.sql 의 ③ 참고:
-- insert into public.team_members (email) values ('teacher1@example.com') on conflict (email) do nothing;
-- delete from public.team_members where email = 'teacher1@example.com';
