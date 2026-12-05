import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { plannedRestDay, weekCatchUp, type CatchUpInput } from '../weekCatchUp.ts';
import { addDays } from '../volume.ts';
import type { SessionTemplate } from '../session.ts';
import type { SessionLog } from '../types.ts';
import { index } from './helpers.ts';

/**
 * 이번 주가 밀렸을 때 — 남은 날에 다 못 하면 놓을 수 있는 만큼, 덜 한 부위부터. 다 할 수 있으면 아무 말도 안 한다.
 */

const MONDAY = '2026-11-30';
const day = (offset: number) => addDays(MONDAY, offset);

const slot = (exerciseId: string, sets = 3) => ({ exerciseId, sets, repRange: { min: 8, max: 12 } });

/** 주 4회 상하체 — 월 · 화 · 목 · 금 */
const UPPER_LOWER: SessionTemplate[] = [
  { name: '상체 A', slots: [slot('barbell-bench-press'), slot('lat-pulldown'), slot('lateral-raise')] },
  { name: '하체 A', slots: [slot('back-squat'), slot('romanian-deadlift'), slot('standing-calf-raise')] },
  { name: '상체 B', slots: [slot('dumbbell-bench-press'), slot('seated-cable-row'), slot('face-pull')] },
  { name: '하체 B', slots: [slot('conventional-deadlift'), slot('leg-press'), slot('glute-ham-raise')] },
];
const FOUR_DAYS = [0, 1, 3, 4];

/** 주 3회 전신 — 월 · 수 · 금. 날마다 같은 부위를 크게 쓴다 */
const FULL_BODY: SessionTemplate[] = [
  { name: '전신 A', slots: [slot('back-squat'), slot('barbell-bench-press'), slot('lat-pulldown')] },
  { name: '전신 B', slots: [slot('romanian-deadlift'), slot('dumbbell-bench-press'), slot('seated-cable-row')] },
  { name: '전신 C', slots: [slot('leg-press'), slot('barbell-bench-press'), slot('one-arm-dumbbell-row')] },
];

/** 그날 템플릿 그대로 한 기록 */
function did(date: string, template: SessionTemplate): SessionLog {
  return {
    date,
    sets: template.slots.flatMap((item) => Array.from({ length: item.sets }, () => ({ exerciseId: item.exerciseId, weightKg: 40, reps: 10, rir: 2 }))),
  };
}

function input(over: Partial<CatchUpInput>): CatchUpInput {
  return {
    templates: UPPER_LOWER, index, monday: MONDAY, today: day(4), done: 0, target: 4,
    history: [], plannedWeekdays: FOUR_DAYS, level: 'intermediate', ...over,
  };
}

describe('이번 주가 밀렸을 때 — 고르기', () => {
  it('금요일, 주 4회 중 월요일 상체 ①만 했다 — 남은 3일에 2번 · 하체 ① · 상체 ②', () => {
    const plan = weekCatchUp(input({ today: day(4), done: 1, history: [did(day(0), UPPER_LOWER[0]!)] }));
    assert.ok(plan);
    assert.equal(plan.daysLeft, 3);
    assert.equal(plan.sessionsLeft, 3);
    assert.deepEqual(plan.days, [1, 2]);
    assert.deepEqual(plan.names, ['하체 ①', '상체 ②']);
    assert.equal(plan.title, '이번 주 남은 3일에 2번만 해도 됩니다');
    assert.equal(plan.daysLine, '하체 ① · 상체 ②');
    // 하루에 하나씩 — 금 · 토
    assert.deepEqual(plan.dates, [day(4), day(5)]);
    assert.match(plan.note, /약속 횟수는 그대로/);
    assert.doesNotMatch(plan.title + plan.note, /디로드|볼륨|RIR/);
  });

  it('남은 날에 다 놓을 수 있으면 아무것도 말하지 않는다 — 목요일 1번(목 · 금 · 일), 제때 하는 주', () => {
    assert.equal(weekCatchUp(input({ today: day(3), done: 1, history: [did(day(0), UPPER_LOWER[0]!)] })), null);
    const onTrack = [did(day(0), UPPER_LOWER[0]!), did(day(1), UPPER_LOWER[1]!)];
    assert.equal(weekCatchUp(input({ today: day(3), done: 2, history: onTrack })), null);
    // 월요일을 놓친 화요일 — 아직 엿새가 남았다
    assert.equal(weekCatchUp(input({ today: day(1), done: 0 })), null);
  });

  it('덜 한 부위부터 — 상체만 두 번 한 주의 일요일은 차례(상체 ②)가 아니라 하체', () => {
    // 상체 ①을 하고 다른 날 고르기로 상체 ②를 한 번 더 했다 → 차례는 상체 ② · 하체 ②
    const history = [did(day(0), UPPER_LOWER[0]!), did(day(2), UPPER_LOWER[2]!)];
    const plan = weekCatchUp(input({ today: day(6), done: 2, history }));
    assert.ok(plan);
    assert.equal(plan.title, '이번 주는 하루 남았습니다 · 1번만 해도 됩니다');
    assert.deepEqual(plan.names, ['하체 ②']);
  });

  it('같은 부위를 크게 쓰는 날(전신)은 이틀 연속 두지 않는다 — 토요일 1번만', () => {
    const plan = weekCatchUp(input({
      templates: FULL_BODY, plannedWeekdays: [0, 2, 4], target: 3, today: day(5), done: 1, history: [did(day(0), FULL_BODY[0]!)],
    }));
    assert.ok(plan);
    assert.equal(plan.title, '이번 주 남은 2일에 1번만 해도 됩니다');
    assert.deepEqual(plan.names, ['전신 ②']);
  });

  it('어제까지 이어서 한 날도 센다 — 수 · 목을 하고 금요일이면 금요일은 쉬고 토 · 일', () => {
    const history = [did(day(2), UPPER_LOWER[0]!), did(day(3), UPPER_LOWER[1]!)];
    assert.equal(weekCatchUp(input({ today: day(4), done: 2, history })), null);
    // 같은 주에 하나 더 남았으면(목표 5) 토 · 일 둘로 모자라다
    const plan = weekCatchUp(input({ today: day(4), done: 2, target: 5, history, templates: [...UPPER_LOWER, UPPER_LOWER[0]!] }));
    assert.ok(plan);
    assert.deepEqual(plan.dates, [day(5), day(6)]);
  });

  it('하루에 두 번은 권하지 않는다 — 처음 하는 사람도, 아무도', () => {
    for (const level of ['beginner', 'intermediate'] as const) {
      const plan = weekCatchUp(input({ level, today: day(6), done: 0 }));
      assert.ok(plan);
      assert.equal(plan.days.length, 1);
      assert.equal(new Set(plan.dates).size, plan.dates.length);
    }
  });

  it('가볍게 하는 주는 줄어든 약속(2번)으로 본다 — 토요일 0번은 토 · 일로 되고, 일요일이면 1번', () => {
    assert.equal(weekCatchUp(input({ target: 2, today: day(5), done: 0 })), null);
    const plan = weekCatchUp(input({ target: 2, today: day(6), done: 0 }));
    assert.ok(plan);
    assert.equal(plan.sessionsLeft, 2);
    assert.equal(plan.days.length, 1);
  });

  it('오늘 이미 했으면 내일부터 — 일요일에 했으면 남은 날이 없다', () => {
    assert.equal(weekCatchUp(input({ today: day(6), done: 1, trainedToday: true, history: [did(day(6), UPPER_LOWER[0]!)] })), null);
    const plan = weekCatchUp(input({ today: day(5), done: 1, trainedToday: true, history: [did(day(5), UPPER_LOWER[0]!)] }));
    assert.ok(plan);
    assert.equal(plan.daysLeft, 1);
    assert.deepEqual(plan.dates, [day(6)]);
  });

  it('내 루틴의 날은 고르기만 하고 고치지 않는다', () => {
    const routine = UPPER_LOWER.map((template) => ({ ...template, fixed: true, slots: template.slots.map((item) => ({ ...item })) }));
    const before = JSON.stringify(routine);
    const plan = weekCatchUp(input({ templates: routine, today: day(4), done: 1, history: [did(day(0), routine[0]!)] }));
    assert.ok(plan);
    assert.deepEqual(plan.names, ['하체 ①', '상체 ②']);
    assert.equal(JSON.stringify(routine), before);
  });

  it('약속을 다 채웠으면 · 프로그램이 비었으면 없다', () => {
    assert.equal(weekCatchUp(input({ done: 4 })), null);
    assert.equal(weekCatchUp(input({ templates: [] })), null);
  });
});

describe('이번 주가 밀렸을 때 — 계획상 쉬는 날', () => {
  const base = { monday: MONDAY, plannedWeekdays: FOUR_DAYS, target: 4 };

  it('운동하러 가는 요일이 아니고, 쉬어도 남은 요일에 다 할 수 있으면 쉬는 날', () => {
    assert.equal(plannedRestDay({ ...base, today: day(2), done: 2 }), true);
    assert.equal(plannedRestDay({ ...base, today: day(6), done: 3 }), false);
  });

  it('밀린 주의 쉬는 요일은 쉬는 날이 아니다 · 운동하러 가는 요일도 아니다', () => {
    assert.equal(plannedRestDay({ ...base, today: day(2), done: 1 }), false);
    assert.equal(plannedRestDay({ ...base, today: day(3), done: 2 }), false);
  });

  it('약속을 채운 날은 여기서 보지 않는다(앱의 쉬는 날이 따로 있다)', () => {
    assert.equal(plannedRestDay({ ...base, today: day(5), done: 4 }), false);
  });

  it('고른 날로 마무리하는 중이면 그 날짜로 — 사이에 낀 날 · 다 한 뒤는 쉬는 날', () => {
    const plannedDates = [day(4), day(6)];
    assert.equal(plannedRestDay({ ...base, today: day(5), done: 2, target: 3, plannedDates }), true);
    assert.equal(plannedRestDay({ ...base, today: day(6), done: 2, target: 3, plannedDates }), false);
    assert.equal(plannedRestDay({ ...base, today: day(6), done: 3, target: 3, plannedDates }), true);
  });
});
