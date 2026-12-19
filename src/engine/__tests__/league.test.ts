import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  LEAGUE_DIVISIONS, LEAGUE_MAX_POINTS, LEAGUE_STAGES, LEAGUE_STEP_COUNT, LEAGUE_TOP_STEP, LEAGUE_START_STEP,
  addLeagueMedal, beatsLastSet, clampLeagueStep, estimateLeagueRank, leagueDaysLeftLine, leagueDoneLine, leagueLabel,
  leagueOutcome, leaguePointsBreakdown, leagueRankLine, leagueResultLines, leagueStepOf, leagueStepParts, leagueWeekPoints,
  leagueZoneLine, rankLeagueGroup, leaguePointsCeiling, leagueSeoulDate, leagueWeekDay, leagueInviteDue, leagueJoinCardDue,
  LEAGUE_INVITE_LINE_KO, LEAGUE_INVITE_LINK_KO, LEAGUE_INVITE_DISMISS_KO,
  type LeagueHeld, type LeagueMedal, type LeagueWeekInput,
} from '../league.ts';
import { buildStreak } from '../streak.ts';
import type { SessionLog, SetLog } from '../types.ts';

/* ── 기록 만들기 ── */

const set = (exerciseId: string, weightKg: number, reps: number, extra: Partial<SetLog> = {}): SetLog =>
  ({ exerciseId, weightKg, reps, rir: 2, ...extra });
const sets = (count: number, exerciseId = 'barbell-bench-press', weightKg = 60, reps = 8): SetLog[] =>
  Array.from({ length: count }, () => set(exerciseId, weightKg, reps));
const day = (date: string, list: SetLog[], extra: Partial<SessionLog> = {}): SessionLog =>
  ({ id: date, date, updatedAt: date, sets: list, ...extra }) as SessionLog;

// 2026-12-07(월) ~ 2026-12-13(일)
const MONDAY = '2026-12-07';
const SUNDAY = '2026-12-13';
const points = (sessions: SessionLog[], extra: Partial<LeagueWeekInput> = {}) =>
  leagueWeekPoints({ sessions, weekStart: MONDAY, target: 3, today: SUNDAY, ...extra });

describe('리그 사다리', () => {
  it('무대 여덟 × 칸 셋 = 24걸음, 동네 대회 · 브론즈에서 레전드 · 골드까지', () => {
    assert.deepEqual([...LEAGUE_STAGES], ['동네 대회', '지역 대회', '전국 대회', '아마추어 리그', '프로 리그', '프로 챔피언십', '월드 챔피언십', '레전드']);
    assert.deepEqual([...LEAGUE_DIVISIONS], ['브론즈', '실버', '골드']);
    assert.equal(LEAGUE_STEP_COUNT, 24);
    assert.equal(LEAGUE_TOP_STEP, 23);
    assert.equal(leagueLabel(LEAGUE_START_STEP), '동네 대회 · 브론즈');
    assert.equal(leagueLabel(LEAGUE_TOP_STEP), '레전드 · 골드');
    assert.equal(leagueLabel(8), '전국 대회 · 골드');
    assert.equal(leagueLabel(8, ' '), '전국 대회 골드');
  });

  it('한 걸음은 한 칸 — 무대 · 칸을 오가도 같은 걸음, 범위 밖은 끝에 붙는다', () => {
    for (let step = 0; step < LEAGUE_STEP_COUNT; step += 1) {
      const { stage, division } = leagueStepParts(step);
      assert.equal(leagueStepOf(stage, division), step);
    }
    assert.deepEqual(leagueStepParts(7), { stage: 2, division: 1 });
    assert.equal(clampLeagueStep(-3), 0);
    assert.equal(clampLeagueStep(99), 23);
    assert.equal(clampLeagueStep(Number.NaN), 0);
  });
});

describe('한 주 점수 — 약속', () => {
  it('운동 한 번에 400 / 약속 횟수, 약속을 넘은 날은 0점', () => {
    const week = [day('2026-12-07', sets(1)), day('2026-12-09', sets(1)), day('2026-12-11', sets(1)), day('2026-12-12', sets(1))];
    assert.equal(points(week.slice(0, 1)).promise.points, 133);
    assert.equal(points(week.slice(0, 2)).promise.points, 267);
    assert.equal(points(week.slice(0, 3)).promise.points, 400);
    const extra = points(week);
    assert.equal(extra.promise.points, 400, '약속보다 더 해도 약속 점수는 그대로');
    assert.equal(extra.promise.workouts, 4);
    assert.equal(extra.promise.credited, 3);
    assert.equal(extra.promiseKept, true);
  });

  it('주 3회든 주 5회든 약속을 다 지키면 같은 400점', () => {
    const five = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((date) => day(date, sets(1)));
    assert.equal(points(five, { target: 5 }).promise.points, 400);
    assert.equal(points(five.slice(0, 3), { target: 5 }).promise.points, 240);
    assert.equal(points(five.slice(0, 3), { target: 5 }).promiseKept, false);
  });

  it('서킷만 한 날도 약속을 지킨 날이다(세트 점수는 없다)', () => {
    const circuit = day('2026-12-08', [], { circuit: [{ id: 'c1' }] });
    const result = points([day('2026-12-07', sets(1)), circuit]);
    assert.equal(result.promise.workouts, 2);
    assert.equal(result.promise.points, 267);
    assert.equal(result.sets.count, 1);
  });

  it('하루 두 번 운동 — 두 번째가 프로그램 다음 날이면 두 번으로 센다, 보충 운동이면 한 번', () => {
    const twice = day('2026-12-07', [...sets(2), ...sets(2).map((item) => ({ ...item, part: 2 as const }))], {
      parts: [{ part: 1, kind: 'strength' }, { part: 2, kind: 'strength' }],
    });
    assert.equal(points([twice]).promise.workouts, 2);
    assert.equal(points([twice]).promise.points, 267);
    const extra = { ...twice, parts: [{ part: 1 as const, kind: 'strength' as const }, { part: 2 as const, kind: 'strength' as const, extra: true }] };
    assert.equal(points([extra]).promise.workouts, 1);
  });

  it('밀린 주를 맞춘 약속(weekTargets) · 덜어내는 주 · 시작한 주는 그 주의 약속 횟수로 나눈다', () => {
    const two = [day('2026-12-07', sets(1)), day('2026-12-09', sets(1))];
    const fitted = points(two, { target: 4, weekTargets: { [MONDAY]: 2 } });
    assert.equal(fitted.promise.target, 2);
    assert.equal(fitted.promise.points, 400);
    assert.equal(fitted.promiseKept, true);
    // 덜어내는 주 — 주 4회면 2회가 약속
    const deload = points(two, { target: 4, deloadWeeks: [MONDAY] });
    assert.equal(deload.promise.target, 2);
    assert.equal(deload.promise.points, 400);
    // 목요일에 시작 — 주 3회 × 4/7 ≈ 2회
    const late = points([day('2026-12-10', sets(1)), day('2026-12-11', sets(1))], { startDate: '2026-12-10' });
    assert.equal(late.promise.target, 2);
    assert.equal(late.promise.points, 400);
  });
});

describe('한 주 점수 — 세트 · 늘어난 세트', () => {
  it('마친 본세트 하나에 2점, 하루 40점까지 — 워밍업 · 0회는 안 센다', () => {
    const list = [...sets(25), set('barbell-bench-press', 20, 10, { warmup: true }), set('barbell-bench-press', 60, 0)];
    const result = points([day('2026-12-07', list), day('2026-12-08', sets(5))]);
    assert.equal(result.sets.count, 30);
    assert.equal(result.sets.points, 40 + 10);
  });

  it('같은 날짜 기록이 둘이면(오늘 것을 붙였을 때) 한 번만 센다', () => {
    const result = points([day('2026-12-07', sets(3)), day('2026-12-07', sets(5))]);
    assert.equal(result.sets.count, 5);
    assert.equal(result.promise.workouts, 1);
  });

  it('지난번 같은 번호 세트보다 나아진 세트 하나에 15점, 한 주 60점까지', () => {
    const last = day('2026-12-03', [set('barbell-bench-press', 60, 8), set('barbell-bench-press', 60, 8), set('barbell-bench-press', 60, 6)]);
    const today = day('2026-12-07', [
      set('barbell-bench-press', 60, 9), // 같은 무게로 더
      set('barbell-bench-press', 62.5, 8), // 1회 최대가 오름
      set('barbell-bench-press', 60, 6), // 같음
      set('barbell-bench-press', 60, 10), // 지난번 4세트가 없다 — 견주지 않는다
    ]);
    const result = points([last, today]);
    assert.equal(result.progress.count, 2);
    assert.equal(result.progress.points, 30);
    // 매번 오르면 — 네 세트(60점)에서 멈춘다
    const many = [last, today, day('2026-12-09', sets(4, 'barbell-bench-press', 65, 8)), day('2026-12-11', sets(4, 'barbell-bench-press', 70, 8))];
    assert.equal(points(many).progress.points, 60);
  });

  it('같은 무게로 더 했으면 남은 힘이 줄었어도 나아진 것, 무게를 내리고 횟수가 그대로면 아니다', () => {
    assert.equal(beatsLastSet(set('squat', 100, 6, { rir: 0 }), set('squat', 100, 5, { rir: 3 })), true);
    assert.equal(beatsLastSet(set('squat', 95, 5), set('squat', 100, 5)), false);
    assert.equal(beatsLastSet(set('squat', 100, 5), set('squat', 100, 5)), false);
    assert.equal(beatsLastSet(set('squat', 100, 5), null), false);
    // 맨몸 — 같은 무게(0)로 더 한 것만
    assert.equal(beatsLastSet(set('push-up', 0, 15), set('push-up', 0, 12)), true);
    assert.equal(beatsLastSet(set('push-up', 0, 12), set('push-up', 0, 12)), false);
    // 버티기 — 같은 무게로 더 버틴 것만(초를 1회 최대로 바꾸지 않는다)
    assert.equal(beatsLastSet(set('plank', 0, 50), set('plank', 0, 45)), true);
    assert.equal(beatsLastSet(set('plank', 10, 30), set('plank', 0, 45)), false);
  });

  it('머신은 같은 헬스장 기록끼리만 견준다(운동 화면의 "지난번"과 같은 범위)', () => {
    const elsewhere = day('2026-12-03', [set('leg-press', 100, 10)], { gymId: 'gym-b' });
    const here = day('2026-12-07', [set('leg-press', 140, 10)], { gymId: 'gym-a' });
    assert.equal(points([elsewhere, here]).progress.count, 0, '다른 헬스장 기계 숫자는 견주지 않는다');
    const before = day('2026-12-01', [set('leg-press', 120, 10)], { gymId: 'gym-a' });
    assert.equal(points([before, elsewhere, here]).progress.count, 1);
  });

  it('모든 칸에 상한 — 매일 해도 740점을 넘지 않고, 만점은 740점이다', () => {
    const everyday = Array.from({ length: 7 }, (_, i) => day(`2026-12-${String(7 + i).padStart(2, '0')}`, sets(30, 'barbell-bench-press', 60 + i * 2.5, 8)));
    const result = points([day('2026-12-01', sets(30, 'barbell-bench-press', 50, 8)), ...everyday]);
    assert.equal(LEAGUE_MAX_POINTS, 740);
    assert.equal(result.promise.points, 400);
    assert.equal(result.sets.points, 280);
    assert.equal(result.progress.points, 60);
    assert.equal(result.total, 740);
    assert.ok(result.total <= result.max);
  });

  it('다른 주 기록은 안 센다 · 내역 세 줄(약속 · 세트 · 늘어난 세트)', () => {
    const result = points([day('2026-12-06', sets(10)), day('2026-12-14', sets(10)), day('2026-12-08', sets(4))]);
    assert.equal(result.sets.count, 4);
    assert.equal(result.total, 133 + 8);
    const parts = leaguePointsBreakdown(result);
    assert.deepEqual(parts.map((part) => part.label), ['약속', '세트', '늘어난 세트']);
    assert.deepEqual(parts.map((part) => part.points), [133, 8, 0]);
    assert.equal(parts.reduce((sum, part) => sum + part.max, 0), LEAGUE_MAX_POINTS);
  });
});

describe('조 순위', () => {
  it('점수 높은 순, 같으면 먼저 닿은 사람, 안 올린 사람은 같은 점수에서 맨 뒤, 그다음 id', () => {
    const ranked = rankLeagueGroup([
      { id: 'c', points: 120, updatedAt: '2026-12-08T10:00:00Z' },
      { id: 'a', points: 120, updatedAt: '2026-12-08T09:00:00Z' },
      { id: 'd', points: 300, updatedAt: '2026-12-09T09:00:00Z' },
      { id: 'b', points: 0, updatedAt: null },
      { id: 'e', points: 0 },
      { id: 'f', points: 0, updatedAt: '2026-12-08T00:00:00Z' },
    ]);
    assert.deepEqual(ranked.map((row) => `${row.rank}${row.id}`), ['1d', '2a', '3c', '4f', '5b', '6e']);
  });

  it('방금 오른 내 점수의 자리 — 같은 점수인 사람은 먼저 닿았으니 앞', () => {
    assert.equal(estimateLeagueRank(200, [300, 200, 150, 100]), 3);
    assert.equal(estimateLeagueRank(400, [300, 200]), 1);
    assert.equal(estimateLeagueRank(0, []), 1);
  });
});

/* ── 판정 — 서버와 같은 사례 표 ── */

interface OutcomeCase {
  rank: number; size: number; step: number; points: number; kept: boolean; prot: boolean;
  stepAfter: number; medal: LeagueMedal | null; held: LeagueHeld | null;
}

/** server/schema.league.test.sql의 사례 표(-- cases:begin ~ -- cases:end)를 그대로 읽는다 — 서버 판정과 같은 표다. */
function sqlCases(): OutcomeCase[] {
  const text = readFileSync(new URL('../../../server/schema.league.test.sql', import.meta.url), 'utf8');
  const block = text.split('-- cases:begin')[1]?.split('-- cases:end')[0] ?? '';
  const literal = (value: string) => (value.startsWith('null') ? null : value.replace(/^'|'$/g, ''));
  return block.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('(')).map((line) => {
    const cells = line.replace(/^\(|\),?$/g, '').split(',').map((cell) => cell.trim());
    assert.equal(cells.length, 9, '사례 한 줄은 아홉 칸: ' + line);
    return {
      rank: Number(cells[0]), size: Number(cells[1]), step: Number(cells[2]), points: Number(cells[3]),
      kept: cells[4] === 'true', prot: cells[5] === 'true', stepAfter: Number(cells[6]),
      medal: literal(cells[7]!) as LeagueMedal | null, held: literal(cells[8]!) as LeagueHeld | null,
    };
  });
}

describe('한 주 판정', () => {
  it('서버(league_outcome)의 사례 표와 하나도 다르지 않다', () => {
    const cases = sqlCases();
    assert.ok(cases.length >= 20, '사례 표를 못 읽었다: ' + cases.length);
    for (const item of cases) {
      const got = leagueOutcome({ rank: item.rank, groupSize: item.size, step: item.step, points: item.points, promiseKept: item.kept, protectedWeek: item.prot });
      assert.deepEqual(
        { stepAfter: got.stepAfter, medal: got.medal, held: got.held },
        { stepAfter: item.stepAfter, medal: item.medal, held: item.held },
        `${item.rank}위/${item.size}명 단계 ${item.step}`,
      );
    }
    // 사례 표가 모든 갈래를 지난다
    const helds = new Set(cases.map((item) => item.held));
    for (const held of ['kept', 'protected', 'bottom', 'top', 'noPoints', null]) assert.ok(helds.has(held as LeagueHeld | null), '사례 표에 없는 갈래: ' + held);
  });

  it('1~3위는 금 · 은 · 동메달과 한 칸 위, 4~10위는 그대로, 11~15위는 한 칸 아래', () => {
    const at = (rank: number, extra: Partial<Parameters<typeof leagueOutcome>[0]> = {}) =>
      leagueOutcome({ rank, groupSize: 15, step: 7, points: 100, promiseKept: false, protectedWeek: false, ...extra });
    assert.deepEqual(at(1), { move: 'up', stepAfter: 8, medal: 'gold', held: null });
    assert.deepEqual(at(2), { move: 'up', stepAfter: 8, medal: 'silver', held: null });
    assert.deepEqual(at(3), { move: 'up', stepAfter: 8, medal: 'bronze', held: null });
    for (const rank of [4, 7, 10]) assert.deepEqual(at(rank), { move: 'stay', stepAfter: 7, medal: null, held: null });
    for (const rank of [11, 13, 15]) assert.deepEqual(at(rank), { move: 'down', stepAfter: 6, medal: null, held: null });
  });

  it('내려갈 자리여도 약속을 지켰거나 · 내려가지 않는 주거나 · 맨 아래면 그대로', () => {
    const base = { rank: 14, groupSize: 15, step: 5, points: 40, promiseKept: false, protectedWeek: false };
    assert.equal(leagueOutcome({ ...base, promiseKept: true }).held, 'kept');
    assert.equal(leagueOutcome({ ...base, protectedWeek: true }).held, 'protected');
    assert.equal(leagueOutcome({ ...base, step: 0 }).held, 'bottom');
    assert.equal(leagueOutcome({ ...base, step: 0 }).stepAfter, 0);
  });

  it('맨 위에서는 메달만 · 0점이면 1위여도 메달도 오르기도 없다', () => {
    assert.deepEqual(leagueOutcome({ rank: 1, groupSize: 15, step: 23, points: 500, promiseKept: true, protectedWeek: false }),
      { move: 'stay', stepAfter: 23, medal: 'gold', held: 'top' });
    assert.deepEqual(leagueOutcome({ rank: 1, groupSize: 15, step: 3, points: 0, promiseKept: false, protectedWeek: false }),
      { move: 'stay', stepAfter: 3, medal: null, held: 'noPoints' });
  });

  it('작은 조 — 다섯 명부터 3위까지 오르고, 그보다 작으면 1위만, 아무도 안 내려간다', () => {
    const at = (rank: number, groupSize: number) => leagueOutcome({ rank, groupSize, step: 4, points: 10, promiseKept: false, protectedWeek: false });
    assert.equal(at(3, 5).move, 'up');
    assert.equal(at(5, 5).move, 'stay');
    assert.equal(at(1, 4).move, 'up');
    assert.equal(at(2, 4).move, 'stay');
    assert.equal(at(2, 4).medal, null);
    assert.equal(at(4, 4).move, 'stay');
    assert.equal(at(11, 11).move, 'down');
  });

  it('메달은 사람마다 쌓인다', () => {
    let medals = { gold: 0, silver: 0, bronze: 0 };
    medals = addLeagueMedal(medals, 'gold');
    medals = addLeagueMedal(medals, 'gold');
    medals = addLeagueMedal(medals, 'bronze');
    medals = addLeagueMedal(medals, null);
    assert.deepEqual(medals, { gold: 2, silver: 0, bronze: 1 });
  });
});

describe('리그 화면 문장', () => {
  it('내 순위 · 내 자리의 한 줄', () => {
    assert.equal(leagueRankLine(4, 15), '15명 중 4위');
    assert.equal(leagueZoneLine(2, 15), '3위까지 올라갑니다');
    assert.equal(leagueZoneLine(6, 15), '3위까지 올라갑니다');
    assert.equal(leagueZoneLine(12, 15), '11위부터 내려갑니다 · 약속을 지키면 그대로');
    assert.equal(leagueZoneLine(2, 4), '1위만 올라갑니다 · 내려가는 사람은 없습니다');
    // 내려가는 자리여도 이미 안전하면 그렇게 말한다
    assert.equal(leagueZoneLine(12, 15, { kept: true }), '11위부터 내려갑니다 · 약속을 지켜서 이번 주는 그대로');
    assert.equal(leagueZoneLine(12, 15, { protectedWeek: true }), '11위부터 내려갑니다 · 이번 주는 내려가지 않는 주입니다');
    assert.equal(leagueZoneLine(2, 15, { protectedWeek: true }), '3위까지 올라갑니다');
  });

  it('이번 주 남은 날 — 일요일은 마지막 날', () => {
    assert.equal(leagueDaysLeftLine('2026-12-10'), '이번 주 끝까지 3일');
    assert.equal(leagueDaysLeftLine('2026-12-07'), '이번 주 끝까지 6일');
    assert.equal(leagueDaysLeftLine('2026-12-13'), '오늘이 이번 주 마지막 날입니다');
  });

  it('운동 끝 한 줄 — "리그 +38점 · 15명 중 4위"', () => {
    assert.equal(leagueDoneLine(38, 300, 4, 15), '리그 +38점 · 15명 중 4위');
    assert.equal(leagueDoneLine(0, 300, 4, 15), '리그 15명 중 4위 · 이번 주 300점');
    assert.equal(leagueDoneLine(20, 20, null, null), '리그 +20점');
  });

  it('월요일 결과 — 오름 · 그대로 · 약속을 지켜 그대로 · 내려감', () => {
    const base = { weekStart: '2026-11-30', rank: 2, groupSize: 15, held: null };
    assert.equal(leagueResultLines({ ...base, stepBefore: 6, stepAfter: 7, medal: 'silver' }).title, '지난주 2위 · 은메달 · 전국 대회 실버로 올라갑니다');
    assert.equal(leagueResultLines({ ...base, rank: 6, stepBefore: 7, stepAfter: 7, medal: null }).title, '지난주 6위 · 그대로 전국 대회 · 실버입니다');
    assert.equal(leagueResultLines({ ...base, rank: 13, stepBefore: 7, stepAfter: 7, medal: null, held: 'kept' }).title, '지난주 13위 · 약속을 지켜서 그대로 전국 대회 · 실버입니다');
    assert.match(leagueResultLines({ ...base, rank: 12, stepBefore: 7, stepAfter: 7, medal: null, held: 'protected' }).title, /내려가지 않는 주라 그대로 전국 대회 · 실버입니다$/);
    const down = leagueResultLines({ ...base, rank: 14, stepBefore: 7, stepAfter: 6, medal: null });
    assert.equal(down.title, '지난주 14위 · 한 단계 내려갑니다');
    assert.equal(down.sub, '전국 대회 · 브론즈에서 다시 합니다 — 약속을 지키면 내려가지 않습니다.');
    assert.equal(leagueResultLines({ ...base, rank: 1, stepBefore: 23, stepAfter: 23, medal: 'gold', held: 'top' }).title, '지난주 1위 · 금메달 · 레전드 · 골드를 지켰습니다');
  });
});

/* ── 그날까지의 상한 ── */

/** server/schema.league.test.sql의 상한 사례 표(-- ceiling:begin ~ -- ceiling:end) — 서버 함수와 같은 표다. */
function sqlCeilingCases(): { week: string; at: string; expected: number }[] {
  const text = readFileSync(new URL('../../../server/schema.league.test.sql', import.meta.url), 'utf8');
  const block = text.split('-- ceiling:begin')[1]?.split('-- ceiling:end')[0] ?? '';
  return block.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('(')).map((line) => {
    const cells = line.replace(/^\(|\),?$/g, '').split(',').map((cell) => cell.trim().replace(/^'|'$/g, ''));
    assert.equal(cells.length, 3, '사례 한 줄은 세 칸: ' + line);
    // '2026-12-07 09:00:00+09' → ISO
    const at = cells[1]!.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00');
    return { week: cells[0]!, at, expected: Number(cells[2]) };
  });
}

describe('그날까지의 상한', () => {
  it('서버(league_points_ceiling)의 사례 표와 하나도 다르지 않다', () => {
    const cases = sqlCeilingCases();
    assert.ok(cases.length >= 15, '사례 표를 못 읽었다: ' + cases.length);
    for (const item of cases) {
      assert.ok(Number.isFinite(Date.parse(item.at)), '시각을 못 읽었다: ' + item.at);
      assert.equal(leaguePointsCeiling(item.week, item.at), item.expected, `${item.week} ${item.at}`);
    }
  });

  it('월요일 500 · 하루에 40씩 · 일요일 740 — 엔진 상수로 만든다', () => {
    const at = (date: string) => date + 'T12:00:00+09:00';
    const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    assert.deepEqual(days.map((date) => leaguePointsCeiling(MONDAY, at(date))), [500, 540, 580, 620, 660, 700, 740]);
    assert.equal(leaguePointsCeiling(MONDAY, at('2026-12-13')), LEAGUE_MAX_POINTS);
    assert.deepEqual(days.map((date) => leagueWeekDay(MONDAY, at(date))), [1, 2, 3, 4, 5, 6, 7]);
  });

  it('서울 날짜로 센다 — UTC 일요일 15시는 서울 월요일 0시, 주가 오기 전은 1일째, 지난 주는 7일째', () => {
    assert.equal(leagueSeoulDate('2026-12-06T15:00:00Z'), '2026-12-07');
    assert.equal(leagueSeoulDate('2026-12-06T14:59:59Z'), '2026-12-06');
    assert.equal(leagueSeoulDate(Date.parse('2026-12-07T00:30:00+09:00')), '2026-12-07');
    assert.equal(leagueWeekDay(MONDAY, '2026-11-30T09:00:00+09:00'), 1);
    assert.equal(leagueWeekDay(MONDAY, '2027-01-04T09:00:00+09:00'), 7);
    // 월요일이 아닌 날을 줘도 그 주 월요일로 센다
    assert.equal(leaguePointsCeiling('2026-12-09', '2026-12-08T09:00:00+09:00'), 540);
  });

  it('지금 시각(at)을 주면 합계를 그날 상한으로 자른다 — 내역은 그대로, ceiling을 같이 준다', () => {
    // 월요일 하루에 약속 1회(주 1회 약속) + 세트 20개 + 지난번보다 나아진 세트 4개 = 400 + 40 + 60 = 500
    const before = day('2026-11-30', sets(4, 'barbell-bench-press', 60, 8));
    const monday = day(MONDAY, [...sets(4, 'barbell-bench-press', 62.5, 8), ...sets(16, 'barbell-row', 50, 10)]);
    const honest = leagueWeekPoints({ sessions: [before, monday], weekStart: MONDAY, target: 1, today: MONDAY, at: '2026-12-07T20:00:00+09:00' });
    assert.equal(honest.ceiling, 500);
    assert.equal(honest.total, 500, '정직한 월요일 만점은 상한과 같고 잘리지 않는다');
    assert.equal(honest.promise.points + honest.sets.points + honest.progress.points, 500);
    // 폰 날짜가 서울보다 앞선 폰(다음 날 0시 반) — 이틀치를 셌지만 서울은 아직 월요일이다 → 상한으로
    const tuesday = day('2026-12-08', sets(20, 'barbell-row', 50, 10));
    const ahead = leagueWeekPoints({ sessions: [before, monday, tuesday], weekStart: MONDAY, target: 1, today: '2026-12-08', at: '2026-12-07T20:30:00+09:00' });
    assert.equal(ahead.promise.points + ahead.sets.points + ahead.progress.points, 540);
    assert.equal(ahead.total, 500);
    assert.equal(ahead.ceiling, 500);
    // at이 없으면 예전 그대로(상한 740)
    assert.equal(leagueWeekPoints({ sessions: [before, monday, tuesday], weekStart: MONDAY, target: 1, today: SUNDAY }).total, 540);
    assert.equal(leagueWeekPoints({ sessions: [before, monday], weekStart: MONDAY, target: 1, today: SUNDAY }).ceiling, LEAGUE_MAX_POINTS);
  });

  it('정직한 폰은 잘리지 않는다 — 그날까지 기록만 있으면 어느 요일이든 합계 ≤ 그날 상한', () => {
    const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    const twice = (date: string) => day(date, [...sets(15, 'barbell-row', 50, 10), ...sets(15, 'barbell-row', 52.5, 10).map((item) => ({ ...item, part: 2 as const }))], {
      parts: [{ part: 1, kind: 'strength' }, { part: 2, kind: 'strength' }],
    });
    for (const target of [1, 2, 3, 5]) {
      for (let at = 0; at < dates.length; at += 1) {
        const history = [day('2026-11-30', sets(6, 'barbell-row', 40, 8)), ...dates.slice(0, at + 1).map(twice)];
        const result = leagueWeekPoints({ sessions: history, weekStart: MONDAY, target, today: dates[at]!, at: dates[at] + 'T23:00:00+09:00' });
        const raw = result.promise.points + result.sets.points + result.progress.points;
        assert.ok(raw <= result.ceiling, `주 ${target}회 ${dates[at]} — ${raw}점 > 상한 ${result.ceiling}`);
        assert.equal(result.total, raw);
      }
    }
  });
});

/* ── 참여 권하기 ── */

describe('리그 참여 권하기', () => {
  // 오늘 2026-12-16(수) — 끝난 지난 두 주는 12-07 · 11-30
  const THIS = '2026-12-14';
  const weeks = (kept: Record<string, boolean>) => Object.entries(kept).map(([weekStart, ok]) => ({ weekStart, kept: ok }));
  const base = { thisMonday: THIS, today: '2026-12-16', server: true, joined: false, dismissed: false };

  it('끝난 지난 두 주를 모두 지켰으면 권한다 — 이번 주는 보지 않는다', () => {
    assert.equal(leagueInviteDue({ ...base, weeks: weeks({ '2026-12-14': false, '2026-12-07': true, '2026-11-30': true }) }), true);
    assert.equal(leagueInviteDue({ ...base, weeks: weeks({ '2026-12-07': true, '2026-11-30': false }) }), false);
    assert.equal(leagueInviteDue({ ...base, weeks: weeks({ '2026-12-07': false, '2026-11-30': true }) }), false);
    assert.equal(leagueInviteDue({ ...base, weeks: weeks({ '2026-12-07': true }) }), false, '한 주만 있으면 아니다');
  });

  it('서버 없는 앱 · 이미 참여 · "괜찮습니다"(또는 한 번 참여함)면 권하지 않는다', () => {
    const two = weeks({ '2026-12-07': true, '2026-11-30': true });
    assert.equal(leagueInviteDue({ ...base, weeks: two, server: false }), false);
    assert.equal(leagueInviteDue({ ...base, weeks: two, joined: true }), false);
    assert.equal(leagueInviteDue({ ...base, weeks: two, dismissed: true }), false);
  });

  it('한 번만 — 처음 띄운 날에만 띄우고, 다음 날부터는 안 띄운다', () => {
    const two = weeks({ '2026-12-07': true, '2026-11-30': true });
    assert.equal(leagueInviteDue({ ...base, weeks: two, offeredOn: '2026-12-16' }), true);
    assert.equal(leagueInviteDue({ ...base, weeks: two, offeredOn: '2026-12-15' }), false);
    assert.equal(leagueInviteDue({ ...base, weeks: two, offeredOn: null }), true);
  });

  it('약속 카드와 같은 셈 — 가볍게 하는 주는 줄인 약속을 지키면 지킨 주, 쉼표로 살린 주는 지킨 주가 아니다', () => {
    const at = (dates: string[]) => dates.map((date) => day(date, sets(3)));
    // 주 4회 — 11-30 주는 덜어내는 주(2회), 12-07 주는 4회
    const sessions = at(['2026-11-30', '2026-12-02', '2026-12-07', '2026-12-08', '2026-12-10', '2026-12-11']);
    const streak = buildStreak({ sessions, thisMonday: THIS, target: 4, deloadWeeks: ['2026-11-30'], today: '2026-12-16', lookbackWeeks: 4 });
    assert.equal(leagueInviteDue({ ...base, weeks: streak.weeks }), true);
    const noDeload = buildStreak({ sessions, thisMonday: THIS, target: 4, today: '2026-12-16', lookbackWeeks: 4 });
    assert.equal(leagueInviteDue({ ...base, weeks: noDeload.weeks }), false, '덜어내는 주가 아니면 2회는 못 지킨 주');
    // 넉 주를 지키고 한 주 빠진 사람 — 빠진 주는 쉼표로 살렸지만(연속은 이어진다) 지킨 주는 아니다
    const long = at(['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09', '2026-11-11', '2026-11-13', '2026-11-16', '2026-11-18', '2026-11-20',
      '2026-11-23', '2026-11-25', '2026-11-27', '2026-12-07', '2026-12-09', '2026-12-11']);
    const forgiven = buildStreak({ sessions: long, thisMonday: THIS, target: 3, today: '2026-12-16', lookbackWeeks: 8 });
    assert.equal(forgiven.weeks.find((week) => week.weekStart === '2026-11-30')?.forgiven, true);
    assert.equal(leagueInviteDue({ ...base, weeks: forgiven.weeks }), false);
  });

  it('문구 — 한 줄 · 링크 · 괜찮습니다', () => {
    assert.equal(`${LEAGUE_INVITE_LINE_KO} · ${LEAGUE_INVITE_LINK_KO}`, '2주 연속 약속을 지켰습니다 · 주간 리그 참여해 보기 ›');
    assert.equal(LEAGUE_INVITE_DISMISS_KO, '괜찮습니다');
  });
});

describe('기록 탭의 리그 참여 카드 — 사다리 둘을 첫날부터 같이 두지 않는다', () => {
  const THIS = '2026-12-14';
  const weeks = (kept: Record<string, boolean>) => Object.entries(kept).map(([weekStart, ok]) => ({ weekStart, kept: ok }));
  const base = { thisMonday: THIS, today: '2026-12-16', server: true, joined: false, dismissed: false, weeks: [] as { weekStart: string; kept: boolean }[] };
  const two = weeks({ '2026-12-07': true, '2026-11-30': true });

  it('처음 온 사람(지킨 주 없음)에게는 없다 — 서버가 있어도, 없어도', () => {
    assert.equal(leagueJoinCardDue(base), false);
    assert.equal(leagueJoinCardDue({ ...base, server: false }), false);
    assert.equal(leagueJoinCardDue({ ...base, weeks: weeks({ '2026-12-07': true }) }), false, '한 주만 지켰으면 아직');
  });

  it('권할 때가 되면(두 주 연속 약속) — 운동 끝 카드에 권하기를 아직 안 띄웠어도 있다', () => {
    assert.equal(leagueJoinCardDue({ ...base, weeks: two }), true);
    assert.equal(leagueJoinCardDue({ ...base, weeks: two, server: false }), false, '서버 없는 앱은 권하지 않는다');
  });

  it('권하기를 한 번 보았거나 "괜찮습니다"를 눌렀으면(그만둔 사람 포함) 계속 있다 — 지킨 주가 끊겨도', () => {
    assert.equal(leagueJoinCardDue({ ...base, offeredOn: '2026-12-09' }), true);
    assert.equal(leagueJoinCardDue({ ...base, dismissed: true }), true);
    assert.equal(leagueJoinCardDue({ ...base, member: true }), true, '참여했다가 로그아웃한 사람 — 다시 로그인하는 길');
  });

  it('참여한 사람은 리그 카드를 본다 — 참여 카드는 없다', () => {
    assert.equal(leagueJoinCardDue({ ...base, weeks: two, joined: true, dismissed: true }), false);
  });
});
