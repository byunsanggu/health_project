import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { WEEKDAY_LABELS_KO, buildSchedule, type Weekday } from '../schedule.ts';
import { buildProgram, type OnboardingAnswers } from '../onboarding.ts';
import { COMMON_EQUIPMENT_IDS } from '../equipment.ts';
import { index } from './helpers.ts';
import type { SessionTemplate } from '../session.ts';

function answers(overrides: Partial<OnboardingAnswers> = {}): OnboardingAnswers {
  return {
    selfReportedLevel: 'intermediate',
    monthsTraining: 18,
    bodyweightKg: 78,
    daysPerWeek: 4,
    goals: ['hypertrophy'],
    gym: { equipmentIds: COMMON_EQUIPMENT_IDS },
    ...overrides,
  };
}

function templatesFor(days: number): SessionTemplate[] {
  return buildProgram(answers({ daysPerWeek: days }), 'intermediate').templates;
}

function gaps(weekdays: readonly Weekday[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < weekdays.length; i += 1) out.push(weekdays[i]! - weekdays[i - 1]!);
  out.push(7 - weekdays[weekdays.length - 1]! + weekdays[0]!);
  return out;
}

describe('buildSchedule', () => {
  it('요청한 횟수만큼 배치하고 나머지를 휴식일로 둔다', () => {
    for (const days of [2, 3, 4, 5]) {
      const schedule = buildSchedule({ templates: templatesFor(days), daysPerWeek: days, index });
      assert.equal(schedule.sessions.length, days);
      assert.equal(schedule.restDays.length, 7 - days);
      assert.equal(
        new Set(schedule.sessions.map((s) => s.weekday)).size,
        days,
        '같은 요일에 두 번 넣지 않는다',
      );
    }
  });

  it('훈련일을 한쪽에 몰지 않고 주에 펴 놓는다', () => {
    const schedule = buildSchedule({ templates: templatesFor(3), daysPerWeek: 3, index });
    assert.ok(Math.min(...gaps(schedule.sessions.map((s) => s.weekday))) >= 2);
  });

  it('요일마다 한국어 이름을 붙인다', () => {
    const schedule = buildSchedule({ templates: templatesFor(3), daysPerWeek: 3, index });
    for (const item of schedule.sessions) {
      assert.equal(item.label, WEEKDAY_LABELS_KO[item.weekday]);
    }
  });

  it('가능한 요일이 정해져 있으면 그 안에서 가장 고르게 편다', () => {
    const available: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
    const schedule = buildSchedule({
      templates: templatesFor(3), daysPerWeek: 3, availableWeekdays: available, index,
    });
    assert.ok(schedule.sessions.every((s) => available.includes(s.weekday)));
    assert.ok(Math.min(...gaps(schedule.sessions.map((s) => s.weekday))) >= 2);
  });

  it('가능한 요일이 부족하면 있는 만큼만 쓴다', () => {
    const schedule = buildSchedule({
      templates: templatesFor(4), daysPerWeek: 4, availableWeekdays: [0, 3], index,
    });
    assert.equal(schedule.sessions.length, 2);
  });

  it('연속 훈련일이 단계 권장을 넘으면 경고한다', () => {
    const schedule = buildSchedule({
      templates: templatesFor(4), daysPerWeek: 4, level: 'beginner',
      availableWeekdays: [0, 1, 2, 5], index,
    });
    assert.ok(schedule.warnings.some((w) => w.includes('연속 훈련')));
  });

  it('고급자에게는 3일 연속까지는 경고하지 않는다', () => {
    const schedule = buildSchedule({
      templates: templatesFor(4), daysPerWeek: 4, level: 'advanced',
      availableWeekdays: [0, 1, 2, 5], index,
    });
    assert.ok(!schedule.warnings.some((w) => w.includes('연속 훈련')));
  });

  it('붙어 있는 날에 같은 부위가 겹치지 않도록 세션 순서를 고른다', () => {
    // 상체 A · 상체 B 가 월·화로 붙지 않아야 한다
    const schedule = buildSchedule({ templates: templatesFor(4), daysPerWeek: 4, index });
    for (let i = 1; i < schedule.sessions.length; i += 1) {
      if (schedule.sessions[i]!.gapDays > 1) continue;
      const previous = schedule.sessions[i - 1]!.templateName;
      const current = schedule.sessions[i]!.templateName;
      const bothUpper = previous.startsWith('상체') && current.startsWith('상체');
      const bothLower = previous.startsWith('하체') && current.startsWith('하체');
      assert.ok(!bothUpper && !bothLower, `${previous} → ${current}`);
    }
  });

  it('부위별 주간 빈도를 세어 준다', () => {
    const schedule = buildSchedule({ templates: templatesFor(4), daysPerWeek: 4, index });
    const chest = schedule.muscleFrequency.find((item) => item.muscle === 'chest');
    assert.ok(chest && chest.sessions >= 2, '가슴이 주 2회 이상');
    assert.ok(schedule.notes.some((note) => note.includes('휴식')));
  });

  it('주 1회도 처리한다', () => {
    const schedule = buildSchedule({ templates: templatesFor(2).slice(0, 1), daysPerWeek: 1, index });
    assert.equal(schedule.sessions.length, 1);
    assert.equal(schedule.restDays.length, 6);
  });
});

describe('이번 주 칸', () => {
  it('목요일에 시작 — 앞의 날은 비우고, 오늘 A · 내일 B, 목표(2번)를 채우면 나머지는 휴식', async () => {
    const { weekView } = await import('../schedule.ts');
    const cells = weekView({
      monday: '2026-10-19', today: '2026-10-22', trainedDates: [], todayDone: false,
      templateNames: ['전신 A', '전신 B', '전신 C'], todayIndex: 0, plannedWeekdays: [0, 2, 4],
      target: 2, startDate: '2026-10-22',
    });
    assert.deepEqual(cells.map((cell) => cell.kind), ['before', 'before', 'before', 'today', 'planned', 'rest', 'rest']);
    assert.deepEqual(cells.map((cell) => cell.name).slice(3, 5), ['전신 A', '전신 B']);
  });

  it('한 날은 한 순서대로 이름이 붙고, 오늘 한 것은 한 날로', async () => {
    const { weekView } = await import('../schedule.ts');
    const cells = weekView({
      monday: '2026-10-19', today: '2026-10-23', trainedDates: ['2026-10-19', '2026-10-21'], todayDone: true,
      templateNames: ['A', 'B', 'C'], todayIndex: 2, plannedWeekdays: [0, 2, 4], target: 3,
    });
    assert.deepEqual(cells.map((cell) => cell.kind + ':' + cell.name),
      ['done:A', 'rest:휴식', 'done:B', 'rest:휴식', 'done:C', 'rest:휴식', 'rest:휴식']);
  });

  it('밀렸으면 가기로 한 요일 다음에 남은 다른 날로 채운다', async () => {
    const { weekView } = await import('../schedule.ts');
    const cells = weekView({
      monday: '2026-10-19', today: '2026-10-23', trainedDates: [], todayDone: false,
      templateNames: ['A', 'B', 'C'], todayIndex: 0, plannedWeekdays: [0, 2, 4], target: 3,
    });
    // 금(오늘) A · 토 B · 일 C — 주 3번을 지키려면 남은 날이 이것뿐이다
    assert.deepEqual(cells.slice(4).map((cell) => cell.kind + ':' + cell.name), ['today:A', 'planned:B', 'planned:C']);
  });

  it('오늘이 계획상 쉬는 요일이면 오늘 칸은 휴식 — 오늘 할 차례는 다음 운동 요일로(오늘 화면 "쉬는 요일"과 같은 말)', async () => {
    const { weekView } = await import('../schedule.ts');
    // 주 4회(월 · 화 · 목 · 금), 월 · 화를 했고 오늘은 수요일
    const input = {
      monday: '2026-12-07', today: '2026-12-09', trainedDates: ['2026-12-07', '2026-12-08'], todayDone: false,
      templateNames: ['상체 ①', '하체 ①', '상체 ②', '하체 ②'], todayIndex: 2, plannedWeekdays: [0, 1, 3, 4], target: 4,
    };
    assert.deepEqual(weekView({ ...input, todayRest: true }).map((cell) => cell.kind + ':' + cell.name),
      ['done:상체 ①', 'done:하체 ①', 'rest:휴식', 'planned:상체 ②', 'planned:하체 ②', 'rest:휴식', 'rest:휴식']);
    // 전에는 오늘 칸이 "상체 ②"이고 금요일이 휴식이었다
    assert.deepEqual(weekView(input).slice(2, 5).map((cell) => cell.kind + ':' + cell.name), ['today:상체 ②', 'planned:하체 ②', 'rest:휴식']);
    // 쉬는 날이라도 오늘 운동을 했으면 한 날로
    assert.equal(weekView({ ...input, todayRest: true, todayDone: true })[2]!.kind, 'done');
  });
});
