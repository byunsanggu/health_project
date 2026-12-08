-- 사람 둘을 만든다
insert into auth.users (id) values
  ('11111111-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222'),
  -- 친구가 **아닌** 사람. 친구에게만 보이는 것을 시험하려면 남이 하나 있어야 한다.
  ('33333333-3333-3333-3333-333333333333')
on conflict (id) do nothing;   -- 두 번 돌려도 안전하게

-- RLS를 우회하지 않는 역할로 시험해야 뜻이 있다. postgres는 BYPASSRLS라서.
drop role if exists app_user;
create role app_user login;
grant usage on schema public, auth to app_user;
grant select, insert, update, delete on public.records, public.settings to app_user;
grant execute on function public.push_records(jsonb), public.delete_my_data(), auth.uid() to app_user;
grant select on auth.users to app_user;

-- 헬스장 공유 쪽(schema.gyms.sql)도 같은 역할로 시험한다.
-- 정책이 `to authenticated`를 보므로 그 역할을 실제로 입혀야 뜻이 있다.
grant authenticated to app_user;
grant select, insert, update, delete on public.gyms, public.gym_equipment, public.gym_skips to app_user;
grant select on public.gym_equipment_summary to app_user;
grant execute on function
  public.share_gym(jsonb, jsonb),
  public.share_skip(text, text, text),
  public.unshare_skip(text, text),
  public.gym_equipment_ids(text),
  public.gym_skip_counts(text),
  public.gym_people(text),
  public.delete_my_gym_data()
  to app_user;

-- 알림 예약 쪽(schema.push.sql).
-- 실제 Supabase는 public 스키마의 새 표에 authenticated 권한을 자동으로 준다.
-- 여기서는 그걸 손으로 흉내 낸다.
grant select, insert, update, delete on public.push_queue to app_user;
grant execute on function
  public.queue_nudge(jsonb, timestamptz, text, text),
  public.cancel_nudge(),
  public.delete_my_push_data()
  to app_user;

-- 휴식 끝 알림(schema.push.sql의 rest_alarm). 넣는 것은 함수(service_role)만 한다 —
-- 시험에서는 app_user가 잠깐 service_role이 되어(set role) 넣는다.
grant select, insert, update, delete on public.rest_alarm to app_user, service_role;
grant usage on schema public, auth to service_role;
grant execute on function auth.uid() to service_role;
grant execute on function public.cancel_rest_alarm(uuid) to app_user;
-- 이어받지는 않는다(with inherit false) — app_user는 set role로 잠깐 될 수만 있다. 이어받으면 service_role에 준 표 권한이
-- 그대로 app_user(사람) 몫이 되어, 사람이 못 하게 막아 둔 것(리그 단계 고치기 · 한 주 마감 부르기)이 시험에서 뚫려 보인다.
-- 실제 Supabase에서 사람(authenticated)은 service_role이 아니다.
grant service_role to app_user with inherit false;

-- 친구 쪽(schema.friends.sql).
grant select, insert, update, delete on
  public.profiles, public.friendships, public.week_summaries, public.cheers to app_user;
grant execute on function
  public.set_my_profile(text),
  public.put_week_summary(date, smallint, smallint, smallint, smallint),
  public.add_friend(text),
  public.remove_friend(uuid),
  public.send_cheer(uuid, text),
  public.my_friends(date),
  public.my_cheers(),
  public.mark_cheers_seen(),
  public.delete_my_friend_data(),
  public.new_friend_code()
  to app_user;

-- 주간 리그(schema.league.sql). 읽기 · 쓰기 권한은 스키마가 authenticated에 직접 준다(실제 Supabase와 같다) —
-- app_user는 authenticated라 그대로 받는다. 시험 준비(남의 줄 · 지난 주 줄 넣기)와 한 주 마감(league_rollover)은
-- service_role(관리자 · 예약 호출)로 한다 — 시험에서는 app_user가 잠깐 service_role이 된다(set role).
-- schema.league.sql을 안 붙인 채로 돌려도 이 파일은 그대로 붙는다(리그 표가 있을 때만 준다).
grant select, insert, delete on auth.users to service_role;
do $$
begin
  if to_regclass('public.league_members') is not null then
    grant select, insert, update, delete on
      public.league_members, public.league_weeks, public.league_results to service_role;
    grant execute on function public.league_rollover(date), public.league_current_week(),
      public.league_outcome(integer, integer, integer, integer, boolean, boolean) to service_role;
  end if;
end
$$;
