-- 주간 리그가 실제로 막을 것을 막는가 · 판정이 앱(league.ts)과 같은가.
--
--   psql -h /tmp -p 5433 -U app_user -d postgres -f server/schema.league.test.sql
--
-- 줄마다 ✓면 통과, ✗가 하나라도 있으면 틀린 것이다. 두 번 돌려도 같은 결과가 나온다.

\set QUIET on
\pset tuples_only on
\pset format unaligned

-- ── 준비: 지난 실행에서 남은 줄을 지우고, 시험용 사람을 만든다(관리자)
set role service_role;
delete from public.league_results;
delete from public.league_weeks;
delete from public.league_members;
delete from auth.users where id::text like 'a0000000-%';
insert into auth.users (id)
  select ('a0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 60) as n;
reset role;

select public.league_current_week() as wk \gset

-- ──────────────────────────────────────────────────────────────
-- 판정 — 앱의 엔진과 같은 사례 표
-- ──────────────────────────────────────────────────────────────
--
-- 아래 사례 표는 src/engine/__tests__/league.test.ts가 이 파일에서 그대로 읽어 엔진(leagueOutcome)에도 돌린다.
-- 사례를 고치면 둘이 같이 시험된다. 꼴: (순위, 조 인원, 단계, 점수, 약속 지킴, 내려가지 않는 주 → 단계, 메달, 까닭)
create temp table outcome_cases as
select * from (values
  -- cases:begin
  (1, 15, 6, 300, false, false, 7, 'gold', null::text),
  (2, 15, 6, 290, false, false, 7, 'silver', null),
  (3, 15, 6, 280, false, false, 7, 'bronze', null),
  (4, 15, 6, 270, false, false, 6, null, null),
  (10, 15, 6, 100, false, false, 6, null, null),
  (11, 15, 6, 50, false, false, 5, null, null),
  (15, 15, 6, 0, false, false, 5, null, null),
  (12, 15, 6, 200, true, false, 6, null, 'kept'),
  (13, 15, 6, 100, false, true, 6, null, 'protected'),
  (12, 15, 0, 0, true, true, 0, null, 'kept'),
  (14, 15, 0, 30, false, false, 0, null, 'bottom'),
  (1, 15, 23, 500, false, false, 23, 'gold', 'top'),
  (3, 15, 22, 400, false, false, 23, 'bronze', null),
  (1, 15, 6, 0, false, false, 6, null, 'noPoints'),
  (2, 5, 4, 100, false, false, 5, 'silver', null),
  (3, 5, 4, 100, false, false, 5, 'bronze', null),
  (5, 5, 4, 0, false, false, 4, null, null),
  (1, 4, 4, 100, false, false, 5, 'gold', null),
  (2, 4, 4, 100, false, false, 4, null, null),
  (4, 4, 4, 0, false, false, 4, null, null),
  (1, 4, 23, 90, false, false, 23, 'gold', 'top'),
  (1, 1, 0, 10, false, false, 1, 'gold', null),
  (11, 11, 3, 0, false, false, 2, null, null),
  (10, 14, 3, 0, false, false, 3, null, null),
  (14, 14, 3, 0, false, false, 2, null, null)
  -- cases:end
) as c(rnk, size, step, points, kept, prot, exp_step, exp_medal, exp_held);

select '[판정] 사례 ' || count(*) || '가지 → ' ||
  case when bool_and(o.step_after = c.exp_step and o.medal is not distinct from c.exp_medal and o.held is not distinct from c.exp_held)
    then '엔진과 같은 표 그대로 ✓' else '✗ 다른 사례가 있음' end
from outcome_cases c
cross join lateral public.league_outcome(c.rnk, c.size, c.step, c.points, c.kept, c.prot) o;

select '[판정] ✗ ' || c.rnk || '위/' || c.size || '명 단계 ' || c.step || ' → ' || o.step_after || ' ' || coalesce(o.medal, '-') || ' ' || coalesce(o.held, '-')
from outcome_cases c
cross join lateral public.league_outcome(c.rnk, c.size, c.step, c.points, c.kept, c.prot) o
where not (o.step_after = c.exp_step and o.medal is not distinct from c.exp_medal and o.held is not distinct from c.exp_held);

-- ──────────────────────────────────────────────────────────────
-- 참여
-- ──────────────────────────────────────────────────────────────

set session "test.uid" = '';
select '[참여] 로그인 안 함 → ' || (public.league_join('새벽리프터')->>'reason') ||
  case when public.league_join('새벽리프터')->>'reason' = 'signedOut' then ' ✓' else ' ✗' end;

-- 별명 규칙 — 친구 별명과 같다. 앱을 거치지 않고 쏴도 DB가 막는다
set session "test.uid" = '33333333-3333-3333-3333-333333333333';
select '[별명] ' || rpad(name, 14) || ' → ' ||
  case when public.league_join(name)->>'reason' = 'badName' then '막힘 ✓' else '✗ 통과해 버림' end
from (values
  ('가'), ('가나다라마바사아자차카타파'), ('ㅋㅋㅋ'), ('철수@짐'), ('_철수'), ('철수__형'),
  ('01012345678'), ('123456'), ('관리자'), ('볼륨_코치'), ('Admin')
) as t(name);
select '[별명] 막히면 회원이 되지 않는다 → ' ||
  case when count(*) = 0 then '0줄 ✓' else '✗ ' || count(*) || '줄' end
from public.league_members;

set session "test.uid" = '11111111-1111-1111-1111-111111111111';
select public.league_join('새벽 리프터') as joined_a \gset
select '[참여] 가 → ' || (:'joined_a'::jsonb->>'nickname') || ' · 단계 ' || (:'joined_a'::jsonb->>'step') ||
  case when (:'joined_a'::jsonb->>'ok')::boolean and (:'joined_a'::jsonb->>'step') = '0'
    and (:'joined_a'::jsonb->>'nickname') = '새벽_리프터' then ' (공백 → 밑줄, 동네 대회 · 브론즈에서 시작) ✓' else ' ✗' end;

set session "test.uid" = '22222222-2222-2222-2222-222222222222';
select public.league_join('저녁바벨') as joined_b \gset

set role service_role;
select '[참여] 자리가 있는 같은 단계 조에 들어간다 → ' ||
  case when count(distinct group_id) = 1 and count(*) = 2 then '가 · 나 같은 조 ✓' else '✗ 조 ' || count(distinct group_id) || '개' end
from public.league_weeks where week_start = :'wk';
reset role;

-- 두 번 들어와도 줄이 늘지 않는다(별명만 바뀐다)
select public.league_join('저녁바벨2') as _ \gset
select '[참여] 두 번 → 내 줄 ' || count(*) || case when count(*) = 1 then '줄 ✓' else '줄 ✗' end
from public.league_weeks;

-- ──────────────────────────────────────────────────────────────
-- 점수 올리기 — 내 줄 · 이번 주 · 0..740
-- ──────────────────────────────────────────────────────────────

set session "test.uid" = '11111111-1111-1111-1111-111111111111';
select '[점수] 가 120점 · 약속 지킴 → ' ||
  case when public.league_put_week(:'wk', 120, true, false) then '올라감 ✓' else '✗' end;
do $$ begin perform pg_sleep(0.02); end $$;
set session "test.uid" = '22222222-2222-2222-2222-222222222222';
select '[점수] 나 120점(나중에) → ' ||
  case when public.league_put_week(:'wk', 120, false, true) then '올라감 ✓' else '✗' end;

-- 같은 점수면 먼저 닿은 사람이 앞이다
set session "test.uid" = '11111111-1111-1111-1111-111111111111';
select '[조 표] ' || rank || '위 ' || nickname || ' ' || points || '점' ||
  case when promise_kept then ' ✓' else '' end || case when is_me then ' (나)' else '' end
from public.league_my_week(:'wk');
select '[조 표] 같은 점수는 먼저 닿은 사람이 앞 → ' ||
  case when (select nickname from public.league_my_week(:'wk') where rank = 1) = '새벽_리프터' then '가가 1위 ✓' else '✗' end;

-- 같은 점수를 다시 올려도 "닿은 때"는 그대로 — 늦게 닿은 사람이 되지 않는다
select updated_at as stamp_a from public.league_weeks where week_start = :'wk' \gset
select public.league_put_week(:'wk', 120, true, false) as _ \gset
select '[점수] 같은 점수를 다시 올려도 닿은 때 그대로 → ' ||
  case when updated_at = :'stamp_a'::timestamptz then '✓' else '✗ 바뀜' end
from public.league_weeks where week_start = :'wk';

-- 조 표가 내주는 칸 — 이것 말고는 없다(단계 · 내려가지 않는 주 · 시각 · id 없음)
select '[조 표] 내주는 칸 → ' || string_agg(parameter_name, ', ' order by ordinal_position) ||
  case when string_agg(parameter_name, ',' order by ordinal_position) = 'rank,nickname,points,promise_kept,is_me'
    then ' ✓' else ' ✗' end
from information_schema.parameters
where specific_schema = 'public' and specific_name like 'league_my_week%' and parameter_mode = 'OUT';

-- ──────────────────────────────────────────────────────────────
-- 그날까지의 상한 — 월요일 500 … 일요일 740. 앱의 엔진과 같은 사례 표
-- ──────────────────────────────────────────────────────────────
--
-- 아래 사례 표도 src/engine/__tests__/league.test.ts가 그대로 읽어 엔진(leaguePointsCeiling)에 돌린다.
-- 꼴: (그 주 월요일, 시각, 상한). 시각의 +09는 서울, +00은 UTC다.
create temp table ceiling_cases as
select * from (values
  -- ceiling:begin
  ('2026-12-07', '2026-12-07 00:00:00+09', 500),
  ('2026-12-07', '2026-12-07 09:00:00+09', 500),
  ('2026-12-07', '2026-12-07 23:59:59+09', 500),
  ('2026-12-07', '2026-12-06 15:00:00+00', 500),
  ('2026-12-07', '2026-12-06 14:59:59+00', 500),
  ('2026-12-07', '2026-12-01 12:00:00+09', 500),
  ('2026-12-07', '2026-12-08 00:00:00+09', 540),
  ('2026-12-07', '2026-12-07 15:00:00+00', 540),
  ('2026-12-07', '2026-12-09 18:30:00+09', 580),
  ('2026-12-07', '2026-12-10 07:00:00+09', 620),
  ('2026-12-07', '2026-12-11 21:00:00+09', 660),
  ('2026-12-07', '2026-12-12 12:00:00+09', 700),
  ('2026-12-07', '2026-12-13 00:00:00+09', 740),
  ('2026-12-07', '2026-12-13 23:59:59+09', 740),
  ('2026-12-07', '2026-12-13 14:59:59+00', 740),
  ('2026-12-07', '2026-12-14 09:00:00+09', 740),
  ('2026-12-28', '2026-12-28 08:00:00+09', 500),
  ('2026-12-28', '2027-01-01 10:00:00+09', 660),
  ('2026-12-28', '2027-01-03 22:00:00+09', 740)
  -- ceiling:end
) as c(week, at, expected);

select '[상한] 사례 ' || count(*) || '가지 → ' ||
  case when bool_and(public.league_points_ceiling(c.week::date, c.at::timestamptz) = c.expected)
    then '엔진과 같은 표 그대로 ✓' else '✗ 다른 사례가 있음' end
from ceiling_cases c;
select '[상한] ✗ ' || c.week || ' ' || c.at || ' → ' || public.league_points_ceiling(c.week::date, c.at::timestamptz) || ' (기대 ' || c.expected || ')'
from ceiling_cases c
where public.league_points_ceiling(c.week::date, c.at::timestamptz) <> c.expected;
select '[상한] 월요일 740점 → ' || public.league_points_ceiling('2026-12-07', '2026-12-07 08:00:00+09') ||
  case when public.league_points_ceiling('2026-12-07', '2026-12-07 08:00:00+09') = 500 then '점 ✓' else '점 ✗' end ||
  ' · 일요일 740점 → ' || public.league_points_ceiling('2026-12-07', '2026-12-13 20:00:00+09') ||
  case when public.league_points_ceiling('2026-12-07', '2026-12-13 20:00:00+09') = 740 then '점 ✓' else '점 ✗' end;

-- 이번 주 — 오늘이 무슨 요일이든 league_put_week로 740점을 올리면 오늘의 상한으로 맞춰진다(거절하지 않는다)
select public.league_points_ceiling(:'wk', now()) as today_cap,
       ((now() at time zone 'Asia/Seoul')::date - :'wk'::date) + 1 as today_day \gset
select public.league_put_week(:'wk', 740, true, false) as _ \gset
select '[상한] 오늘(서울 ' || :'today_day' || '일째) 740점을 올리면 → ' || points ||
  case when points = :'today_cap'::int then '점(오늘의 상한) ✓' else '점 ✗' end
from public.league_weeks where week_start = :'wk';
-- 9999점도 거절하지 않고 오늘의 상한으로(740도 넘지 않는다)
select public.league_put_week(:'wk', 9999, true, false) as _ \gset
select '[점수] 9999점을 올리면 → ' || points || case when points = :'today_cap'::int and points <= 740 then '점(오늘의 상한) ✓' else '점 ✗' end
from public.league_weeks where week_start = :'wk';
-- 표에 직접 update해도 같은 트리거가 맞춘다 — 틀(check)에 막혀 오류가 나지 않고, 상한으로 들어간다
select public.league_put_week(:'wk', 120, true, false) as _ \gset
do $$
declare got integer;
begin
  update public.league_weeks set points = 9999 where user_id = auth.uid() and week_start = public.league_current_week();
  select points into got from public.league_weeks where user_id = auth.uid() and week_start = public.league_current_week();
  raise notice '[상한] 표에 직접 9999점 → %점 %', got,
    case when got = public.league_points_ceiling(public.league_current_week(), now()) then '(오늘의 상한) ✓' else '✗' end;
exception when others then
  raise notice '[상한] 표에 직접 9999점 → ✗ 오류 %', sqlerrm;
end
$$;
select public.league_put_week(:'wk', 120, true, false) as _ \gset

-- 쓰는 길마다 같은 트리거 — 관리자 줄 고치기로 시각만 다르게 본다(테스트는 now()를 못 바꾼다)
--   아직 오지 않은 다음 주(1일째 — 월요일과 같은 상한 500)에 740 → 500
--   끝난 지난 주(7일째 — 일요일과 같은 상한 740)에 740 → 740 그대로
set role service_role;
insert into public.league_weeks (user_id, week_start, group_id, step, points)
values ('11111111-1111-1111-1111-111111111111', (:'wk'::date + 7), gen_random_uuid(), 0, 0);
update public.league_weeks set points = 740
  where user_id = '11111111-1111-1111-1111-111111111111' and week_start = (:'wk'::date + 7);
select '[상한] 1일째(월요일 상한) 줄에 740점 → ' || points || case when points = 500 then '점 ✓' else '점 ✗' end
from public.league_weeks where user_id = '11111111-1111-1111-1111-111111111111' and week_start = (:'wk'::date + 7);
delete from public.league_weeks
  where user_id = '11111111-1111-1111-1111-111111111111' and week_start = (:'wk'::date + 7);
insert into public.league_weeks (user_id, week_start, group_id, step, points)
values ('22222222-2222-2222-2222-222222222222', (:'wk'::date - 14), gen_random_uuid(), 0, 0);
update public.league_weeks set points = 740
  where user_id = '22222222-2222-2222-2222-222222222222' and week_start = (:'wk'::date - 14);
select '[상한] 7일째(일요일 상한) 줄에 740점 → ' || points || case when points = 740 then '점 그대로 ✓' else '점 ✗' end
from public.league_weeks where user_id = '22222222-2222-2222-2222-222222222222' and week_start = (:'wk'::date - 14);
delete from public.league_weeks
  where user_id = '22222222-2222-2222-2222-222222222222' and week_start = (:'wk'::date - 14);
reset role;

-- ── RLS — 남의 줄 · 지난 주 · 조 · 단계는 못 고친다
do $$
declare changed integer;
begin
  update public.league_weeks set points = 0 where user_id = '22222222-2222-2222-2222-222222222222';
  get diagnostics changed = row_count;
  raise notice '[RLS] 남의 점수 고치기 → %줄 바뀜 %', changed, case when changed = 0 then '✓' else '✗' end;
end
$$;

do $$
begin
  begin
    update public.league_weeks set step = 23 where user_id = auth.uid();
    raise notice '[RLS] 내 단계를 23으로 → ✗ 바뀜';
  exception when insufficient_privilege then
    raise notice '[RLS] 내 단계를 23으로 → 막힘 ✓';
  end;
  begin
    update public.league_weeks set group_id = gen_random_uuid() where user_id = auth.uid();
    raise notice '[RLS] 내 조 바꾸기 → ✗ 바뀜';
  exception when insufficient_privilege then
    raise notice '[RLS] 내 조 바꾸기 → 막힘 ✓';
  end;
  begin
    update public.league_weeks set updated_at = '2000-01-01' where user_id = auth.uid();
    raise notice '[RLS] 닿은 때를 앞당기기 → ✗ 바뀜';
  exception when insufficient_privilege then
    raise notice '[RLS] 닿은 때를 앞당기기 → 막힘 ✓';
  end;
  begin
    update public.league_members set step = 23 where user_id = auth.uid();
    raise notice '[RLS] 회원 단계를 23으로 → ✗ 바뀜';
  exception when insufficient_privilege then
    raise notice '[RLS] 회원 단계를 23으로 → 막힘 ✓';
  end;
  begin
    insert into public.league_weeks (user_id, week_start, group_id, step)
    values (auth.uid(), public.league_current_week() + 7, gen_random_uuid(), 23);
    raise notice '[RLS] 줄을 직접 넣기 → ✗ 들어감';
  exception when insufficient_privilege then
    raise notice '[RLS] 줄을 직접 넣기 → 막힘 ✓';
  end;
  begin
    delete from public.league_results where user_id = auth.uid();
    raise notice '[RLS] 결과를 직접 지우기 → ✗ 지워짐';
  exception when insufficient_privilege then
    raise notice '[RLS] 결과를 직접 지우기 → 막힘 ✓';
  end;
end
$$;

-- 지난 주 줄은 고치지 못한다(결과가 난 뒤 순위를 바꾸면 안 된다)
set role service_role;
insert into public.league_weeks (user_id, week_start, group_id, step, points)
values ('11111111-1111-1111-1111-111111111111', (:'wk'::date - 7), gen_random_uuid(), 0, 10);
reset role;
select '[RLS] 지난 주 점수 올리기 → ' ||
  case when public.league_put_week((:'wk'::date - 7), 500, true, false) then '✗ 올라감' else '안 올라감 ✓' end;
select '[RLS] 지난 주 점수 → ' || points || case when points = 10 then '점 그대로 ✓' else '점 ✗' end
from public.league_weeks where week_start = (:'wk'::date - 7);
-- 표에 직접 써도 지난 주는 그대로다(상한이 740인 주라도 정책이 먼저 막는다)
do $$
declare changed integer;
begin
  update public.league_weeks set points = 500 where user_id = auth.uid() and week_start = public.league_current_week() - 7;
  get diagnostics changed = row_count;
  raise notice '[RLS] 지난 주 줄에 직접 500점 → %줄 바뀜 %', changed, case when changed = 0 then '✓' else '✗' end;
end
$$;

-- ── 읽기 — 내 줄만. 남의 별명 · 점수는 조 표(함수)로만
select '[RLS] 표에서 보이는 주 줄 → ' || count(*) || case when count(*) = 2 then '줄(내 것만) ✓' else '줄 ✗' end
from public.league_weeks;
select '[RLS] 표에서 보이는 회원 → ' || count(*) || case when count(*) = 1 then '줄(나만) ✓' else '줄 ✗' end
from public.league_members;

set session "test.uid" = '33333333-3333-3333-3333-333333333333';
select '[RLS] 리그 밖 사람에게 조 표 → ' || count(*) || case when count(*) = 0 then '줄 ✓' else '줄 ✗' end
from public.league_my_week(:'wk');
select '[RLS] 리그 밖 사람에게 보이는 줄 → ' ||
  case when (select count(*) from public.league_weeks) + (select count(*) from public.league_members)
          + (select count(*) from public.league_results) = 0 then '0줄 ✓' else '✗' end;
select '[참여] 리그 밖 사람의 내 리그 → ' || public.league_me()::text ||
  case when (public.league_me()->>'joined')::boolean = false then ' ✓' else ' ✗' end;

-- 한 주 마감은 사람이 부르지 못한다
do $$
begin
  begin
    perform public.league_rollover(public.league_current_week() - 7);
    raise notice '[권한] 사람이 한 주 마감을 부르기 → ✗ 불림';
  exception when insufficient_privilege then
    raise notice '[권한] 사람이 한 주 마감을 부르기 → 막힘 ✓';
  end;
end
$$;

-- ── 표에 운동 기록이 없다
select '[민감정보] league_members 열 → ' || string_agg(column_name, ', ' order by ordinal_position)
from information_schema.columns where table_schema = 'public' and table_name = 'league_members';
select '[민감정보] league_weeks 열 → ' || string_agg(column_name, ', ' order by ordinal_position)
from information_schema.columns where table_schema = 'public' and table_name = 'league_weeks';
select '[민감정보] league_results 열 → ' || string_agg(column_name, ', ' order by ordinal_position)
from information_schema.columns where table_schema = 'public' and table_name = 'league_results';
select '[민감정보] 무게 · 종목 · 세트 · 체중 · 통증 칸 → ' ||
  case when count(*) = 0 then '없음 ✓' else '✗ ' || string_agg(table_name || '.' || column_name, ', ') end
from information_schema.columns
where table_schema = 'public' and table_name like 'league_%'
  and column_name ~ '(weight|kg|exercise|reps|rir|sets|pain|body|food|gym)';

-- ──────────────────────────────────────────────────────────────
-- 한 주 마감 — 조마다 순위 · 판정 · 메달 · 다음 주 조
-- ──────────────────────────────────────────────────────────────
--
-- 2주 전 주에 조 넷을 꾸민다(관리자).
--   조1 · 단계 6 · 15명: 1~3위 메달 · 오름, 4위와 5위는 같은 점수(먼저 닿은 #5가 4위), 11위 약속 지킴, 12위 내려가지
--        않는 주, 13위 그 주에 처음 참여, 14위 내려감, 15위 내려감 + 한 번도 안 올림(다음 주 조에서 빠짐)
--   조2~4 · 단계 2 · 10명씩: 3위까지 오름, 나머지 21명은 그대로 → 다음 주에 11 · 10명 두 조로 고르게
--   조5 · 단계 0 · 4명: 1위만 오르고 아무도 안 내려감
--   조6 · 단계 4 · 2명: 아무도 점수가 없다 → 메달 없음, 둘 다 다음 주 조에서 빠짐
select (:'wk'::date - 14) as past \gset
set role service_role;
insert into public.league_members (user_id, nickname, step, joined_at)
select ('a0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '선수' || n,
       case when n <= 15 then 6 when n <= 45 then 2 when n <= 49 then 0 else 4 end,
       case when n = 13 then (:'past'::date + 2)::timestamptz else '2026-01-01'::timestamptz end
from generate_series(1, 51) as n;

insert into public.league_weeks (user_id, week_start, group_id, step, points, promise_kept, protected, updated_at)
select ('a0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, :'past'::date,
       case when n <= 15 then 'b0000000-0000-4000-8000-000000000001'::uuid
            when n <= 25 then 'b0000000-0000-4000-8000-000000000002'::uuid
            when n <= 35 then 'b0000000-0000-4000-8000-000000000003'::uuid
            when n <= 45 then 'b0000000-0000-4000-8000-000000000004'::uuid
            when n <= 49 then 'b0000000-0000-4000-8000-000000000005'::uuid
            else 'b0000000-0000-4000-8000-000000000006'::uuid end,
       case when n <= 15 then 6 when n <= 45 then 2 when n <= 49 then 0 else 4 end,
       case when n = 5 then 270 when n = 15 then 0 when n <= 15 then 310 - n * 10
            when n <= 45 then 400 - ((n - 16) % 10) * 20
            when n <= 49 then 100 - (n - 46) * 10 else 0 end,
       n = 11, n = 12,
       case when n in (15, 50, 51) then null
            when n = 5 then (:'past'::date + 1)::timestamptz
            else (:'past'::date + 1)::timestamptz + n * interval '1 minute' end
from generate_series(1, 51) as n;

select '[마감] 2주 전 주 → ' || (public.league_rollover(:'past')::jsonb->>'ranked') || '명 판정' as _;
select '[마감] 다시 부르면 → ' || (public.league_rollover(:'past')->>'reason') ||
  case when public.league_rollover(:'past')->>'reason' = 'done' then ' (한 번만 한다) ✓' else ' ✗' end;
select '[마감] 앞으로 올 주 → ' || (public.league_rollover(:'wk'::date + 7)->>'reason') ||
  case when public.league_rollover(:'wk'::date + 7)->>'reason' = 'future' then ' ✓' else ' ✗' end;
select '[마감] 월요일이 아닌 날 → ' || (public.league_rollover(:'past'::date + 1)->>'reason') ||
  case when public.league_rollover(:'past'::date + 1)->>'reason' = 'notMonday' then ' ✓' else ' ✗' end;

-- 조1의 결과 — 기대한 것과 하나하나 맞춘다
select '[조1] ' || lpad(r.rank::text, 2) || '위 선수' || substr(r.user_id::text, 33)::int || ' 단계 ' || r.step_before || '→' || r.step_after ||
  coalesce(' ' || r.medal, '') || coalesce(' (' || r.held || ')', '') ||
  case when r.step_after = e.step_after and r.medal is not distinct from e.medal and r.held is not distinct from e.held and r.rank = e.rank
    then ' ✓' else ' ✗' end
from public.league_results r
join (values
  (1, 1, 7, 'gold', null::text), (2, 2, 7, 'silver', null), (3, 3, 7, 'bronze', null),
  (5, 4, 6, null, null), (4, 5, 6, null, null), (6, 6, 6, null, null), (7, 7, 6, null, null),
  (8, 8, 6, null, null), (9, 9, 6, null, null), (10, 10, 6, null, null),
  (11, 11, 6, null, 'kept'), (12, 12, 6, null, 'protected'), (13, 13, 6, null, 'protected'),
  (14, 14, 5, null, null), (15, 15, 5, null, null)
) as e(n, rank, step_after, medal, held)
  on r.user_id = ('a0000000-0000-4000-8000-' || lpad(e.n::text, 12, '0'))::uuid
where r.week_start = :'past'
order by r.rank;

select '[조5 · 4명] 1위만 오르고 아무도 안 내려감 → ' ||
  case when bool_and((rank = 1 and step_after = 1 and medal = 'gold') or (rank > 1 and step_after = 0 and medal is null))
    then '✓' else '✗' end
from public.league_results where week_start = :'past' and user_id::text >= 'a0000000-0000-4000-8000-000000000046'
  and user_id::text <= 'a0000000-0000-4000-8000-000000000049';
select '[조6 · 0점] 메달 없음 → ' ||
  case when bool_and(medal is null and step_after = 4) then '✓' else '✗' end
from public.league_results where week_start = :'past' and user_id::text >= 'a0000000-0000-4000-8000-000000000050';

select '[메달] 쌓임 — 선수1 금 ' || gold || ' · 선수2 은 ' || (select silver from public.league_members where nickname = '선수2') ||
  ' · 선수3 동 ' || (select bronze from public.league_members where nickname = '선수3') ||
  case when gold = 1 and (select silver from public.league_members where nickname = '선수2') = 1
    and (select bronze from public.league_members where nickname = '선수3') = 1 then ' ✓' else ' ✗' end
from public.league_members where nickname = '선수1';
select '[메달] 회원 단계도 옮겨짐 → ' ||
  case when (select step from public.league_members where nickname = '선수1') = 7
    and (select step from public.league_members where nickname = '선수14') = 5
    and (select step from public.league_members where nickname = '선수11') = 6 then '✓' else '✗' end;

-- 다음 주 조 — 단계마다 15명 이하, 고르게, 안 올린 사람은 빠진다
select '[다음 주] 조에 들어간 사람 → ' || count(*) ||
  case when count(*) = 48 then '명(안 올린 3명 빠짐) ✓' else '명 ✗' end
from public.league_weeks where week_start = (:'past'::date + 7) and user_id::text like 'a0000000-%';
select '[다음 주] 단계 ' || step || ' → 조 ' || count(*) || '개 · ' || string_agg(size::text, ' · ' order by size desc) || '명'
from (select step, group_id, count(*) as size from public.league_weeks
      where week_start = (:'past'::date + 7) and user_id::text like 'a0000000-%' group by step, group_id) g
group by step order by step;
select '[다음 주] 한 조는 한 단계 · 15명 이하 · 고르게 → ' ||
  case when bool_and(steps = 1 and size <= 15) and
            (select max(size) - min(size) from (select count(*) as size from public.league_weeks
               where week_start = (:'past'::date + 7) and step = 2 group by group_id) s) <= 1
            and (select count(distinct group_id) from public.league_weeks
               where week_start = (:'past'::date + 7) and step = 2) = 2
       then '✓' else '✗' end
from (select group_id, count(distinct step) as steps, count(*) as size from public.league_weeks
      where week_start = (:'past'::date + 7) and user_id::text like 'a0000000-%' group by group_id) g;
reset role;

-- ── 내 결과 — 내 것만 보인다
set session "test.uid" = 'a0000000-0000-4000-8000-000000000002';
select '[결과] 선수2의 내 리그 → 단계 ' || (public.league_me()->>'step') || ' · 지난 결과 ' ||
  (public.league_me()->'lastResult'->>'rank') || '위 ' || (public.league_me()->'lastResult'->>'medal') ||
  case when (public.league_me()->>'step') = '7' and (public.league_me()->'lastResult'->>'medal') = 'silver' then ' ✓' else ' ✗' end;
select '[RLS] 선수2에게 보이는 결과 → ' || count(*) || case when count(*) = 1 then '줄(내 것만) ✓' else '줄 ✗' end
from public.league_results;

-- ──────────────────────────────────────────────────────────────
-- 그만두기 · 탈퇴
-- ──────────────────────────────────────────────────────────────

set session "test.uid" = '11111111-1111-1111-1111-111111111111';
select public.league_leave() as _ \gset
set role service_role;
select '[그만두기] 가의 리그 줄 → ' ||
  case when (select count(*) from public.league_members where user_id = '11111111-1111-1111-1111-111111111111')
          + (select count(*) from public.league_weeks where user_id = '11111111-1111-1111-1111-111111111111')
          + (select count(*) from public.league_results where user_id = '11111111-1111-1111-1111-111111111111') = 0
    then '전부 지워짐 ✓' else '✗ 남음' end;
reset role;
set session "test.uid" = '22222222-2222-2222-2222-222222222222';
select '[그만두기] 같은 조 사람 화면에서도 빠짐 → ' ||
  case when count(*) = 1 and bool_and(is_me) then '나만 남음 ✓' else '✗ ' || count(*) || '줄' end
from public.league_my_week(:'wk');

-- 탈퇴(계정 삭제)하면 리그 줄도 같이 — 표마다 on delete cascade
select '[탈퇴] 지울 때 같이 지워지는 길 → ' ||
  case when count(*) = 3 and bool_and(confdeltype = 'c') then '회원 ← 계정 · 주 ← 회원 · 결과 ← 회원 ✓' else '✗' end
from pg_constraint
where contype = 'f' and conrelid in ('public.league_members'::regclass, 'public.league_weeks'::regclass, 'public.league_results'::regclass);
set role service_role;
delete from auth.users where id = 'a0000000-0000-4000-8000-000000000001';
select '[탈퇴] 계정을 지운 선수1의 리그 줄 → ' ||
  case when (select count(*) from public.league_members where user_id = 'a0000000-0000-4000-8000-000000000001')
          + (select count(*) from public.league_weeks where user_id = 'a0000000-0000-4000-8000-000000000001')
          + (select count(*) from public.league_results where user_id = 'a0000000-0000-4000-8000-000000000001') = 0
    then '전부 지워짐 ✓' else '✗ 남음' end;

-- 뒷정리
delete from public.league_results;
delete from public.league_weeks;
delete from public.league_members;
delete from auth.users where id::text like 'a0000000-%';
reset role;
