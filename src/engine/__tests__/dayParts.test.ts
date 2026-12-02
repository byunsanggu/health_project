import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BEGINNER_SOLO_WEEKS,
  EXTRA_MAX_LIFTS,
  EXTRA_SETS,
  MAX_PARTS,
  circuitMuscleWeights,
  extraPartItems,
  hasTwoParts,
  mainMuscles,
  muscleWeights,
  otherDayIndexes,
  partMinutes,
  partName,
  partOf,
  partTimeOf,
  partTitle,
  secondOverlapLine,
  secondWorkoutPlan,
  setsMuscleWeights,
  sharedMainMuscles,
  splitParts,
} from '../dayParts.ts';
import { buildStreak, workoutCount } from '../streak.ts';
import { seasonProgress, type SeasonWindow } from '../season.ts';
import { weekView } from '../schedule.ts';
import { BACKUP_FORMAT, readBackup } from '../backup.ts';
import { LIGHT_NOTE_KO, SECOND_CIRCUIT_BASE_KO, circuitHardGate, swapCircuit } from '../circuit.ts';
import { runOnboarding } from '../onboarding.ts';
import { COMMON_EQUIPMENT_IDS } from '../equipment.ts';
import { index } from './helpers.ts';
import type { MuscleGroup, SessionLog, SetLog } from '../types.ts';

const bench = (part?: 1 | 2, extra: Partial<SetLog> = {}): SetLog => ({ exerciseId: 'barbell-bench-press', weightKg: 60, reps: 8, rir: 2, ...(part ? { part } : {}), ...extra });
const squat = (part?: 1 | 2, extra: Partial<SetLog> = {}): SetLog => ({ exerciseId: 'back-squat', weightKg: 80, reps: 8, rir: 2, ...(part ? { part } : {}), ...extra });
const circuitResult = (date: string, part?: 1 | 2) => ({
  id: 'circuit-' + date + (part ?? ''), date, name: '오늘의 서킷', benchmark: null, signature: 's', format: 'amrap', shape: 'rounds', minutes: 12,
  scales: { 'goblet-squat': 'base', 'push-up': 'base' }, moves: [], fatigueLoad: 1, ...(part ? { part } : {}),
});
const MORNING = Date.parse('2026-10-19T08:00:00+09:00');
const EVENING = Date.parse('2026-10-19T18:00:00+09:00');

/** 아침 상체 · 저녁 하체(프로그램 다음 날) */
const twoStrength = (date: string): SessionLog => ({
  date,
  sets: [bench(1), bench(1), squat(2), squat(2)],
  parts: [
    { part: 1, kind: 'strength', startedAt: MORNING, endedAt: MORNING + 48 * 60000, name: '상체 A' },
    { part: 2, kind: 'strength', startedAt: EVENING, endedAt: EVENING + 50 * 60000, name: '하체 A' },
  ],
});

const program = (days: number) => runOnboarding({
  selfReportedLevel: 'intermediate', monthsTraining: 18, bodyweightKg: 78, sex: 'male', daysPerWeek: days,
  goals: ['hypertrophy'], gym: { equipmentIds: COMMON_EQUIPMENT_IDS.slice() },
}).program;
const dayWeights = (days: number, at: number) => muscleWeights(program(days).templates[at]!.slots.map((slot) => ({ exercise: index.get(slot.exerciseId), sets: slot.sets })));

describe('하루 두 번 운동 — 몇 번째 운동인가 · 아침 · 낮 · 저녁', () => {
  it('part 칸이 2면 두 번째, 없으면(예전 기록) 첫 번째다', () => {
    assert.equal(partOf(bench()), 1);
    assert.equal(partOf(bench(1)), 1);
    assert.equal(partOf(bench(2)), 2);
    assert.equal(partOf({ part: '2' }), 1);
    assert.equal(partOf(null), 1);
  });

  it('12시 전 아침, 12~17시 낮, 17시부터 저녁', () => {
    assert.equal(partTimeOf(6), 'morning');
    assert.equal(partTimeOf(11), 'morning');
    assert.equal(partTimeOf(12), 'midday');
    assert.equal(partTimeOf(16), 'midday');
    assert.equal(partTimeOf(17), 'evening');
    assert.equal(partTimeOf(23), 'evening');
  });

  it('기록 한 줄은 "아침 · 상체 ① 48분" · "저녁 · 서킷 30분"', () => {
    assert.equal(partTitle({ hour: 8, kind: 'strength', name: '상체 A', minutes: 48 }), '아침 · 상체 ① 48분');
    assert.equal(partTitle({ hour: 19, kind: 'circuit', name: '오늘의 서킷', minutes: 30 }), '저녁 · 서킷 30분');
    assert.equal(partTitle({ hour: 13, kind: 'cardio', minutes: 20 }), '낮 · 유산소 20분');
    // 시각 · 분을 모르면 빼고
    assert.equal(partTitle({ hour: null, kind: 'strength', name: '하체 B' }), '하체 ②');
    assert.equal(partName('strength'), '근력 운동');
  });

  it('운동 분은 시작 · 끝이 다 있을 때만', () => {
    assert.equal(partMinutes({ startedAt: MORNING, endedAt: MORNING + 48 * 60000 }), 48);
    assert.equal(partMinutes({ startedAt: MORNING, endedAt: MORNING + 10000 }), 1);
    assert.equal(partMinutes({ startedAt: MORNING }), null);
    assert.equal(partMinutes({ startedAt: MORNING, endedAt: MORNING - 1 }), null);
  });
});

describe('하루 기록을 운동마다 가른다', () => {
  it('예전 기록(parts 없음)은 하나로 — 세트가 있으면 근력', () => {
    const old: SessionLog = { date: '2026-10-12', sets: [bench(), bench()] };
    assert.equal(hasTwoParts(old), false);
    const views = splitParts(old);
    assert.equal(views.length, 1);
    assert.equal(views[0]!.kind, 'strength');
    assert.equal(views[0]!.sets.length, 2);
  });

  it('둘이면 part 칸으로 — 세트 · 서킷 · 유산소가 제 운동으로 간다', () => {
    const day: SessionLog = {
      date: '2026-10-19',
      sets: [bench(), bench(1)],
      cardio: [{ exerciseId: 'rower', minutes: 20, zone: 'steady', part: 2 }],
      circuit: [circuitResult('2026-10-19', 2)],
      parts: [{ part: 1, kind: 'strength', name: '상체 A' }, { part: 2, kind: 'circuit' }],
    };
    const [one, two] = splitParts(day);
    assert.equal(one!.kind, 'strength');
    assert.equal(one!.sets.length, 2, '칸 없는 세트도 첫 운동');
    assert.equal(one!.circuit.length + one!.cardio.length, 0);
    assert.equal(two!.kind, 'circuit');
    assert.equal(two!.sets.length, 0);
    assert.equal(two!.circuit.length, 1);
    assert.equal(two!.cardio.length, 1);
  });
});

describe('몇 번으로 세나 — 약속 · 시즌 · 차례', () => {
  it('예전 기록은 그대로 0 · 1', () => {
    assert.equal(workoutCount({ sets: [] }), 0);
    assert.equal(workoutCount({ sets: [bench(undefined, { warmup: true })] }), 0);
    assert.equal(workoutCount({ sets: [bench()] }), 1);
    assert.equal(workoutCount({ sets: [], circuit: [circuitResult('2026-10-19')] }), 1);
  });

  it('두 번째가 프로그램 다음 날(근력)이면 2', () => {
    assert.equal(workoutCount(twoStrength('2026-10-19')), 2);
  });

  it('서킷 · 유산소를 덧붙인 날은 두 번 세지 않는다', () => {
    const circuitAdd: SessionLog = { date: '2026-10-19', sets: [bench(1)], circuit: [circuitResult('2026-10-19', 2)], parts: [{ part: 1, kind: 'strength' }, { part: 2, kind: 'circuit' }] };
    const cardioAdd: SessionLog = { date: '2026-10-19', sets: [bench(1)], cardio: [{ exerciseId: 'rower', minutes: 20, zone: 'steady', part: 2 }], parts: [{ part: 1, kind: 'strength' }, { part: 2, kind: 'cardio' }] };
    assert.equal(workoutCount(circuitAdd), 1);
    assert.equal(workoutCount(cardioAdd), 1);
  });

  it('서킷 먼저 · 근력 나중도 2 — 두 번째 근력에 본세트가 없으면 1', () => {
    const circuitFirst: SessionLog = { date: '2026-10-19', sets: [squat(2)], circuit: [circuitResult('2026-10-19', 1)], parts: [{ part: 1, kind: 'circuit' }, { part: 2, kind: 'strength' }] };
    assert.equal(workoutCount(circuitFirst), 2);
    const empty: SessionLog = { date: '2026-10-19', sets: [bench(1), squat(2, { warmup: true })], parts: [{ part: 1, kind: 'strength' }, { part: 2, kind: 'strength' }] };
    assert.equal(workoutCount(empty), 1);
  });

  it('한 주 약속은 운동 횟수 — 하루 두 번 프로그램 날은 2, 날짜가 겹쳐 들어와도 한 번', () => {
    const monday = '2026-10-19';
    const streak = buildStreak({ sessions: [twoStrength(monday), twoStrength(monday), { date: '2026-10-21', sets: [bench()] }], thisMonday: monday, target: 4, today: '2026-10-21' });
    assert.equal(streak.thisWeek.days, 3);
    assert.equal(streak.message, '한 번만 더 나오면 이번 주도 지킵니다.');
  });

  it('시즌 점수도 같은 셈 — 하루 두 번 프로그램 날은 두 번 몫', () => {
    const window: SeasonWindow = { start: '2026-10-19', peak: '2026-11-09', end: '2026-11-15', weeks: ['2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09'] } as SeasonWindow;
    const one = seasonProgress({ sessions: [{ date: '2026-10-19', sets: [bench()] }], window, target: 4, today: '2026-10-20' });
    const two = seasonProgress({ sessions: [twoStrength('2026-10-19')], window, target: 4, today: '2026-10-20' });
    assert.equal(one.weeks[0]!.credited, 1);
    assert.equal(two.weeks[0]!.credited, 2);
    assert.ok(two.score > one.score);
  });
});

describe('이번 주 칸 — 날마다 한 칸, 차례는 운동 수만큼', () => {
  const names = ['상체 ①', '하체 ①', '상체 ②', '하체 ②'];
  it('두 번 한 날은 두 날 이름, 다음 계획일은 그다음 날부터', () => {
    const cells = weekView({
      monday: '2026-10-19', today: '2026-10-21', trainedDates: ['2026-10-19'], trainedCounts: { '2026-10-19': 2 },
      todayDone: false, templateNames: names, todayIndex: 2, plannedWeekdays: [0, 1, 3, 4], target: 4,
    });
    assert.equal(cells[0]!.name, '상체 ① · 하체 ①');
    assert.equal(cells[2]!.kind, 'today');
    assert.equal(cells[2]!.name, '상체 ②');
    const planned = cells.filter((cell) => cell.kind === 'planned');
    // 4번 중 2번 했고 오늘 한 번 — 남은 계획일은 하나(하체 ②)
    assert.deepEqual(planned.map((cell) => cell.name), ['하체 ②']);
  });

  it('오늘 두 번 — 오늘 칸 이름 · 운동 수 · 다음 차례를 받는다', () => {
    const cells = weekView({
      monday: '2026-10-19', today: '2026-10-19', trainedDates: [], todayDone: true, todayCount: 2, todayName: '상체 ① · 하체 ①',
      nextIndex: 2, templateNames: names, todayIndex: 1, plannedWeekdays: [0, 1, 3, 4], target: 4,
    });
    assert.equal(cells[0]!.name, '상체 ① · 하체 ①');
    assert.deepEqual(cells.filter((cell) => cell.kind === 'planned').map((cell) => cell.name), ['상체 ②', '하체 ②']);
  });

  it('칸을 안 주면 예전 그대로', () => {
    const cells = weekView({
      monday: '2026-10-19', today: '2026-10-20', trainedDates: ['2026-10-19'], todayDone: false, templateNames: names,
      todayIndex: 1, plannedWeekdays: [0, 1, 3, 4], target: 4,
    });
    assert.equal(cells[0]!.name, '상체 ①');
    assert.deepEqual(cells.filter((cell) => cell.kind === 'planned').map((cell) => cell.name), ['상체 ②', '하체 ②']);
  });
});

describe('부위가 겹치는가 — 다음 운동 미리 하기', () => {
  it('주로 쓰는 부위는 가장 많이 쓰는 곳의 절반 넘게 쓰는 곳', () => {
    const weights = muscleWeights([{ exercise: index.get('barbell-bench-press'), sets: 4 }, { exercise: index.get('lateral-raise'), sets: 1 }]);
    const main = mainMuscles(weights);
    assert.equal(main[0], 'chest');
    assert.ok(!main.includes('sideDelt'), '한 세트 옆어깨는 주가 아니다');
  });

  it('상체 · 하체 번갈아는 겹치지 않고, 전신은 늘 겹친다', () => {
    assert.deepEqual(sharedMainMuscles(dayWeights(4, 0), dayWeights(4, 1)), []);
    assert.deepEqual(sharedMainMuscles(dayWeights(4, 1), dayWeights(4, 2)), []);
    assert.ok(sharedMainMuscles(dayWeights(3, 0), dayWeights(3, 1)).length > 0);
    assert.ok(sharedMainMuscles(dayWeights(2, 0), dayWeights(2, 1)).length > 0);
  });

  it('미는 날 다음 당기는 날도 된다(주 6회)', () => {
    assert.deepEqual(sharedMainMuscles(dayWeights(6, 0), dayWeights(6, 1)), []);
  });

  it('한 세트들 · 서킷이 쓴 부위', () => {
    const lifted = setsMuscleWeights([bench(), bench(), bench(undefined, { warmup: true }), bench(undefined, { reps: 0 })], (id) => index.get(id));
    assert.ok((lifted.chest ?? 0) > 0);
    const viaCircuit = circuitMuscleWeights([circuitResult('2026-10-19')], (id) => index.get(id));
    assert.ok((viaCircuit.quads ?? 0) > 0 && (viaCircuit.chest ?? 0) > 0);
  });
});

describe('두 번째 운동으로 무엇을 고를 수 있나', () => {
  const upper = dayWeights(4, 0);
  const lower = dayWeights(4, 1);
  const base = { partsDone: 1, first: 'strength' as const, level: 'intermediate' as const, programWeek: 3, earlier: upper, next: lower };

  it('상체 뒤 하체 — 다음 운동 미리 하기 · 다른 날 고르기 · 서킷 · 유산소', () => {
    const plan = secondWorkoutPlan(base);
    assert.equal(plan.open, true);
    assert.equal(plan.nextDay, true);
    assert.equal(plan.why, null);
    assert.equal(plan.overlap, false);
    assert.equal(plan.extraDay, true);
    assert.equal(plan.circuit, true);
    assert.equal(plan.cardio, true);
  });

  it('겹쳐도 미리 하기를 고를 수 있다 — 겹친다는 표시(전신 · 상체 또 하기)', () => {
    // "하체 말고도 그냥 상체 또 할 수도 있는 거고" — 막지 않고 한 줄로 알린다
    const plan = secondWorkoutPlan({ ...base, earlier: dayWeights(3, 0), next: dayWeights(3, 1) });
    assert.equal(plan.nextDay, true);
    assert.equal(plan.why, null);
    assert.equal(plan.overlap, true);
    assert.ok(plan.shared.length > 0);
    assert.equal(plan.circuit, true);
    const upperAgain = secondWorkoutPlan({ ...base, earlier: dayWeights(4, 0), next: dayWeights(4, 2) });
    assert.equal(upperAgain.nextDay, true);
    assert.equal(upperAgain.overlap, true, '상체 뒤 상체는 겹친다');
  });

  it('초보는 처음 4주 동안 미리 하기 · 다른 날 고르기가 없다', () => {
    const early = secondWorkoutPlan({ ...base, level: 'beginner', programWeek: 0 });
    assert.equal(early.why, 'beginner');
    assert.equal(early.extraDay, false);
    assert.equal(early.circuit, true, '서킷은 그대로');
    assert.equal(secondWorkoutPlan({ ...base, level: 'beginner', programWeek: BEGINNER_SOLO_WEEKS - 1 }).nextDay, false);
    const later = secondWorkoutPlan({ ...base, level: 'beginner', programWeek: BEGINNER_SOLO_WEEKS });
    assert.equal(later.nextDay, true);
    assert.equal(later.extraDay, true);
  });

  it('하루 두 번까지 — 두 번 했으면 아무것도 없다', () => {
    const plan = secondWorkoutPlan({ ...base, partsDone: MAX_PARTS });
    assert.equal(plan.open, false);
    assert.equal(plan.nextDay || plan.circuit || plan.cardio || plan.extraDay, false);
  });

  it('서킷 먼저면 근력(다음 날)만 — 서킷 · 유산소는 없다', () => {
    const plan = secondWorkoutPlan({ ...base, first: 'circuit' });
    assert.equal(plan.nextDay, true);
    assert.equal(plan.circuit, false);
    assert.equal(plan.cardio, false);
  });

  it('다음 날이 없으면 까닭 없음(none)', () => {
    assert.equal(secondWorkoutPlan({ ...base, next: null }).why, 'none');
  });

  it('겹칠 때 한 줄 — 아침이면 "오전에"', () => {
    assert.equal(secondOverlapLine('morning'), '오전에 한 부위와 겹칩니다 · 회복이 덜 돼 무게가 덜 나올 수 있습니다');
    assert.ok(secondOverlapLine('evening').startsWith('아까 '));
  });
});

describe('다른 날 고르기 — 보충 운동은 가볍게, 차례 · 약속은 그대로', () => {
  it('앞 운동의 날과 차례상 다음 날을 뺀 나머지 날', () => {
    assert.deepEqual(otherDayIndexes(4, 0, 1), [2, 3]);
    assert.deepEqual(otherDayIndexes(3, 0, 1), [2]);
    assert.deepEqual(otherDayIndexes(2, 0, 1), [], '날이 둘이면 고를 날이 없다');
    assert.deepEqual(otherDayIndexes(4, null, 1), [0, 2, 3], '앞 운동의 날을 모르면 다음 날만 뺀다');
  });

  it('보충 운동은 앞 운동에서 한 종목을 빼고 4종목까지 2세트씩', () => {
    const item = (id: string, sets: number) => ({ exercise: { id }, sets: Array.from({ length: sets }, (_, at) => ({ at })) });
    const day = [item('barbell-bench-press', 4), item('lat-pulldown', 4), item('lateral-raise', 3), item('cable-row', 3), item('triceps-pushdown', 3), item('dumbbell-curl', 3)];
    const out = extraPartItems(day, ['barbell-bench-press']);
    assert.equal(out.length, EXTRA_MAX_LIFTS);
    assert.ok(!out.some((one) => one.exercise.id === 'barbell-bench-press'), '앞 운동에서 한 종목은 뺀다');
    assert.ok(out.every((one) => one.sets.length === EXTRA_SETS));
    assert.deepEqual(out[0]!.sets, [{ at: 0 }, { at: 1 }], '앞의 세트(처방 그대로)를 남긴다');
    assert.equal(day[1]!.sets.length, 4, '짜 놓은 하루는 그대로다');
  });

  it('보충 운동은 약속 · 시즌 · 차례에 세지 않는다(그날은 한 번)', () => {
    const extraDay: SessionLog = {
      date: '2026-10-19', sets: [bench(1), bench(1), bench(2, { exerciseId: 'incline-dumbbell-press' })],
      parts: [{ part: 1, kind: 'strength', name: '상체 A' }, { part: 2, kind: 'strength', name: '상체 B', extra: true }],
    };
    assert.equal(workoutCount(extraDay), 1);
    const streak = buildStreak({ sessions: [extraDay], thisMonday: '2026-10-19', target: 4, today: '2026-10-19' });
    assert.equal(streak.thisWeek.days, 1, '약속은 +1(보충은 +0)');
    const window: SeasonWindow = { start: '2026-10-19', peak: '2026-11-09', end: '2026-11-15', weeks: ['2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09'] } as SeasonWindow;
    assert.equal(seasonProgress({ sessions: [extraDay], window, target: 4, today: '2026-10-20' }).weeks[0]!.credited, 1);
    // 차례 — 이번 주 칸의 다음 날은 보충과 상관없이 앞 운동 다음 날부터
    const names = ['상체 ①', '하체 ①', '상체 ②', '하체 ②'];
    const cells = weekView({
      monday: '2026-10-19', today: '2026-10-20', trainedDates: ['2026-10-19'], trainedCounts: { '2026-10-19': workoutCount(extraDay) },
      todayDone: false, templateNames: names, todayIndex: 1, plannedWeekdays: [0, 1, 3, 4], target: 4,
    });
    assert.equal(cells[0]!.name, '상체 ①', '보충은 칸 이름에 넣지 않는다');
    assert.equal(cells[1]!.name, '하체 ①', '다음 날은 그대로 하체 ①');
  });

  it('보충 운동 줄 이름은 "상체 ② 보충", 하루 기록을 가를 때 표시가 남는다', () => {
    assert.equal(partTitle({ hour: 19, kind: 'strength', name: '상체 B', minutes: 32, extra: true }), '저녁 · 상체 ② 보충 32분');
    assert.equal(partName('strength', '상체 B', true), '상체 ② 보충');
    const views = splitParts({
      sets: [bench(1), bench(2)],
      parts: [{ part: 1, kind: 'strength', name: '상체 A' }, { part: 2, kind: 'strength', name: '상체 B', extra: true }],
    });
    assert.equal(views[1]!.extra, true);
    assert.equal(views[0]!.extra, undefined);
  });
});

describe('하루 두 번째 서킷 — 오늘 쓴 부위는 쉬게', () => {
  const upperMuscles: MuscleGroup[] = ['chest', 'back', 'frontDelt', 'sideDelt', 'triceps', 'biceps'];
  const input = { level: 'intermediate' as const, date: '2026-10-19', equipmentIds: COMMON_EQUIPMENT_IDS, seed: 7, weekIndex: 3 };

  it('본 운동 동작은 쉬는 부위를 세게 쓰지 않고, 근력 파트가 없다(45분도)', () => {
    for (const length of [30, 45] as const) {
      for (let seed = 0; seed < 6; seed += 1) {
        const session = swapCircuit({ ...input, seed, length, restMuscles: upperMuscles });
        assert.equal(session.strength, null, length + '분 근력 파트');
        for (const movement of session.main.movements) {
          const exercise = index.get(movement.scales.base.exerciseId);
          if (!exercise) continue;
          const hard = upperMuscles.filter((muscle) => (exercise.contribution[muscle] ?? 0) >= 0.5);
          assert.deepEqual(hard, [], `${length}분 seed ${seed}: ${exercise.name}`);
        }
      }
    }
  });

  it('전신을 한 날(쉬는 부위가 전부)에도 동작이 셋 넘게 — 그 부위 동작은 "가볍게"', () => {
    const all: MuscleGroup[] = ['chest', 'back', 'frontDelt', 'sideDelt', 'rearDelt', 'traps', 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'abs'];
    for (const level of ['beginner', 'intermediate'] as const) {
      for (let seed = 0; seed < 4; seed += 1) {
        const session = swapCircuit({ ...input, level, seed, length: 30, restMuscles: all });
        assert.ok(session.main.movements.length >= 3, `${level} seed ${seed}: 동작 ${session.main.movements.length}개`);
        for (const movement of session.main.movements) {
          const exercise = index.get(movement.scales.base.exerciseId);
          if (!exercise) continue;
          const hard = all.filter((muscle) => (exercise.contribution[muscle] ?? 0) >= 0.5);
          if (hard.length) assert.ok((movement.scales.base.note ?? '').includes(LIGHT_NOTE_KO), `${exercise.name}에 가볍게가 없습니다`);
        }
      }
    }
  });

  it('쉬는 부위를 안 주면 예전 서킷 그대로', () => {
    const before = swapCircuit({ ...input, length: 45 });
    const empty = swapCircuit({ ...input, length: 45, restMuscles: [] });
    assert.deepEqual(empty, before);
  });

  it('빡세게는 고를 수 없다 — 까닭 한 줄, 오늘은 기본', () => {
    const gate = circuitHardGate({ level: 'advanced', history: [], painDays: [], today: '2026-10-19', painToday: false, wanted: 'hard', strengthToday: true });
    assert.equal(gate.available, false);
    assert.equal(gate.mode, 'base');
    assert.equal(gate.why, SECOND_CIRCUIT_BASE_KO);
    assert.equal(circuitHardGate({ level: 'advanced', history: [], painDays: [], today: '2026-10-19', painToday: false, wanted: 'hard' }).mode, 'hard');
  });
});

describe('백업 — 운동마다 칸이 남는다', () => {
  it('보충 운동 표시(extra)는 근력 두 번째에만 남는다', () => {
    const result = readBackup(JSON.stringify({
      앱: '볼륨 코치', 형식: BACKUP_FORMAT,
      운동기록: [{
        date: '2026-10-19', sets: [bench(1), bench(2)],
        parts: [{ part: 1, kind: 'strength', extra: true }, { part: 2, kind: 'strength', name: '상체 B', extra: true }],
      }],
    }));
    assert.ok(result.ok);
    if (!result.ok) return;
    const read = result.backup.sessions[0]!;
    assert.equal(read.parts?.[0]?.extra, undefined, '첫 운동에는 보충 표시가 없다');
    assert.equal(read.parts?.[1]?.extra, true);
    assert.equal(workoutCount(read), 1);
  });

  it('parts와 세트의 part 칸을 읽고, 모양이 틀린 것은 버린다', () => {
    const day = twoStrength('2026-10-19');
    const raw = {
      앱: '볼륨 코치', 형식: BACKUP_FORMAT,
      운동기록: [{ ...day, parts: [...day.parts!, { part: 3, kind: 'strength' }, { part: 2, kind: 'swim' }] }, { date: '2026-10-12', sets: [bench()] }],
    };
    const result = readBackup(JSON.stringify(raw));
    assert.ok(result.ok);
    if (!result.ok) return;
    const read = result.backup.sessions.find((session) => session.date === '2026-10-19')!;
    assert.equal(read.parts?.length, 2);
    assert.equal(read.parts?.[0]?.name, '상체 A');
    assert.equal(read.parts?.[1]?.startedAt, EVENING);
    assert.equal(read.sets.filter((set) => set.part === 2).length, 2);
    assert.equal(workoutCount(read), 2);
    // 예전 기록은 parts 없이 그대로
    const old = result.backup.sessions.find((session) => session.date === '2026-10-12')!;
    assert.equal(old.parts, undefined);
    assert.equal(old.sets[0]!.part, undefined);
  });
});
