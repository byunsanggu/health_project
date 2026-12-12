-- 볼륨 코치 — 주간 리그
--
-- Supabase → SQL Editor → New query → 전체 복사 → Run. 여러 번 돌려도 안전합니다.
-- schema.friends.sql을 먼저 돌릴 필요는 없습니다(친구 표를 쳐다보지 않습니다).
--
-- ──────────────────────────────────────────────────────────────
-- 무엇이 오가는가
-- ──────────────────────────────────────────────────────────────
--
-- 같은 단계 사람 열다섯이 한 조입니다. 같은 조 사람에게 보이는 것은 **별명 · 이번 주 점수 · 약속을
-- 지켰는지(✓)** 셋뿐입니다. 무게도 종목도 체중도 통증도 이 표들에는 칸이 없습니다.
--
-- 점수는 폰이 계산해서 올립니다(src/engine/league.ts). 서버가 운동 기록을 뒤져 점수를 만들지 않습니다 —
-- 그러려면 서버가 records를 읽어야 하고, 그 통로를 열지 않는 것이 이 설계의 요점입니다. 그래서 이 스키마는
-- records 표를 아예 쳐다보지 않습니다.
--
-- 폰이 올리는 것은 넷: 주 · 점수 · 약속을 지켰는지 · 내려가지 않는 주인지. 마지막 것은 서버에만 두고
-- 누구에게도 보이지 않습니다(가볍게 하는 주 · 아픈 주 · 처음 참여한 주 중 무엇인지는 보내지도 않습니다).
--
-- 점수는 그 주 그날(서울 날짜)까지 나올 수 있는 만큼만 받습니다(league_points_ceiling — 월요일 500 … 일요일 740).
-- 넘게 올리면 거절하지 않고 그날 상한으로 맞춰 넣습니다. 막는 것은 주 초 부풀리기뿐입니다.
--
-- 판정(오르기 · 그대로 · 내려가기)은 league_outcome 하나가 합니다. 앱의 엔진(league.ts leagueOutcome)과
-- **똑같아야** 하고, schema.league.test.sql의 사례 표로 둘을 같이 시험합니다.

-- ──────────────────────────────────────────────────────────────
-- 사람
-- ──────────────────────────────────────────────────────────────

create table if not exists public.league_members (
  user_id   uuid primary key references auth.users on delete cascade,
  /*
   * 같은 조 사람에게 보이는 별명. 친구 별명(profiles.display_name)과 같은 규칙이다 —
   * src/engine/nickname.ts와도 같다. anon 키로 앱을 거치지 않고 쏠 수 있으니 마지막 방어선은 여기다.
   */
  nickname  text not null
    constraint league_nickname_len check (char_length(nickname) between 2 and 12)
    constraint league_nickname_shape
      check (nickname ~ '^[가-힣A-Za-z0-9](_?[가-힣A-Za-z0-9])*$')
    constraint league_nickname_not_digits check (nickname !~ '^[0-9]+$')
    constraint league_nickname_not_phone
      check (replace(nickname, '_', '') !~ '01[016789][0-9]{6,8}')
    constraint league_nickname_not_reserved
      check (lower(replace(nickname, '_', '')) !~
        '(운영자|관리자|고객센터|볼륨코치|공식|admin|official|support|root|system|staff)'),
  /* 0 = 동네 대회 · 브론즈 … 23 = 레전드 · 골드 (무대 8 × 칸 3) */
  step      smallint not null default 0 check (step between 0 and 23),
  gold      integer not null default 0 check (gold >= 0),
  silver    integer not null default 0 check (silver >= 0),
  bronze    integer not null default 0 check (bronze >= 0),
  joined_at timestamptz not null default now()
);

-- ──────────────────────────────────────────────────────────────
-- 한 주 — 조 · 점수
-- ──────────────────────────────────────────────────────────────

create table if not exists public.league_weeks (
  user_id      uuid not null references public.league_members on delete cascade,
  -- 그 주의 월요일(서울 시각)
  week_start   date not null check (extract(isodow from week_start) = 1),
  group_id     uuid not null,
  -- 그 주의 단계. 같은 조는 같은 단계다
  step         smallint not null check (step between 0 and 23),
  -- 한 주 만점 740 = 약속 400 + 세트 하루 40 × 7 + 늘어난 세트 60 (league.ts LEAGUE_MAX_POINTS)
  points       smallint not null default 0 check (points between 0 and 740),
  promise_kept boolean not null default false,
  -- 내려가지 않는 주인가. 서버에만 있고 아무에게도 보이지 않는다
  protected    boolean not null default false,
  /*
   * 그 점수에 닿은 때. 같은 점수면 먼저 닿은 사람이 앞이다. 점수가 바뀔 때만 서버가 적는다(아래 트리거) —
   * 사람이 고치지 못한다. 아직 한 번도 안 올렸으면 비어 있다(같은 점수에서 맨 뒤).
   */
  updated_at   timestamptz,
  primary key (user_id, week_start)
);

create index if not exists league_weeks_group on public.league_weeks (week_start, group_id);

-- ──────────────────────────────────────────────────────────────
-- 지난 주 결과
-- ──────────────────────────────────────────────────────────────

create table if not exists public.league_results (
  user_id     uuid not null references public.league_members on delete cascade,
  week_start  date not null,
  step_before smallint not null check (step_before between 0 and 23),
  step_after  smallint not null check (step_after between 0 and 23),
  rank        smallint not null check (rank between 1 and 15),
  group_size  smallint not null check (group_size between 1 and 15),
  medal       text check (medal in ('gold', 'silver', 'bronze')),
  /* 그대로 남은 까닭 — 약속을 지킴 · 내려가지 않는 주 · 맨 아래 · 맨 위 · 0점 */
  held        text check (held in ('kept', 'protected', 'bottom', 'top', 'noPoints')),
  created_at  timestamptz not null default now(),
  primary key (user_id, week_start)
);

-- ──────────────────────────────────────────────────────────────
-- 누가 무엇을 읽고 쓰나
-- ──────────────────────────────────────────────────────────────
--
-- 표는 **내 줄만** 읽는다. 같은 조 사람의 별명 · 점수는 league_my_week 함수만 대신 읽어 준다 — RLS는
-- 줄 단위라 칸을 골라 막지 못한다. "같은 조면 읽어도 된다"는 정책을 열면 protected(아픈 주일 수 있다)와
-- 단계 · 시각까지 같이 열린다.
--
-- 쓰기는 이번 주 내 줄의 점수 · 약속 · 내려가지 않는 주 세 칸뿐이다(칸 권한 + 정책). 조 · 단계 · 시각은
-- 함수(security definer)만 바꾼다.

alter table public.league_members enable row level security;
alter table public.league_weeks   enable row level security;
alter table public.league_results enable row level security;

revoke all on public.league_members, public.league_weeks, public.league_results from anon;
revoke insert, update, delete on public.league_members, public.league_weeks, public.league_results from authenticated;
grant select on public.league_members, public.league_weeks, public.league_results to authenticated;
grant update (points, promise_kept, protected) on public.league_weeks to authenticated;

drop policy if exists league_members_own on public.league_members;
create policy league_members_own on public.league_members
  for select using (auth.uid() = user_id);

drop policy if exists league_results_own on public.league_results;
create policy league_results_own on public.league_results
  for select using (auth.uid() = user_id);

/** 이번 주 월요일 — 서울 시각. 결과는 월요일 0시에 넘어간다. */
create or replace function public.league_current_week()
returns date
language sql
stable
set search_path = public
as $$
  select date_trunc('week', now() at time zone 'Asia/Seoul')::date;
$$;

/*
 * 그 주 그 시각까지 올릴 수 있는 점수 — 앱의 엔진(league.ts leaguePointsCeiling)과 똑같다.
 *
 *   며칠째 = 서울 날짜로 그 주 월요일이 1 … 일요일이 7(주가 오기 전이면 1, 지난 주면 7)
 *   상한   = min(740, 400 + 40 × 며칠째 + 60)  — 월 500 · 화 540 · 수 580 · 목 620 · 금 660 · 토 700 · 일 740
 *
 * 약속 400은 통째로 둔다(하루 두 번 운동한 날은 약속을 두 번 셀 수 있고, 하루치 약속 점수는 약속 횟수에 달렸는데 서버는
 * 그 횟수를 모른다 — 횟수를 보내게 하지 않는다). 세트 40은 하루치라 지난 날만큼, 늘어난 세트 60은 하루에 다 받을 수
 * 있어 통째로. 이것이 막는 것은 "월요일 아침에 740점"이다 — 고친 앱이 그날의 상한까지 올리는 것은 못 막는다.
 */
create or replace function public.league_points_ceiling(week date, at timestamptz)
returns integer
language sql
immutable
set search_path = public
as $$
  select least(740, 400 + 40 * greatest(1, least(7, ((at at time zone 'Asia/Seoul')::date - week) + 1)) + 60);
$$;

drop policy if exists league_weeks_own_read on public.league_weeks;
create policy league_weeks_own_read on public.league_weeks
  for select using (auth.uid() = user_id);

-- 지난 주 줄은 고치지 못한다 — 결과가 난 뒤에 점수를 올려 순위를 바꾸면 안 된다
drop policy if exists league_weeks_own_write on public.league_weeks;
create policy league_weeks_own_write on public.league_weeks
  for update
  using (auth.uid() = user_id and week_start = public.league_current_week())
  with check (auth.uid() = user_id and week_start = public.league_current_week());

/*
 * 점수를 고치는 모든 길(league_put_week · 표에 직접 update)이 여기를 지난다.
 *
 * 1. 그날의 상한(league_points_ceiling)을 넘는 점수는 **상한으로 맞춘다** — 거절하지 않는다. 정직한 폰도 시계가
 *    어긋나면(다른 나라 시간대 · 틀린 시계) 상한을 조금 넘을 수 있는데, 거절하면 약속 ✓ · 내려가지 않는 주까지 통째로
 *    안 올라가고 앱은 다시 보내기를 되풀이한다. 맞춰 넣으면 정직한 몫은 그대로 들어가고 부풀린 몫만 버려진다.
 *    740을 넘는 값을 맞춰 넣던 league_put_week와도 같은 태도다.
 * 2. 점수에 닿은 때는 서버가 적는다. 점수가 바뀔 때만 — 같은 점수를 다시 올렸다고 늦게 닿은 사람이 되면 안 된다.
 *    사람이 이 칸을 직접 적어도(칸 권한이 없어 막히지만) 여기서 덮는다. 한 번도 점수가 안 오른 줄은 비어 있다 —
 *    league_rollover는 그런 사람을 다음 주 조에 넣지 않는다.
 *
 * 한 트리거 안에서 순서대로 한다(맞춘 점수로 바뀌었는지를 본다). 지난 주 줄은 상한이 740이라 맞출 것이 없고, 애초에
 * 사람은 지난 주 줄을 고치지 못한다(아래 정책).
 */
create or replace function public.league_weeks_stamp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.points := least(new.points, public.league_points_ceiling(new.week_start, now()));
  if new.points is distinct from old.points then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end
$$;

drop trigger if exists league_weeks_stamp on public.league_weeks;
create trigger league_weeks_stamp before update on public.league_weeks
  for each row execute function public.league_weeks_stamp();

-- ──────────────────────────────────────────────────────────────
-- 판정 — 엔진(league.ts leagueOutcome)과 똑같다
-- ──────────────────────────────────────────────────────────────

/*
 *   1~3위(조가 다섯 명보다 작으면 1위만) — 금 · 은 · 동메달, 한 칸 오른다. 맨 위(23)면 메달만. 0점이면 둘 다 없다.
 *   4~10위 — 그대로.
 *   11~15위 — 한 칸 내려간다. 다만 약속을 지켰으면 · 내려가지 않는 주면 · 이미 맨 아래(0)면 그대로.
 *   조가 다섯 명보다 작으면 아무도 내려가지 않는다.
 */
create or replace function public.league_outcome(
  p_rank integer, p_size integer, p_step integer, p_points integer, p_kept boolean, p_protected boolean,
  out step_after smallint, out medal text, out held text
)
language plpgsql
immutable
set search_path = public
as $$
declare
  size  integer := greatest(1, least(15, coalesce(p_size, 1)));
  r     integer := greatest(1, least(size, coalesce(p_rank, 1)));
  s     integer := greatest(0, least(23, coalesce(p_step, 0)));
  up_to integer := case when size >= 5 then 3 else 1 end;
begin
  step_after := s;
  medal := null;
  held := null;
  if r <= up_to then
    if coalesce(p_points, 0) <= 0 then
      held := 'noPoints';
      return;
    end if;
    medal := (array['gold', 'silver', 'bronze'])[r];
    if s >= 23 then held := 'top'; else step_after := s + 1; end if;
    return;
  end if;
  if size >= 5 and r >= 11 then
    if coalesce(p_kept, false) then held := 'kept';
    elsif coalesce(p_protected, false) then held := 'protected';
    elsif s <= 0 then held := 'bottom';
    else step_after := s - 1;
    end if;
  end if;
end
$$;

-- ──────────────────────────────────────────────────────────────
-- 앱이 부르는 것
-- ──────────────────────────────────────────────────────────────

/*
 * 참여 — 이번 주 내 단계의 조 중 자리가 있는 곳(15명 미만)에 넣고, 없으면 새 조를 만든다.
 *
 * 이미 회원이면 별명만 바꾸고 단계 · 메달은 그대로 둔다. 이번 주 조가 이미 있으면 그대로 둔다. 한동안 안
 * 올려서 이번 주 조에서 빠졌던 사람도(league_rollover가 안 올린 사람은 다음 주 조에 넣지 않는다) 이걸로
 * 다시 들어온다 — 앱이 이번 주 줄이 없으면 알아서 부른다.
 *
 * security definer인 이유: 조의 사람 수를 세려면 남의 줄을 봐야 한다. 안에서 반드시 auth.uid()만 넣는다.
 */
create or replace function public.league_join(name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := btrim(regexp_replace(coalesce(name, ''), '\s+', '_', 'g'));
  wk    date := public.league_current_week();
  me    public.league_members%rowtype;
  grp   uuid;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'reason', 'signedOut');
  end if;
  -- 길면 자르지 않고 거절한다(set_my_profile과 같다)
  if char_length(clean) < 2 or char_length(clean) > 12 then
    return jsonb_build_object('ok', false, 'reason', 'badName');
  end if;

  -- 두 사람이 동시에 들어와 한 조가 16명이 되지 않게
  perform pg_advisory_xact_lock(hashtext('league_join'));

  begin
    insert into public.league_members (user_id, nickname) values (auth.uid(), clean)
    on conflict (user_id) do update set nickname = excluded.nickname;
  exception when check_violation then
    return jsonb_build_object('ok', false, 'reason', 'badName');
  end;
  select * into me from public.league_members where user_id = auth.uid();

  select group_id into grp from public.league_weeks
    where user_id = auth.uid() and week_start = wk;
  if grp is null then
    select w.group_id into grp from public.league_weeks w
      where w.week_start = wk and w.step = me.step
      group by w.group_id
      having count(*) < 15
      order by count(*) desc, w.group_id
      limit 1;
    if grp is null then grp := gen_random_uuid(); end if;
    insert into public.league_weeks (user_id, week_start, group_id, step)
    values (auth.uid(), wk, grp, me.step);
  end if;

  return jsonb_build_object('ok', true, 'nickname', me.nickname, 'step', me.step, 'week', wk);
end
$$;

/** 그만두기 — 내 리그 줄을 전부 지운다(회원 · 주 · 결과). 같은 조 사람 화면에서도 바로 빠진다. 앱의 전부 삭제도 이걸 부른다. */
create or replace function public.league_leave()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  delete from public.league_results where user_id = auth.uid();
  delete from public.league_weeks where user_id = auth.uid();
  delete from public.league_members where user_id = auth.uid();
end
$$;

/*
 * 이번 주 점수 올리기 — 주 · 점수 · 약속을 지켰는지 · 내려가지 않는 주인지, 이 넷뿐이다.
 *
 * security invoker라 위의 정책이 그대로 막는다: 내 줄 · 이번 주만. 점수는 0..740으로 맞추고(표의 check가 한 번 더
 * 본다), 그날의 상한(league_points_ceiling — 월요일 500 … 일요일 740)은 트리거가 맞춘다. 표에 직접 update해도 같다.
 */
create or replace function public.league_put_week(week date, week_points integer, kept boolean, is_protected boolean)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then return false; end if;
  update public.league_weeks
    set points = greatest(0, least(740, coalesce(week_points, 0))),
        promise_kept = coalesce(kept, false),
        protected = coalesce(is_protected, false)
    where user_id = auth.uid() and week_start = week;
  return found;
end
$$;

/*
 * 내 조 표 — 순위 · 별명 · 점수 · 약속(✓) · 나인지. 이것 말고는 아무것도 내주지 않는다(단계 · 내려가지 않는 주 ·
 * 시각 · 남의 id 없음).
 *
 * security definer인 이유: 같은 조 사람의 별명 · 점수를 읽어야 한다. 그렇다고 표를 열면 칸을 골라 막지
 * 못한다. 그래서 표는 닫아 두고 이 함수만 대신 읽는다. 안에서 반드시 auth.uid()의 조로만 거른다.
 */
create or replace function public.league_my_week(week date)
returns table (rank smallint, nickname text, points smallint, promise_kept boolean, is_me boolean)
language sql
security definer
stable
set search_path = public
as $$
  with mine as (
    select group_id from public.league_weeks where user_id = auth.uid() and week_start = week
  )
  select (row_number() over (order by w.points desc, w.updated_at asc nulls last, w.user_id))::smallint,
         m.nickname, w.points, w.promise_kept, w.user_id = auth.uid()
  from public.league_weeks w
  join mine on mine.group_id = w.group_id
  join public.league_members m on m.user_id = w.user_id
  where w.week_start = week
  order by 1;
$$;

/** 내 리그 — 별명 · 단계 · 메달 · 이번 주 조가 있는지 · 마지막 결과. 내 줄만 읽는다(security invoker). */
create or replace function public.league_me()
returns jsonb
language sql
security invoker
stable
set search_path = public
as $$
  select case when m.user_id is null then jsonb_build_object('joined', false) else jsonb_build_object(
    'joined', true,
    'nickname', m.nickname,
    'step', m.step,
    'gold', m.gold, 'silver', m.silver, 'bronze', m.bronze,
    'joinedAt', m.joined_at,
    'week', public.league_current_week(),
    'placed', exists (select 1 from public.league_weeks w
                      where w.user_id = m.user_id and w.week_start = public.league_current_week()),
    'lastResult', (select jsonb_build_object(
        'week', r.week_start, 'stepBefore', r.step_before, 'stepAfter', r.step_after,
        'rank', r.rank, 'groupSize', r.group_size, 'medal', r.medal, 'held', r.held)
      from public.league_results r where r.user_id = m.user_id
      order by r.week_start desc limit 1)
  ) end
  from (select 1) one
  left join public.league_members m on m.user_id = auth.uid();
$$;

-- ──────────────────────────────────────────────────────────────
-- 한 주 마감 — 예약해서 부른다(월요일 0시 5분, 서울)
-- ──────────────────────────────────────────────────────────────

/*
 * 지난 주를 닫는다.
 *
 *   1. 조마다 순위를 매긴다(점수 높은 순 · 먼저 닿은 순 · id).
 *   2. league_outcome으로 판정해 결과를 적는다. 처음 참여한 주(joined_at이 그 주)는 내려가지 않는 주로 친다.
 *   3. 회원의 단계를 옮기고 메달을 더한다.
 *   4. 다음 주 조를 만든다 — 단계마다 섞어서 15명씩(사람 수가 고르게 나뉘게). 지난 주에 한 번도 안 올린 사람은
 *      넣지 않는다(회원은 그대로다 — 다시 앱을 열면 league_join으로 들어온다). 빈자리만 채우는 유령 조를 막는다.
 *
 * 두 번 불러도 한 번만 한다(결과가 이미 있으면 그대로 돌아간다). 앞으로 올 주는 닫지 않는다.
 * 사람이 부르는 함수가 아니다 — 아래에서 anon · authenticated의 실행 권한을 거둔다.
 */
create or replace function public.league_rollover(week date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  wk     date := coalesce(week, public.league_current_week() - 7);
  salt   text := gen_random_uuid()::text;
  ranked integer;
  placed integer;
begin
  if extract(isodow from wk) <> 1 then
    return jsonb_build_object('ok', false, 'reason', 'notMonday');
  end if;
  if wk > public.league_current_week() then
    return jsonb_build_object('ok', false, 'reason', 'future');
  end if;
  if exists (select 1 from public.league_results r where r.week_start = wk) then
    return jsonb_build_object('ok', false, 'reason', 'done');
  end if;

  with ranked_rows as (
    select w.user_id, w.step, w.points, w.promise_kept,
           (w.protected or (m.joined_at at time zone 'Asia/Seoul')::date >= wk) as prot,
           row_number() over (partition by w.group_id
             order by w.points desc, w.updated_at asc nulls last, w.user_id) as rnk,
           count(*) over (partition by w.group_id) as size
    from public.league_weeks w
    join public.league_members m on m.user_id = w.user_id
    where w.week_start = wk
  )
  insert into public.league_results (user_id, week_start, step_before, step_after, rank, group_size, medal, held)
  select r.user_id, wk, r.step, o.step_after, least(r.rnk, 15), least(r.size, 15), o.medal, o.held
  from ranked_rows r
  cross join lateral public.league_outcome(r.rnk::integer, r.size::integer, r.step::integer,
    r.points::integer, r.promise_kept, r.prot) o;
  get diagnostics ranked = row_count;

  update public.league_members m
    set step = r.step_after,
        gold = m.gold + coalesce((r.medal = 'gold')::integer, 0),
        silver = m.silver + coalesce((r.medal = 'silver')::integer, 0),
        bronze = m.bronze + coalesce((r.medal = 'bronze')::integer, 0)
  from public.league_results r
  where r.user_id = m.user_id and r.week_start = wk;

  with movers as (
    select r.user_id, r.step_after as step
    from public.league_results r
    join public.league_weeks w on w.user_id = r.user_id and w.week_start = wk
    where r.week_start = wk and w.updated_at is not null
  ), numbered as (
    select user_id, step,
           row_number() over (partition by step order by random()) - 1 as rn,
           count(*) over (partition by step) as n
    from movers
  )
  insert into public.league_weeks (user_id, week_start, group_id, step)
  select user_id, wk + 7,
         md5(salt || ':' || step || ':' || (rn % ceil(n / 15.0)::bigint))::uuid,
         step
  from numbered
  on conflict (user_id, week_start) do update set step = excluded.step;
  get diagnostics placed = row_count;

  return jsonb_build_object('ok', true, 'week', wk, 'ranked', ranked, 'placed', placed);
end
$$;

-- 함수는 기본으로 아무나(PUBLIC) 부를 수 있다. 사람이 부를 것만 열고, 마감은 닫는다 — 예약(pg_cron은 postgres로 돈다)과
-- 관리자 열쇠(service_role)로만 부른다.
revoke execute on function public.league_rollover(date) from public, anon, authenticated;
grant execute on function public.league_rollover(date) to service_role;
revoke execute on function
  public.league_join(text), public.league_leave(), public.league_put_week(date, integer, boolean, boolean),
  public.league_my_week(date), public.league_me()
  from public, anon;
grant execute on function
  public.league_join(text),
  public.league_leave(),
  public.league_put_week(date, integer, boolean, boolean),
  public.league_my_week(date),
  public.league_me(),
  public.league_current_week(),
  public.league_outcome(integer, integer, integer, integer, boolean, boolean),
  public.league_points_ceiling(date, timestamptz)
  to authenticated;
