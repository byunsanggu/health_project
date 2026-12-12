import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  RECAP_MIN_DAYS, monthRecap, recapKeptWeeks, recapLeague, recapMostImproved, recapNewRecords, recapPeriod, recapText,
  recapToday, recapWindow, recapWorkoutDays, yearRecap,
  type RecapOptions,
} from '../recap.ts';
import { personalRecords } from '../progress.ts';
import { EXERCISES } from '../exercises.ts';
import type { LeagueResult } from '../league.ts';
import type { SessionLog, SetLog } from '../types.ts';

/* ── 기록 만들기 ── */

const set = (exerciseId: string, weightKg: number, reps: number, extra: Partial<SetLog> = {}): SetLog =>
  ({ exerciseId, weightKg, reps, rir: 2, ...extra });
const day = (date: string, list: SetLog[], extra: Partial<SessionLog> = {}): SessionLog =>
  ({ id: date, date, updatedAt: date, sets: list, ...extra }) as SessionLog;
const bench = (date: string, kg = 60, reps = 8) => day(date, [set('barbell-bench-press', kg, reps), set('barbell-bench-press', kg, reps)]);
const INDEX = new Map(EXERCISES.map((exercise) => [exercise.id, exercise]));
const opts = (over: Partial<RecapOptions> = {}): RecapOptions => ({ today: '2026-12-28', target: 3, index: INDEX, ...over });

/** from부터 to까지(포함) 요일(0=월)이 days에 든 날마다 벤치 한 번 */
function weekly(from: string, to: string, weekdays: number[], kg = 60): SessionLog[] {
  const out: SessionLog[] = [];
  for (let time = Date.parse(from + 'T00:00:00Z'); time <= Date.parse(to + 'T00:00:00Z'); time += 86_400_000) {
    const date = new Date(time).toISOString().slice(0, 10);
    const weekday = (new Date(time).getUTCDay() + 6) % 7;
    if (weekdays.includes(weekday)) out.push(bench(date, kg));
  }
  return out;
}

describe('돌아보기 — 언제 보이는가', () => {
  it('12월 26일 ~ 1월 7일은 올해 돌아보기(끝나 가는 해 · 막 끝난 해)', () => {
    assert.equal(recapWindow('2026-12-25'), null);
    assert.deepEqual(recapWindow('2026-12-26'), { kind: 'year', year: 2026, key: 'year:2026' });
    assert.deepEqual(recapWindow('2026-12-28'), { kind: 'year', year: 2026, key: 'year:2026' });
    assert.deepEqual(recapWindow('2026-12-31'), { kind: 'year', year: 2026, key: 'year:2026' });
    assert.deepEqual(recapWindow('2027-01-01'), { kind: 'year', year: 2026, key: 'year:2026' });
    assert.deepEqual(recapWindow('2027-01-03'), { kind: 'year', year: 2026, key: 'year:2026' });
    assert.deepEqual(recapWindow('2027-01-07'), { kind: 'year', year: 2026, key: 'year:2026' });
    assert.equal(recapWindow('2027-01-08'), null);
  });

  it('1월에는 올해 돌아보기만 — 12월 돌아보기는 없다', () => {
    for (let d = 1; d <= 31; d += 1) {
      const window = recapWindow(`2027-01-${String(d).padStart(2, '0')}`);
      assert.ok(window === null || window.kind === 'year', '1월 ' + d + '일에 ' + JSON.stringify(window));
    }
  });

  it('2~12월 1일 ~ 7일은 바로 앞 달 돌아보기, 8일부터는 없다', () => {
    assert.deepEqual(recapWindow('2027-02-01'), { kind: 'month', year: 2027, month: 1, key: 'month:2027-01' });
    assert.deepEqual(recapWindow('2027-02-02'), { kind: 'month', year: 2027, month: 1, key: 'month:2027-01' });
    assert.deepEqual(recapWindow('2026-12-07'), { kind: 'month', year: 2026, month: 11, key: 'month:2026-11' });
    assert.equal(recapWindow('2027-02-08'), null);
    assert.equal(recapWindow('2027-02-10'), null);
    assert.equal(recapWindow('2026-12-08'), null);
    assert.equal(recapWindow('2026-12-15'), null);
    assert.deepEqual(recapPeriod({ kind: 'month', year: 2027, month: 2 }), { from: '2027-02-01', to: '2027-02-28' });
    assert.deepEqual(recapPeriod({ kind: 'month', year: 2028, month: 2 }), { from: '2028-02-01', to: '2028-02-29' });
    assert.deepEqual(recapPeriod({ kind: 'year', year: 2026 }), { from: '2026-01-01', to: '2026-12-31' });
  });

  it('recapToday — 오늘의 돌아보기(2026-12-28 올해 · 2027-01-03 올해만 · 2027-02-02 1월 · 2027-02-10 없음)', () => {
    const history = [...weekly('2026-11-02', '2026-12-27', [0, 2, 4]), ...weekly('2027-01-04', '2027-01-29', [0, 3])];
    assert.equal(recapToday(history, opts({ today: '2026-12-28' }))?.title, '2026년 돌아보기');
    const january = recapToday(history, opts({ today: '2027-01-03' }));
    assert.equal(january?.title, '2026년 돌아보기');
    assert.equal(january?.kind, 'year');
    const february = recapToday(history, opts({ today: '2027-02-02' }));
    assert.equal(february?.title, '1월 돌아보기');
    assert.equal(february?.workoutDays, 8);
    assert.equal(recapToday(history, opts({ today: '2027-02-10' })), null);
  });
});

describe('돌아보기 — 운동한 날', () => {
  it('약속 카드와 같은 셈 — 서킷만 한 날도 센다, 하루 두 번은 하루로, 워밍업만 한 날 · 지운 기록 · 기간 밖은 안 센다', () => {
    const history = [
      bench('2026-11-02'),
      day('2026-11-03', [], { circuit: [{ id: 'c1' }] }),
      day('2026-11-04', [set('barbell-bench-press', 60, 8), set('barbell-bench-press', 60, 8, { part: 2 })], {
        parts: [{ part: 1, kind: 'strength' }, { part: 2, kind: 'strength' }],
      }),
      bench('2026-11-04'), // 같은 날짜 기록이 또 있어도 하루
      day('2026-11-05', [set('barbell-bench-press', 20, 10, { warmup: true })]),
      day('2026-11-06', [set('barbell-bench-press', 60, 8)], { deleted: true }),
      bench('2026-10-31'),
      bench('2026-12-01'),
    ];
    assert.equal(recapWorkoutDays(history, '2026-11-01', '2026-11-30'), 3);
  });

  it('적게 한 기간은 적게 했다고 — 칭찬하는 말 없이 "올해 N번 운동했습니다"', () => {
    const history = ['2026-02-03', '2026-05-12', '2026-08-20', '2026-11-30'].map((date) => bench(date));
    const recap = yearRecap(history, 2026, opts());
    assert.equal(recap?.headline, '올해 4번 운동했습니다');
    assert.ok(!/잘|훌륭|대단|멋|최고의|축하/.test(recapText(recap!)), recapText(recap!));
    // 해가 바뀐 뒤 보면 "2026년에"
    assert.equal(yearRecap(history, 2026, opts({ today: '2027-01-03' }))?.headline, '2026년에 4번 운동했습니다');
    const month = monthRecap([bench('2026-11-02'), bench('2026-11-20')], 2026, 11, opts({ today: '2026-12-02' }));
    assert.equal(month?.headline, '11월에 2번 운동했습니다');
    assert.equal(month?.title, '11월 돌아보기');
  });

  it('너무 적으면 아예 안 보인다 — 한 해 4일 · 한 달 2일보다 적으면 null', () => {
    assert.equal(RECAP_MIN_DAYS.year, 4);
    assert.equal(RECAP_MIN_DAYS.month, 2);
    const three = ['2026-02-03', '2026-05-12', '2026-08-20'].map((date) => bench(date));
    assert.equal(yearRecap(three, 2026, opts()), null);
    assert.ok(yearRecap([...three, bench('2026-09-01')], 2026, opts()));
    assert.equal(monthRecap([bench('2026-11-02')], 2026, 11, opts({ today: '2026-12-02' })), null);
    assert.ok(monthRecap([bench('2026-11-02'), bench('2026-11-03')], 2026, 11, opts({ today: '2026-12-02' })));
  });
});

describe('돌아보기 — 약속을 지킨 주', () => {
  it('기간 안에 통째로 든 주만 — 11월(1일 일요일)은 11/2 ~ 11/29 네 주, 11/30 주는 12월로 넘어가 빠진다', () => {
    const history = weekly('2026-10-26', '2026-12-06', [0, 2, 4]);
    assert.deepEqual(recapKeptWeeks(history, '2026-11-01', '2026-11-30', opts({ today: '2026-12-02' })), { kept: 4, weeks: 4 });
  });

  it('올해 — 1월 1일(목)이 든 주와 12월 28일이 든 주는 빠진다, 아직 안 끝난 주도 빠진다', () => {
    const history = weekly('2025-12-29', '2026-12-31', [0, 2, 4]);
    // 12월 28일(월)에 보면 12/21 ~ 12/27 주까지 — 1/5 주부터 51주
    assert.deepEqual(recapKeptWeeks(history, '2026-01-01', '2026-12-31', opts({ today: '2026-12-28' })), { kept: 51, weeks: 51 });
    // 12월 27일(일)에 보면 그 주는 아직 진행 중이라 빠진다
    assert.deepEqual(recapKeptWeeks(history, '2026-01-01', '2026-12-31', opts({ today: '2026-12-27' })), { kept: 50, weeks: 50 });
    // 해가 바뀐 뒤(1월 3일)에도 12/28 주는 2026년에 통째로 들지 않아 빠진다
    assert.deepEqual(recapKeptWeeks(history, '2026-01-01', '2026-12-31', opts({ today: '2027-01-03' })), { kept: 51, weeks: 51 });
  });

  it('시작한 날부터 — 그 전 주는 없는 주다(시작한 주는 남은 날만큼 약속, streak.ts와 같다)', () => {
    // 11월 11일(수) 시작, 주 3회 → 그 주는 2회 약속
    const history = [bench('2026-11-11'), bench('2026-11-13'), ...weekly('2026-11-16', '2026-11-29', [0, 2, 4])];
    assert.deepEqual(recapKeptWeeks(history, '2026-11-01', '2026-11-30', opts({ today: '2026-12-02', startDate: '2026-11-11' })), { kept: 3, weeks: 3 });
    // 가입한 날을 모르면 첫 운동 날부터
    assert.deepEqual(recapKeptWeeks(history, '2026-11-01', '2026-11-30', opts({ today: '2026-12-02' })), { kept: 3, weeks: 3 });
  });

  it('못 지킨 주는 못 지킨 대로 — "4주 중 2주"', () => {
    const history = [...weekly('2026-11-02', '2026-11-15', [0, 2, 4]), ...weekly('2026-11-16', '2026-11-29', [0])];
    const recap = monthRecap(history, 2026, 11, opts({ today: '2026-12-02' }));
    assert.equal(recap?.lines.find((line) => line.key === 'weeks')?.value, '4주 중 2주');
  });
});

describe('돌아보기 — 가장 많이 는 종목', () => {
  it('처음 한 달과 마지막 한 달의 가장 센 세트 차이 — "바벨 벤치프레스 +12.5kg" 꼴', () => {
    const history = [bench('2026-01-05', 60), bench('2026-01-20', 62.5), bench('2026-06-10', 65), bench('2026-12-01', 70), bench('2026-12-14', 70)];
    const improved = recapMostImproved(history, '2026-01-01', '2026-12-31', 'year', { index: INDEX });
    assert.equal(improved?.name, '바벨 벤치프레스');
    // 1월 최고 62.5 × 8(여유 2) → 12월 최고 70 × 8 — 한 번에 들 힘 약 84.5kg → 94.6kg, 차이 10.1kg → 0.5 단위로 10
    assert.equal(improved?.gainKg, 10);
    assert.equal(improved?.sessions, 5);
    const recap = yearRecap(history, 2026, opts());
    assert.equal(recap?.lines.find((line) => line.key === 'improved')?.value, '바벨 벤치프레스 +10kg');
    const half = recapMostImproved([bench('2026-01-05', 60), bench('2026-06-10', 65), bench('2026-12-01', 70)], '2026-01-01', '2026-12-31', 'year', { index: INDEX });
    // 60 → 70 × 8(여유 2) — 약 81.1kg → 94.6kg, 차이 13.5kg
    assert.equal(half?.gainKg, 13.5);
    assert.equal(yearRecap([bench('2026-01-05', 60), bench('2026-06-10', 65), bench('2026-12-01', 70), bench('2026-12-02', 50)], 2026, opts())
      ?.lines.find((line) => line.key === 'improved')?.value, '바벨 벤치프레스 +13.5kg');
  });

  it('그 기간에 세 번 넘게 한 종목만 — 두 번뿐이면 크게 올라도 빠진다', () => {
    const history = [
      day('2026-01-05', [set('barbell-row', 40, 8)]), day('2026-12-05', [set('barbell-row', 80, 8)]),
      bench('2026-01-06', 60), bench('2026-06-06', 60), bench('2026-12-06', 65),
    ];
    assert.equal(recapMostImproved(history, '2026-01-01', '2026-12-31', 'year', { index: INDEX })?.exerciseId, 'barbell-bench-press');
    assert.equal(recapMostImproved(history.slice(0, 2), '2026-01-01', '2026-12-31', 'year', { index: INDEX }), null);
  });

  it('머신은 같은 헬스장 · 같은 기계끼리만 — 헬스장을 옮겨 숫자가 커진 것은 늘어난 것이 아니다', () => {
    const press = (date: string, kg: number, gymId: string, machine?: string) =>
      day(date, [set('leg-press', kg, 10, machine ? { machine } : {})], { gymId });
    // A짐 1월 100kg 세 번, B짐 12월 180kg 세 번 — 섞으면 +100kg 넘게 "늘어" 보인다
    const moved = [press('2026-01-05', 100, 'A'), press('2026-01-12', 100, 'A'), press('2026-01-19', 100, 'A'),
      press('2026-12-01', 180, 'B'), press('2026-12-08', 180, 'B'), press('2026-12-15', 180, 'B')];
    assert.equal(recapMostImproved(moved, '2026-01-01', '2026-12-31', 'year', { index: INDEX }), null);
    // 같은 A짐에서 1월 100 → 12월 120이면 는 것이다
    const same = [press('2026-01-05', 100, 'A'), press('2026-06-05', 110, 'A'), press('2026-12-05', 120, 'A')];
    assert.equal(recapMostImproved(same, '2026-01-01', '2026-12-31', 'year', { index: INDEX })?.name, '레그프레스');
    // 같은 짐이라도 다른 기계(b)면 따로
    const machines = [press('2026-01-05', 100, 'A'), press('2026-02-05', 100, 'A'), press('2026-03-05', 100, 'A'),
      press('2026-12-05', 160, 'A', 'b'), press('2026-12-12', 160, 'A', 'b'), press('2026-12-19', 160, 'A', 'b')];
    assert.equal(recapMostImproved(machines, '2026-01-01', '2026-12-31', 'year', { index: INDEX }), null);
    // 바벨은 헬스장을 가리지 않는다
    const barbell = [bench('2026-01-05', 60), bench('2026-06-05', 65), { ...bench('2026-12-05', 70), gymId: 'B' }];
    assert.equal(recapMostImproved(barbell, '2026-01-01', '2026-12-31', 'year', { index: INDEX })?.exerciseId, 'barbell-bench-press');
  });

  it('2.5kg보다 작게 오른 것 · 내려간 것 · 한 묶음 안에서만 한 것은 말하지 않는다', () => {
    const small = [bench('2026-01-05', 60), bench('2026-06-05', 60), bench('2026-12-05', 61)];
    assert.equal(recapMostImproved(small, '2026-01-01', '2026-12-31', 'year', { index: INDEX }), null);
    const down = [bench('2026-01-05', 70), bench('2026-06-05', 65), bench('2026-12-05', 60)];
    assert.equal(recapMostImproved(down, '2026-01-01', '2026-12-31', 'year', { index: INDEX }), null);
    const oneMonth = [bench('2026-03-02', 60), bench('2026-03-09', 70), bench('2026-03-16', 80)];
    assert.equal(recapMostImproved(oneMonth, '2026-01-01', '2026-12-31', 'year', { index: INDEX }), null);
    assert.equal(yearRecap([...down, bench('2026-12-20', 60)], 2026, opts())?.lines.some((line) => line.key === 'improved'), false);
  });

  it('한 달 돌아보기는 첫 주와 마지막 주를 견준다 · 도와주는 기계 · 버티는 종목은 빼고', () => {
    const month = [bench('2026-11-02', 60), bench('2026-11-11', 62.5), bench('2026-11-25', 65)];
    assert.equal(recapMostImproved(month, '2026-11-01', '2026-11-30', 'month', { index: INDEX })?.exerciseId, 'barbell-bench-press');
    const assisted = [5, 12, 19, 26].map((d) => day(`2026-11-${String(d).padStart(2, '0')}`, [set('assisted-pull-up', 50 - d, 8)]));
    assert.equal(recapMostImproved(assisted, '2026-11-01', '2026-11-30', 'month', { index: INDEX }), null);
  });
});

describe('돌아보기 — 새 최고 기록', () => {
  it('운동 끝 창의 신기록과 같은 셈 — 처음 한 종목은 빼고, 같은 힘은 기록이 아니다', () => {
    const history = [
      bench('2026-10-05', 60), // 그 전 기록
      bench('2026-11-02', 60), // 같다 — 아님
      bench('2026-11-09', 62.5), // 신기록
      bench('2026-11-16', 62.5), // 같다 — 아님
      bench('2026-11-23', 65), // 신기록
      day('2026-11-24', [set('barbell-row', 50, 8)]), // 처음 한 종목 — 아님
      day('2026-11-26', [set('barbell-row', 55, 8)]), // 신기록
      day('2026-11-27', [set('assisted-pull-up', 20, 8)]), day('2026-11-28', [set('assisted-pull-up', 10, 8)]), // 도와주는 기계 — 아님
      bench('2026-12-01', 70), // 기간 밖
    ];
    assert.equal(recapNewRecords(history, '2026-11-01', '2026-11-30'), 3);
    const recap = monthRecap(history, 2026, 11, opts({ today: '2026-12-02' }));
    assert.equal(recap?.lines.find((line) => line.key === 'records')?.value, '3번');
  });

  it('무게 없이 하던 종목에 처음 무게를 실은 날은 신기록(앱과 같다) · 0번이면 줄을 뺀다', () => {
    const history = [day('2026-11-02', [set('barbell-row', 0, 10)]), day('2026-11-09', [set('barbell-row', 20, 10)])];
    assert.equal(recapNewRecords(history, '2026-11-01', '2026-11-30'), 1);
    const none = monthRecap([bench('2026-11-02', 60), bench('2026-11-09', 60)], 2026, 11, opts({ today: '2026-12-02' }));
    assert.equal(none?.records, 0);
    assert.equal(none?.lines.some((line) => line.key === 'records'), false);
  });

  it('하나하나 personalRecords(앞 · 뒤)로 견준 것과 같다', () => {
    const ids = ['barbell-bench-press', 'barbell-row', 'leg-press', 'dumbbell-bench-press'];
    const history: SessionLog[] = [];
    let seed = 7;
    const rand = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 80; i += 1) {
      const date = new Date(Date.UTC(2026, 0, 1) + i * 4 * 86_400_000).toISOString().slice(0, 10);
      const list = ids.filter(() => rand() < 0.6).flatMap((id) => [
        set(id, Math.round((30 + rand() * 40) * 2) / 2, 5 + Math.floor(rand() * 8), { rir: Math.floor(rand() * 4) }),
        set(id, Math.round((30 + rand() * 40) * 2) / 2, 5 + Math.floor(rand() * 8), { rir: Math.floor(rand() * 4), warmup: rand() < 0.2 }),
      ]);
      history.push(day(date, list));
    }
    let brute = 0;
    for (const session of history.filter((item) => item.date >= '2026-03-01' && item.date <= '2026-10-31')) {
      const earlier = history.filter((item) => item.date < session.date);
      const before = new Map(personalRecords(earlier, INDEX).map((record) => [record.exerciseId, record.estimated1RM]));
      const today: SessionLog = { ...session, sets: session.sets.filter((item) => !item.warmup && item.reps > 0) };
      for (const record of personalRecords([...earlier, today], INDEX)) {
        if (record.date !== session.date) continue;
        const previous = before.get(record.exerciseId);
        if (previous !== undefined && !(record.estimated1RM > previous)) continue;
        const doneBefore = earlier.some((item) => item.sets.some((s) => s.exerciseId === record.exerciseId && !s.warmup && s.reps > 0));
        if (doneBefore) brute += 1;
      }
    }
    assert.ok(brute > 3, '시험이 너무 싱겁다: ' + brute);
    assert.equal(recapNewRecords(history, '2026-03-01', '2026-10-31'), brute);
  });
});

describe('돌아보기 — 리그', () => {
  const result = (weekStart: string, stepBefore: number, stepAfter: number, medal: LeagueResult['medal']): LeagueResult =>
    ({ weekStart, stepBefore, stepAfter, rank: medal ? 1 : 6, groupSize: 15, medal, held: null });

  it('그 기간에 끝난 주의 메달과 가장 높이 간 단계 — 일요일이 기간 안인 주만', () => {
    const results = [
      result('2026-11-02', 3, 4, 'gold'), result('2026-11-09', 4, 5, 'silver'), result('2026-11-16', 5, 5, null),
      result('2026-11-23', 5, 6, 'bronze'), result('2026-11-30', 6, 7, 'gold'), // 12월 6일에 끝난 주 — 11월이 아니다
      result('2026-10-26', 2, 3, 'gold'), // 11월 1일(일)에 끝난 주 — 11월이다
    ];
    assert.deepEqual(recapLeague(results, '2026-11-01', '2026-11-30'), { gold: 2, silver: 1, bronze: 1, topStep: 6 });
    const recap = monthRecap(weekly('2026-11-02', '2026-11-29', [0, 2, 4]), 2026, 11, opts({ today: '2026-12-02', leagueResults: results }));
    const line = recap?.lines.find((item) => item.key === 'league');
    assert.equal(line?.value, '금 2 · 은 1 · 동 1');
    assert.equal(line?.note, '가장 높이 간 단계 · 전국 대회 · 브론즈');
  });

  it('참여 안 했으면(결과를 안 넘기면) 리그 줄이 없다 · 메달이 없으면 "메달 없음"', () => {
    const history = weekly('2026-11-02', '2026-11-29', [0, 2, 4]);
    assert.equal(monthRecap(history, 2026, 11, opts({ today: '2026-12-02' }))?.lines.some((line) => line.key === 'league'), false);
    assert.equal(monthRecap(history, 2026, 11, opts({ today: '2026-12-02', leagueResults: null }))?.league, null);
    assert.equal(monthRecap(history, 2026, 11, opts({ today: '2026-12-02', leagueResults: [] }))?.league, null);
    const plain = monthRecap(history, 2026, 11, opts({ today: '2026-12-02', leagueResults: [result('2026-11-09', 0, 0, null)] }));
    assert.equal(plain?.lines.find((line) => line.key === 'league')?.value, '메달 없음');
  });
});

describe('돌아보기 — 한 장', () => {
  it('줄은 정해진 넷까지 · 글로 복사하는 글은 제목 · 한 줄 · 줄들(덧말 없이) · 몸 이야기 없음', () => {
    // 1/5 ~ 12/27 월 · 수 · 금(51주 153번), 12월 15일(화)에 더 무겁게 한 번 더 — 154번
    const history = [...weekly('2026-01-05', '2026-12-27', [0, 2, 4], 60), bench('2026-12-15', 72.5)];
    const recap = yearRecap(history, 2026, opts({ leagueResults: [{ weekStart: '2026-06-01', stepBefore: 7, stepAfter: 8, rank: 1, groupSize: 15, medal: 'gold', held: null }] }))!;
    assert.deepEqual(recap.lines.map((line) => line.key), ['weeks', 'improved', 'records', 'league']);
    const text = recapText(recap);
    assert.equal(text.split('\n')[0], '[볼륨 코치] 2026년 돌아보기');
    assert.equal(text.split('\n')[1], '올해 154번 운동했습니다');
    assert.ok(text.includes('· 약속을 지킨 주 51주 중 51주'), text);
    assert.ok(text.includes('· 가장 많이 는 종목 바벨 벤치프레스 +'), text);
    assert.ok(text.includes('· 리그 금 1 · 은 0 · 동 0'), text);
    assert.ok(!text.includes('짐작') && !text.includes('가장 높이 간 단계'), '덧말은 화면에만: ' + text);
    assert.ok(!/체중|통증|아픈|식단|칼로리|단백질/.test(text), text);
  });
});
