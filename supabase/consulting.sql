-- 스터디피크 진단 컨설팅(/consulting/) — 가입자·주문·문항 생성 작업·문항·응시 기록
--
-- 수학 랩과 같은 Supabase 프로젝트를 쓴다(표 이름 앞에 cs_). 적용: Supabase 대시보드 → SQL Editor → 전체 붙여넣기 → [Run].
-- 여러 번 실행해도 안전하다(if not exists / or replace).
--
-- 누가 무엇을 볼 수 있나(RLS)
--   학생: 자기 프로필·주문·작업 진행 상황·응시 기록. 문항 표(cs_items)는 직접 못 읽는다 — 정답이 있어서.
--         응시 화면은 cs_start_exam()으로 정답 없는 문항을, 리포트는 cs_get_report()로 제출 뒤에만 정답을 받는다.
--   운영진: cs_profiles.role = 'admin' 이거나 수학 랩 팀원(team_members)이면 전부 읽고, 주문·작업·프로필을 고칠 수 있다.
--   서버(Edge Function, service_role): 결제 승인·문항 생성이 RLS를 건너뛰고 쓴다.

-- ───────────────────────── 1. 프로필 ─────────────────────────
create table if not exists public.cs_profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null default '',
  name       text not null default '',
  phone      text not null default '',
  grade      text not null default '',         -- m1~m3, h1~h3
  role       text not null default 'student' check (role in ('student','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 가입하면 프로필 행을 만든다(가입 폼의 name·phone·grade는 user_metadata로 들어온다)
create or replace function public.cs_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.cs_profiles (id, email, name, phone, grade)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data->>'name', ''),
          coalesce(new.raw_user_meta_data->>'phone', ''), coalesce(new.raw_user_meta_data->>'grade', ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists cs_on_auth_user_created on auth.users;
create trigger cs_on_auth_user_created after insert on auth.users
  for each row execute function public.cs_handle_new_user();

-- 이미 있던 계정(수학 랩 사용자)도 프로필을 갖게 한다
insert into public.cs_profiles (id, email)
  select id, coalesce(email, '') from auth.users on conflict (id) do nothing;

-- 운영진인가: role = admin 이거나 수학 랩 팀원(team-key.sql의 is_team_member)
create or replace function public.cs_is_admin() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from public.cs_profiles p where p.id = auth.uid() and p.role = 'admin')
      or coalesce(public.is_team_member(), false);
$$;
revoke all on function public.cs_is_admin() from public;
grant execute on function public.cs_is_admin() to authenticated;

-- ───────────────────────── 2. 주문 ─────────────────────────
create or replace function public.cs_order_no() returns text language sql volatile as $$
  select 'SP' || to_char(now() at time zone 'Asia/Seoul', 'YYMMDD') || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
$$;

create table if not exists public.cs_orders (
  id         uuid primary key default gen_random_uuid(),
  order_no   text not null unique default public.cs_order_no(),   -- 토스 orderId로도 쓴다
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  spec       jsonb not null,                       -- {grade, subj, curr, level, difficulty, areas:[id…], summary}
  title      text not null default '',             -- 주문명(토스 orderName) 예: 고2 수학 · 미적분Ⅰ 전체 30문항
  n_items    int  not null default 0,
  est_min    int  not null default 0,
  amount     int  not null check (amount >= 0),
  status     text not null default 'pending'
             check (status in ('pending','paid','generating','ready','in_progress','submitted','failed','cancelled','refunded')),
  payment    jsonb,                                -- 토스 승인 응답 요약
  paid_at    timestamptz,
  refund     jsonb,
  note       text not null default '',             -- 운영진 메모
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cs_orders_user_idx on public.cs_orders (user_id, created_at desc);
create index if not exists cs_orders_status_idx on public.cs_orders (status, created_at desc);

-- ───────────────────────── 3. 문항 생성 작업(영역 하나 = 작업 하나) ─────────────────────────
create table if not exists public.cs_jobs (
  id         bigserial primary key,
  order_id   uuid not null references public.cs_orders(id) on delete cascade,
  area_id    text not null,
  area_name  text not null,
  group_name text not null default '',
  n          int  not null,
  status     text not null default 'pending' check (status in ('pending','running','done','failed')),
  error      text not null default '',
  attempts   int  not null default 0,
  model      text not null default '',
  usage      jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cs_jobs_order_idx on public.cs_jobs (order_id, id);

-- ───────────────────────── 4. 문항 ─────────────────────────
create table if not exists public.cs_items (
  id         bigserial primary key,
  order_id   uuid not null references public.cs_orders(id) on delete cascade,
  job_id     bigint references public.cs_jobs(id) on delete set null,
  area_id    text not null,
  area_name  text not null,
  group_name text not null default '',
  seq        int  not null,
  body       jsonb not null,   -- {type:'mc'|'short', stem, passage?, choices:[…5], answer, explanation, concept, difficulty}
  created_at timestamptz not null default now()
);
create index if not exists cs_items_order_idx on public.cs_items (order_id, seq);

-- ───────────────────────── 5. 응시 기록 ─────────────────────────
create table if not exists public.cs_attempts (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null unique references public.cs_orders(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  responses    jsonb not null default '{}'::jsonb,   -- { "<item id>": {choice, sec, conf} }
  result       jsonb,
  created_at   timestamptz not null default now()
);

-- updated_at 자동 갱신
create or replace function public.cs_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists cs_orders_touch on public.cs_orders;
create trigger cs_orders_touch before update on public.cs_orders for each row execute function public.cs_touch();
drop trigger if exists cs_jobs_touch on public.cs_jobs;
create trigger cs_jobs_touch before update on public.cs_jobs for each row execute function public.cs_touch();
drop trigger if exists cs_profiles_touch on public.cs_profiles;
create trigger cs_profiles_touch before update on public.cs_profiles for each row execute function public.cs_touch();

-- ───────────────────────── 6. RLS ─────────────────────────
alter table public.cs_profiles enable row level security;
alter table public.cs_orders   enable row level security;
alter table public.cs_jobs     enable row level security;
alter table public.cs_items    enable row level security;
alter table public.cs_attempts enable row level security;

drop policy if exists "own or admin read" on public.cs_profiles;
create policy "own or admin read" on public.cs_profiles for select to authenticated
  using (id = auth.uid() or public.cs_is_admin());
drop policy if exists "admin update" on public.cs_profiles;
create policy "admin update" on public.cs_profiles for update to authenticated
  using (public.cs_is_admin()) with check (public.cs_is_admin());
-- 본인 수정은 cs_update_profile()로만(역할은 못 바꾼다)

drop policy if exists "own or admin read" on public.cs_orders;
create policy "own or admin read" on public.cs_orders for select to authenticated
  using (user_id = auth.uid() or public.cs_is_admin());
drop policy if exists "own insert pending" on public.cs_orders;
create policy "own insert pending" on public.cs_orders for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "admin update" on public.cs_orders;
create policy "admin update" on public.cs_orders for update to authenticated
  using (public.cs_is_admin()) with check (public.cs_is_admin());

drop policy if exists "own or admin read" on public.cs_jobs;
create policy "own or admin read" on public.cs_jobs for select to authenticated
  using (public.cs_is_admin() or exists (select 1 from public.cs_orders o where o.id = order_id and o.user_id = auth.uid()));
drop policy if exists "admin update" on public.cs_jobs;
create policy "admin update" on public.cs_jobs for update to authenticated
  using (public.cs_is_admin()) with check (public.cs_is_admin());

drop policy if exists "admin read" on public.cs_items;
create policy "admin read" on public.cs_items for select to authenticated using (public.cs_is_admin());
drop policy if exists "admin write" on public.cs_items;
create policy "admin write" on public.cs_items for all to authenticated
  using (public.cs_is_admin()) with check (public.cs_is_admin());

drop policy if exists "own or admin read" on public.cs_attempts;
create policy "own or admin read" on public.cs_attempts for select to authenticated
  using (user_id = auth.uid() or public.cs_is_admin());

-- ───────────────────────── 7. 학생용 함수 ─────────────────────────
-- 프로필이 없으면 만들고 돌려준다(로그인 뒤 내 페이지가 부른다)
create or replace function public.cs_ensure_profile() returns public.cs_profiles
language plpgsql security definer set search_path = public, auth as $$
declare r public.cs_profiles;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.cs_profiles (id, email) select u.id, coalesce(u.email, '') from auth.users u where u.id = auth.uid()
    on conflict (id) do nothing;
  select * into r from public.cs_profiles where id = auth.uid();
  return r;
end $$;

create or replace function public.cs_update_profile(p_name text, p_phone text, p_grade text) returns public.cs_profiles
language plpgsql security definer set search_path = public as $$
declare r public.cs_profiles;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.cs_profiles set name = left(coalesce(p_name, ''), 40), phone = left(coalesce(p_phone, ''), 20), grade = left(coalesce(p_grade, ''), 4)
    where id = auth.uid() returning * into r;
  return r;
end $$;

-- 응시 시작: 주문이 내 것이고 ready/in_progress이면 응시 기록을 만들고, 정답 없는 문항 목록을 준다
create or replace function public.cs_start_exam(p_order uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.cs_orders; a public.cs_attempts; items jsonb;
begin
  select * into o from public.cs_orders where id = p_order;
  if o.id is null or o.user_id <> auth.uid() then raise exception 'order not found'; end if;
  if o.status not in ('ready', 'in_progress') then raise exception 'exam not available: %', o.status; end if;
  insert into public.cs_attempts (order_id, user_id) values (o.id, o.user_id) on conflict (order_id) do nothing;
  select * into a from public.cs_attempts where order_id = o.id;
  if a.submitted_at is not null then raise exception 'already submitted'; end if;
  if o.status = 'ready' then update public.cs_orders set status = 'in_progress' where id = o.id; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'seq', i.seq, 'area_id', i.area_id, 'area_name', i.area_name, 'group_name', i.group_name,
            'type', i.body->>'type', 'stem', i.body->>'stem', 'passage', i.body->'passage', 'passage_title', i.body->'passage_title', 'choices', i.body->'choices') order by i.seq), '[]'::jsonb)
    into items from public.cs_items i where i.order_id = o.id;
  return jsonb_build_object('order', jsonb_build_object('id', o.id, 'order_no', o.order_no, 'title', o.title, 'n_items', o.n_items, 'est_min', o.est_min, 'spec', o.spec),
                            'attempt', jsonb_build_object('started_at', a.started_at, 'responses', a.responses), 'items', items);
end $$;

-- 중간 저장(브라우저를 닫아도 이어서 풀 수 있게)
create or replace function public.cs_save_progress(p_order uuid, p_responses jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.cs_attempts set responses = coalesce(p_responses, '{}'::jsonb)
    where order_id = p_order and user_id = auth.uid() and submitted_at is null;
  return found;
end $$;

-- 제출·채점: 영역별 정답률, 확신도별 정답률, 문항별 시간을 계산해 저장한다
create or replace function public.cs_submit_attempt(p_order uuid, p_responses jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.cs_orders; a public.cs_attempts; it record; r jsonb; ans text; ch text; ok boolean; sec numeric; conf text;
        n int := 0; c int := 0; tot_sec numeric := 0; exp_sec numeric; items jsonb := '[]'::jsonb; by_area jsonb; by_conf jsonb; res jsonb;
begin
  select * into o from public.cs_orders where id = p_order;
  if o.id is null or o.user_id <> auth.uid() then raise exception 'order not found'; end if;
  select * into a from public.cs_attempts where order_id = o.id;
  if a.id is null then raise exception 'exam not started'; end if;
  if a.submitted_at is not null then return a.result; end if;
  exp_sec := case when o.n_items > 0 then o.est_min * 60.0 / o.n_items else 120 end;
  for it in select * from public.cs_items where order_id = o.id order by seq loop
    r := coalesce(p_responses -> it.id::text, '{}'::jsonb);
    ans := lower(regexp_replace(coalesce(it.body->>'answer', ''), '\s', '', 'g'));
    ch  := lower(regexp_replace(coalesce(r->>'choice', ''), '\s', '', 'g'));
    ok  := ch <> '' and ch = ans;
    sec := coalesce((r->>'sec')::numeric, 0); conf := coalesce(r->>'conf', 'none');
    n := n + 1; if ok then c := c + 1; end if; tot_sec := tot_sec + sec;
    items := items || jsonb_build_object('id', it.id, 'seq', it.seq, 'area_id', it.area_id, 'area_name', it.area_name, 'group_name', it.group_name,
               'correct', ok, 'sec', sec, 'conf', conf, 'over', sec > exp_sec * 1.5, 'answered', ch <> '');
  end loop;
  select coalesce(jsonb_agg(x order by x->>'area_name'), '[]'::jsonb) into by_area from (
    select jsonb_build_object('area_id', e->>'area_id', 'area_name', e->>'area_name', 'group_name', e->>'group_name', 'n', count(*), 'correct', count(*) filter (where (e->>'correct')::boolean),
             'pct', round(100.0 * count(*) filter (where (e->>'correct')::boolean) / count(*)), 'sec', sum((e->>'sec')::numeric)) x
    from jsonb_array_elements(items) e group by e->>'area_id', e->>'area_name', e->>'group_name') s;
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into by_conf from (
    select e->>'conf' k, jsonb_build_object('n', count(*), 'correct', count(*) filter (where (e->>'correct')::boolean)) v
    from jsonb_array_elements(items) e group by e->>'conf') s;
  res := jsonb_build_object('n', n, 'correct', c, 'pct', case when n > 0 then round(100.0 * c / n) else 0 end, 'total_sec', tot_sec,
           'exp_sec', round(exp_sec), 'by_area', by_area, 'by_conf', by_conf, 'items', items, 'submitted_at', now());
  update public.cs_attempts set responses = coalesce(p_responses, '{}'::jsonb), result = res, submitted_at = now() where id = a.id;
  update public.cs_orders set status = 'submitted' where id = o.id;
  return res;
end $$;

-- 리포트: 제출한 뒤에만 정답·해설까지 준다(본인 또는 운영진)
create or replace function public.cs_get_report(p_order uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.cs_orders; a public.cs_attempts; items jsonb; p public.cs_profiles;
begin
  select * into o from public.cs_orders where id = p_order;
  if o.id is null or (o.user_id <> auth.uid() and not public.cs_is_admin()) then raise exception 'order not found'; end if;
  select * into a from public.cs_attempts where order_id = o.id;
  if a.id is null or a.submitted_at is null then raise exception 'not submitted'; end if;
  select * into p from public.cs_profiles where id = o.user_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'seq', i.seq, 'area_id', i.area_id, 'area_name', i.area_name, 'group_name', i.group_name,
            'body', i.body, 'response', a.responses -> i.id::text) order by i.seq), '[]'::jsonb)
    into items from public.cs_items i where i.order_id = o.id;
  return jsonb_build_object('order', jsonb_build_object('id', o.id, 'order_no', o.order_no, 'title', o.title, 'n_items', o.n_items, 'est_min', o.est_min, 'spec', o.spec, 'paid_at', o.paid_at),
                            'student', jsonb_build_object('name', p.name, 'grade', p.grade, 'email', p.email),
                            'attempt', jsonb_build_object('started_at', a.started_at, 'submitted_at', a.submitted_at), 'result', a.result, 'items', items);
end $$;

-- ───────────────────────── 8. 운영진용 함수 ─────────────────────────
create or replace function public.cs_admin_stats() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.cs_is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'orders_total', (select count(*) from public.cs_orders where status <> 'pending'),
    'orders_today', (select count(*) from public.cs_orders where status <> 'pending' and created_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),
    'revenue_total', (select coalesce(sum(amount), 0) from public.cs_orders where status in ('paid','generating','ready','in_progress','submitted')),
    'revenue_month', (select coalesce(sum(amount), 0) from public.cs_orders where status in ('paid','generating','ready','in_progress','submitted') and paid_at >= date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),
    'generating', (select count(*) from public.cs_orders where status in ('paid','generating')),
    'failed', (select count(*) from public.cs_orders where status = 'failed'),
    'ready', (select count(*) from public.cs_orders where status in ('ready','in_progress')),
    'submitted', (select count(*) from public.cs_orders where status = 'submitted'),
    'users', (select count(*) from public.cs_profiles),
    'by_status', (select coalesce(jsonb_object_agg(status, c), '{}'::jsonb) from (select status, count(*) c from public.cs_orders group by status) s));
end $$;

-- 운영진 주문 목록(프로필 합쳐서). 상태·검색어·개수
create or replace function public.cs_admin_orders(p_status text default null, p_q text default null, p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.cs_is_admin() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb) from (
    select o.id, o.order_no, o.user_id, o.title, o.n_items, o.est_min, o.amount, o.status, o.paid_at, o.created_at, o.updated_at, o.note, o.spec, o.payment, o.refund,
           p.name as user_name, p.email as user_email, p.phone as user_phone, p.grade as user_grade,
           (select count(*) from public.cs_jobs j where j.order_id = o.id) as jobs_total,
           (select count(*) from public.cs_jobs j where j.order_id = o.id and j.status = 'done') as jobs_done,
           (select count(*) from public.cs_jobs j where j.order_id = o.id and j.status = 'failed') as jobs_failed,
           (select count(*) from public.cs_items i where i.order_id = o.id) as items_count,
           (select a.result -> 'pct' from public.cs_attempts a where a.order_id = o.id) as score_pct,
           (select a.submitted_at from public.cs_attempts a where a.order_id = o.id) as submitted_at
    from public.cs_orders o left join public.cs_profiles p on p.id = o.user_id
    where (p_status is null or p_status = '' or o.status = p_status)
      and (p_q is null or p_q = '' or o.order_no ilike '%' || p_q || '%' or p.name ilike '%' || p_q || '%' or p.email ilike '%' || p_q || '%' or o.title ilike '%' || p_q || '%')
    order by o.created_at desc limit greatest(1, least(p_limit, 500))) x);
end $$;

create or replace function public.cs_admin_users(p_q text default null, p_limit int default 200) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.cs_is_admin() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb) from (
    select p.id, p.email, p.name, p.phone, p.grade, p.role, p.created_at,
           (select count(*) from public.cs_orders o where o.user_id = p.id and o.status <> 'pending') as orders,
           (select coalesce(sum(amount), 0) from public.cs_orders o where o.user_id = p.id and o.status in ('paid','generating','ready','in_progress','submitted')) as spent,
           (select max(created_at) from public.cs_orders o where o.user_id = p.id) as last_order_at
    from public.cs_profiles p
    where (p_q is null or p_q = '' or p.name ilike '%' || p_q || '%' or p.email ilike '%' || p_q || '%' or p.phone ilike '%' || p_q || '%')
    order by p.created_at desc limit greatest(1, least(p_limit, 1000))) x);
end $$;

grant execute on function public.cs_ensure_profile(), public.cs_update_profile(text, text, text), public.cs_start_exam(uuid),
  public.cs_save_progress(uuid, jsonb), public.cs_submit_attempt(uuid, jsonb), public.cs_get_report(uuid),
  public.cs_admin_stats(), public.cs_admin_orders(text, text, int), public.cs_admin_users(text, int) to authenticated;
revoke execute on function public.cs_ensure_profile(), public.cs_update_profile(text, text, text), public.cs_start_exam(uuid),
  public.cs_save_progress(uuid, jsonb), public.cs_submit_attempt(uuid, jsonb), public.cs_get_report(uuid),
  public.cs_admin_stats(), public.cs_admin_orders(text, text, int), public.cs_admin_users(text, int) from anon;

-- 운영진 지정: 대표 계정 이메일로 (Supabase 대시보드 SQL Editor에서)
-- update public.cs_profiles set role = 'admin' where email = 'owner@example.com';
-- (수학 랩 team_members에 있는 이메일은 지정하지 않아도 운영진으로 취급된다)
